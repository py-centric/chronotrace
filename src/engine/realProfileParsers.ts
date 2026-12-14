/**
 * Real-world profile and trace parsers for ChronoTrace.
 * Supports V8 .cpuprofile (Node/Bun/Chrome), Chrome Trace Events (VizTracer /
 * Perfetto / go tool trace), Speedscope JSON (py-spy / rbspy / 0x), OTel OTLP,
 * ChronoTrace JSON / pprof-JSON, and Brendan Gregg .folded stacks.
 */

import { EnterpriseTrace, OtelSpan, parseOtelJson } from './otelTraceEngine';
import { parseCollapsedStacks } from './profileCodec';
import { BaseLanguageId, ProfileReport } from './types';

export type ParsedArtifact =
  | { kind: 'trace'; trace: EnterpriseTrace }
  | { kind: 'profile'; report: ProfileReport; trace?: EnterpriseTrace };

interface V8Node {
  id: number;
  callFrame?: { functionName?: string; url?: string; lineNumber?: number };
  children?: number[];
  parent?: number;
}

function inferLangFromUrl(url: string, fallback: BaseLanguageId = 'ts'): BaseLanguageId {
  const lower = url.toLowerCase();
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.rs')) return 'rust';
  if (lower.endsWith('.go')) return 'go';
  if (lower.endsWith('.dart')) return 'dart';
  return fallback;
}

function tagForLang(lang: BaseLanguageId): string {
  if (lang === 'python') return '[py]';
  if (lang === 'rust') return '[rust]';
  if (lang === 'go') return '[go]';
  if (lang === 'dart') return '[dart]';
  return '[ts]';
}

export function parseV8CpuProfile(
  parsed: Record<string, unknown>,
  title = 'v8-cpuprofile'
): ProfileReport {
  const rawNodes = Array.isArray(parsed.nodes) ? (parsed.nodes as V8Node[]) : [];
  const rawSamples = Array.isArray(parsed.samples) ? (parsed.samples as number[]) : [];
  const deltas = Array.isArray(parsed.timeDeltas) ? (parsed.timeDeltas as number[]) : [];

  if (rawNodes.length === 0 || rawSamples.length === 0) {
    throw new Error('Invalid V8 .cpuprofile: missing nodes or samples arrays.');
  }

  const nodeMap = new Map<number, V8Node>();
  const parentOf = new Map<number, number>();
  for (const n of rawNodes) {
    nodeMap.set(n.id, n);
    if (typeof n.parent === 'number') parentOf.set(n.id, n.parent);
    if (Array.isArray(n.children)) {
      for (const childId of n.children) parentOf.set(childId, n.id);
    }
  }

  const stackWeights = new Map<string, number>();
  for (let i = 0; i < rawSamples.length; i++) {
    const sampleNodeId = Number(rawSamples[i]);
    const weightUs = Math.max(1, Math.round(Number(deltas[i] ?? 1000)));
    const frames: string[] = [];
    const seen = new Set<number>();
    let curr: number | undefined = sampleNodeId;
    while (curr !== undefined && !seen.has(curr) && frames.length < 64) {
      seen.add(curr);
      const node = nodeMap.get(curr);
      if (!node) break;
      const fn = (node.callFrame?.functionName ?? '(anonymous)').trim() || '(anonymous)';
      if (fn !== '(root)' && fn !== '(program)') {
        const lang = inferLangFromUrl(String(node.callFrame?.url ?? ''), 'ts');
        frames.push(`${tagForLang(lang)} ${fn}`);
      }
      curr = parentOf.get(curr);
    }
    if (frames.length === 0) frames.push('[ts] (program)');
    frames.reverse();
    const key = frames.join(';');
    stackWeights.set(key, (stackWeights.get(key) ?? 0) + weightUs);
  }

  const folded = Array.from(stackWeights.entries())
    .map(([stack, us]) => `${stack} ${us}`)
    .join('\n');
  return parseCollapsedStacks(folded, { title, language: 'ts' });
}

interface ChromeEvent {
  name?: string;
  cat?: string;
  ph?: string;
  ts?: number;
  dur?: number;
  pid?: number | string;
  tid?: number | string;
  args?: Record<string, unknown>;
}

export function parseChromeTraceEvents(
  parsed: unknown,
  title = 'chrome-trace'
): { report: ProfileReport; trace: EnterpriseTrace } {
  const events: ChromeEvent[] = Array.isArray(parsed)
    ? (parsed as ChromeEvent[])
    : Array.isArray((parsed as Record<string, unknown>)?.traceEvents)
    ? ((parsed as Record<string, unknown>).traceEvents as ChromeEvent[])
    : [];

  if (events.length === 0) {
    throw new Error('Chrome Trace Event payload contains zero events.');
  }

  const completed: Array<{ name: string; cat: string; service: string; tsUs: number; durUs: number }> = [];
  const openStacks = new Map<string, Array<{ name: string; cat: string; service: string; tsUs: number }>>();

  for (const ev of events) {
    const name = String(ev.name ?? '').trim();
    if (!name) continue;
    const ph = String(ev.ph ?? '');
    const tsUs = Number(ev.ts ?? 0);
    const cat = String(ev.cat ?? 'trace');
    const service = `pid-${String(ev.pid ?? 0)}:tid-${String(ev.tid ?? 0)}`;
    if (ph === 'X') {
      const durUs = Math.max(1, Number(ev.dur ?? 1));
      completed.push({ name, cat, service, tsUs, durUs });
    } else if (ph === 'B') {
      const key = `${service}:${name}`;
      const stack = openStacks.get(key) ?? [];
      stack.push({ name, cat, service, tsUs });
      openStacks.set(key, stack);
    } else if (ph === 'E') {
      const key = `${service}:${name}`;
      const start = openStacks.get(key)?.pop();
      if (start) {
        completed.push({
          name: start.name,
          cat: start.cat,
          service: start.service,
          tsUs: start.tsUs,
          durUs: Math.max(1, tsUs - start.tsUs),
        });
      }
    }
  }

  if (completed.length === 0) {
    throw new Error('No complete (X or B/E) Chrome Trace events found.');
  }

  completed.sort((a, b) => a.tsUs - b.tsUs);
  const minTsUs = completed[0].tsUs;
  let maxEndMs = 0;
  const services = new Set<string>();
  const stackWeights = new Map<string, number>();

  const spans: OtelSpan[] = completed.slice(0, 400).map((ev, idx) => {
    services.add(ev.service);
    const startTimeMs = Number(((ev.tsUs - minTsUs) / 1000).toFixed(3));
    const durationMs = Number(Math.max(0.01, ev.durUs / 1000).toFixed(3));
    maxEndMs = Math.max(maxEndMs, startTimeMs + durationMs);
    const stackKey = `[ts] ${ev.cat};[ts] ${ev.name}`;
    stackWeights.set(stackKey, (stackWeights.get(stackKey) ?? 0) + Math.round(ev.durUs));
    return {
      spanId: `ct-span-${idx + 1}`,
      traceId: 'chrome-trace',
      serviceName: ev.service,
      operationName: ev.name,
      kind: 'INTERNAL',
      startTimeMs,
      durationMs,
      status: 'OK',
      attributes: { category: ev.cat },
    };
  });

  const folded = Array.from(stackWeights.entries())
    .map(([stack, us]) => `${stack} ${Math.max(1, us)}`)
    .join('\n');
  const report = parseCollapsedStacks(folded, { title, language: 'polyglot' });
  const trace: EnterpriseTrace = {
    id: `chrome-trace-${Date.now()}`,
    name: title,
    environment: 'staging',
    serviceCount: services.size,
    totalDurationMs: Number(maxEndMs.toFixed(2)),
    errorCount: 0,
    spans,
    createdAt: new Date().toISOString(),
    source: 'imported',
  };
  return { report, trace };
}

export function parseSpeedscopeJson(
  parsed: Record<string, unknown>,
  title = 'speedscope-profile'
): ProfileReport {
  const shared = parsed.shared as { frames?: Array<{ name?: string; file?: string }> } | undefined;
  const profiles = Array.isArray(parsed.profiles) ? (parsed.profiles as Array<Record<string, unknown>>) : [];
  if (!shared?.frames || profiles.length === 0) {
    throw new Error('Invalid Speedscope JSON: missing shared.frames or profiles.');
  }

  const frames = shared.frames;
  const stackWeights = new Map<string, number>();
  const primary = profiles[0];
  const profType = String(primary.type ?? '');

  if (profType === 'sampled' && Array.isArray(primary.samples)) {
    const samples = primary.samples as number[][];
    const weights = Array.isArray(primary.weights) ? (primary.weights as number[]) : [];
    for (let i = 0; i < samples.length; i++) {
      const names = (samples[i] ?? []).map((fi) => {
        const f = frames[fi];
        const lang = inferLangFromUrl(String(f?.file ?? ''), 'python');
        return `${tagForLang(lang)} ${String(f?.name ?? `frame_${fi}`)}`;
      });
      if (names.length === 0) continue;
      const key = names.join(';');
      const w = Math.max(1, Math.round(Number(weights[i] ?? 1)));
      stackWeights.set(key, (stackWeights.get(key) ?? 0) + w);
    }
  } else if (profType === 'evented' && Array.isArray(primary.events)) {
    const events = primary.events as Array<{ type?: string; at?: number; frame?: number }>;
    const open: Array<{ label: string; at: number }> = [];
    for (const ev of events) {
      const fi = Number(ev.frame ?? 0);
      const at = Number(ev.at ?? 0);
      if (ev.type === 'O') {
        const f = frames[fi];
        const lang = inferLangFromUrl(String(f?.file ?? ''), 'python');
        open.push({ label: `${tagForLang(lang)} ${String(f?.name ?? `frame_${fi}`)}`, at });
      } else if (ev.type === 'C' && open.length > 0) {
        const key = open.map((o) => o.label).join(';');
        const popped = open.pop()!;
        const dur = Math.max(1, Math.round(at - popped.at));
        stackWeights.set(key, (stackWeights.get(key) ?? 0) + dur);
      }
    }
  }

  if (stackWeights.size === 0) {
    throw new Error('Speedscope profile produced zero weighted samples or events.');
  }
  const folded = Array.from(stackWeights.entries())
    .map(([stack, w]) => `${stack} ${w}`)
    .join('\n');
  return parseCollapsedStacks(folded, { title: String(primary.name ?? title), language: 'polyglot' });
}

export function detectAndParseArtifact(rawText: string, fileName = 'artifact'): ParsedArtifact {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Artifact input is empty.');
  }

  const lowerName = fileName.toLowerCase();
  if (lowerName.endsWith('.folded') || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) {
    return { kind: 'profile', report: parseCollapsedStacks(trimmed, { title: fileName }) };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('Input starts like JSON but failed JSON.parse.');
  }

  if (Array.isArray(parsed)) {
    const first = parsed[0] as Record<string, unknown> | undefined;
    if (first && typeof first.ph === 'string' && typeof first.name === 'string') {
      const { report, trace } = parseChromeTraceEvents(parsed, fileName);
      return { kind: 'profile', report, trace };
    }
    return { kind: 'trace', trace: parseOtelJson(trimmed, fileName) };
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Unsupported JSON root type.');
  }
  const obj = parsed as Record<string, unknown>;

  if (Array.isArray(obj.nodes) && Array.isArray(obj.samples)) {
    return { kind: 'profile', report: parseV8CpuProfile(obj, fileName) };
  }
  if (Array.isArray(obj.profiles) && obj.shared && typeof obj.shared === 'object') {
    return { kind: 'profile', report: parseSpeedscopeJson(obj, fileName) };
  }
  if (Array.isArray(obj.traceEvents)) {
    const { report, trace } = parseChromeTraceEvents(obj, fileName);
    return { kind: 'profile', report, trace };
  }
  if (Array.isArray(obj.resourceSpans) || Array.isArray(obj.spans)) {
    return { kind: 'trace', trace: parseOtelJson(trimmed, fileName) };
  }
  if (
    typeof obj.collapsed_stacks === 'string' ||
    (Array.isArray(obj.sample) && Array.isArray(obj.stringTable)) ||
    (Array.isArray(obj.functions) && obj.summary && typeof obj.summary === 'object')
  ) {
    return {
      kind: 'profile',
      report: parseImportedProfileJsonFallback(obj, fileName),
    };
  }

  throw new Error(
    'Unrecognized artifact. Supported: .folded stacks, ChronoTrace/pprof JSON, V8 .cpuprofile, Speedscope JSON, Chrome Trace Events, and OpenTelemetry JSON.'
  );
}

function parseImportedProfileJsonFallback(obj: Record<string, unknown>, title: string): ProfileReport {
  if (typeof obj.collapsed_stacks === 'string' && obj.collapsed_stacks.trim().length > 0) {
    return parseCollapsedStacks(obj.collapsed_stacks, {
      title: String(obj.title ?? title),
      language: obj.mode === 'python' ? 'python' : obj.mode === 'node' || obj.mode === 'bun' ? 'ts' : 'polyglot',
    });
  }
  if (Array.isArray(obj.sample) && Array.isArray(obj.stringTable) && Array.isArray(obj.function)) {
    const strings = obj.stringTable as string[];
    const fnById = new Map<number, string>();
    for (const fn of obj.function as Array<{ id: number; name: number }>) {
      fnById.set(fn.id, strings[fn.name] ?? `fn_${fn.id}`);
    }
    const locToFn = new Map<number, string>();
    for (const loc of (obj.location as Array<{ id: number; line?: Array<{ functionId: number }> }>) ?? []) {
      const fid = loc.line?.[0]?.functionId;
      if (fid && fnById.has(fid)) locToFn.set(loc.id, fnById.get(fid)!);
    }
    const folded = (obj.sample as Array<{ locationId: number[]; value: number[] }>)
      .map((sample) => {
        const frames = [...sample.locationId].reverse().map((id) => locToFn.get(id) ?? `loc_${id}`);
        const weightUs = Math.max(1, Math.round((sample.value?.[0] ?? 1000) / 1000));
        return `${frames.join(';')} ${weightUs}`;
      })
      .join('\n');
    return parseCollapsedStacks(folded, { title: 'pprof-json' });
  }
  if (Array.isArray(obj.functions)) {
    const fns = obj.functions as Array<{ name?: string; selfTimeUs?: number; language?: BaseLanguageId }>;
    if (fns.length > 0) {
      const folded = fns
        .map((f) => `${tagForLang(f.language ?? 'python')} ${f.name ?? 'fn'} ${Math.max(1, Math.round(f.selfTimeUs ?? 1))}`)
        .join('\n');
      return parseCollapsedStacks(folded, { title, language: 'polyglot' });
    }
  }
  throw new Error('JSON profile contained zero functions or collapsed stacks.');
}
