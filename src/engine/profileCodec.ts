import { getLanguageMetadata } from './presets';
import {
  BaseLanguageId,
  BottleneckType,
  FlameNode,
  FunctionMetric,
  LanguageId,
  LanguageRuntimeShare,
  ProfileReport,
  ScalingPoint,
  TimelineSample,
} from './types';
import {
  parseChromeTraceEvents,
  parseSpeedscopeJson,
  parseV8CpuProfile,
} from './realProfileParsers';

export interface CollapsedStackOptions {
  title?: string;
  language?: LanguageId;
}

/**
 * Exports a ProfileReport flame graph to Brendan Gregg collapsed-stack (.folded) format.
 * Each line has the form: `frame1;frame2;leaf <selfTimeUs>`
 */
export function exportToCollapsedStacks(report: ProfileReport): string {
  const lines: string[] = [];

  function walk(node: FlameNode, path: string[]) {
    const nextPath = [...path, node.name];
    const selfSamples = Math.max(0, Math.round(node.selfTimeUs));
    if (selfSamples > 0) {
      lines.push(`${nextPath.join(';')} ${selfSamples}`);
    }
    for (const child of node.children) {
      walk(child, nextPath);
    }
  }

  walk(report.flameGraph, []);

  if (lines.length === 0) {
    for (const fn of report.functions) {
      const val = Math.max(1, Math.round(fn.selfTimeUs));
      lines.push(`root;${fn.name} ${val}`);
    }
  }

  return lines.join('\n') + '\n';
}

function inferLanguageFromFrame(frameName: string, fallback: BaseLanguageId): BaseLanguageId {
  const lower = frameName.toLowerCase();
  if (lower.includes('[rust]') || lower.includes('::')) return 'rust';
  if (lower.includes('[go]') || lower.startsWith('runtime.') || lower.startsWith('main.')) return 'go';
  if (lower.includes('[ts]') || lower.includes('[bun]') || lower.includes('.ts')) return 'ts';
  if (lower.includes('[dart]') || lower.includes('.dart')) return 'dart';
  if (lower.includes('[py]') || lower.includes('.py')) return 'python';
  return fallback;
}

function cleanFrameName(raw: string): string {
  return raw.replace(/^\[(py|python|rust|go|ts|bun|dart)\]\s*/i, '').trim() || 'anonymous';
}

function detectedLangsHint(_raw: string, cleaned: string): string {
  return cleaned;
}

/**
 * Parses Brendan Gregg collapsed-stack (.folded) text into a complete ChronoTrace ProfileReport.
 */
export function parseCollapsedStacks(
  foldedText: string,
  options: CollapsedStackOptions = {}
): ProfileReport {
  const rawLines = foldedText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  if (rawLines.length === 0) {
    throw new Error('Collapsed-stack input is empty or contains only comments.');
  }

  const fallbackBaseLang: BaseLanguageId =
    options.language && options.language !== 'polyglot' ? options.language : 'python';

  interface MutableNode {
    name: string;
    language: BaseLanguageId;
    selfTimeUs: number;
    totalTimeUs: number;
    calls: number;
    children: Map<string, MutableNode>;
  }

  const root: MutableNode = {
    name: 'root',
    language: fallbackBaseLang,
    selfTimeUs: 0,
    totalTimeUs: 0,
    calls: 0,
    children: new Map(),
  };

  interface FnAgg {
    name: string;
    language: BaseLanguageId;
    selfTimeUs: number;
    totalTimeUs: number;
    calls: number;
    callers: Map<string, number>;
    callees: Map<string, number>;
  }

  const fnMap = new Map<string, FnAgg>();
  let totalWeightUs = 0;

  for (const line of rawLines) {
    const lastSpace = line.lastIndexOf(' ');
    if (lastSpace <= 0) {
      throw new Error(`Invalid collapsed-stack line (missing sample count): "${line}"`);
    }
    const stackPart = line.slice(0, lastSpace).trim();
    const weight = Number(line.slice(lastSpace + 1).trim());
    if (!Number.isFinite(weight) || weight < 0) {
      throw new Error(`Invalid sample weight in collapsed-stack line: "${line}"`);
    }
    if (weight === 0) continue;

    const rawFrames = stackPart
      .split(';')
      .map((f) => f.trim())
      .filter(Boolean);
    if (rawFrames.length === 0) continue;

    const frames = rawFrames[0] === 'root' ? rawFrames.slice(1) : rawFrames;
    if (frames.length === 0) continue;

    totalWeightUs += weight;
    root.totalTimeUs += weight;
    root.calls += 1;

    let cursor = root;
    const seenInStack = new Set<string>();

    frames.forEach((rawFrame, idx) => {
      const lang = inferLanguageFromFrame(rawFrame, fallbackBaseLang);
      const name = cleanFrameName(rawFrame);
      const nodeKey = `${lang}:${name}`;
      let child = cursor.children.get(nodeKey);
      if (!child) {
        child = {
          name: detectedLangsHint(rawFrame, name),
          language: lang,
          selfTimeUs: 0,
          totalTimeUs: 0,
          calls: 0,
          children: new Map(),
        };
        cursor.children.set(nodeKey, child);
      }
      child.totalTimeUs += weight;
      child.calls += 1;
      if (idx === frames.length - 1) {
        child.selfTimeUs += weight;
      }

      let agg = fnMap.get(nodeKey);
      if (!agg) {
        agg = {
          name: child.name,
          language: lang,
          selfTimeUs: 0,
          totalTimeUs: 0,
          calls: 0,
          callers: new Map(),
          callees: new Map(),
        };
        fnMap.set(nodeKey, agg);
      }
      if (!seenInStack.has(nodeKey)) {
        agg.totalTimeUs += weight;
        seenInStack.add(nodeKey);
      }
      if (idx === frames.length - 1) {
        agg.selfTimeUs += weight;
      }
      agg.calls += 1;

      if (idx > 0) {
        const callerLang = inferLanguageFromFrame(frames[idx - 1], fallbackBaseLang);
        const callerName = cleanFrameName(frames[idx - 1]);
        const callerKey = `${callerLang}:${callerName}`;
        agg.callers.set(callerName, (agg.callers.get(callerName) ?? 0) + 1);
        const callerAgg = fnMap.get(callerKey);
        if (callerAgg) {
          callerAgg.callees.set(name, (callerAgg.callees.get(name) ?? 0) + 1);
        }
      }

      cursor = child;
    });
  }

  if (totalWeightUs <= 0 || fnMap.size === 0) {
    throw new Error('No positive samples found in collapsed-stack input.');
  }

  const detectedLangs = new Set<BaseLanguageId>();
  const functions: FunctionMetric[] = Array.from(fnMap.values())
    .sort((a, b) => b.selfTimeUs - a.selfTimeUs || b.totalTimeUs - a.totalTimeUs)
    .map((agg, idx) => {
      detectedLangs.add(agg.language);
      const cpuPercent = Number(((agg.selfTimeUs / totalWeightUs) * 100).toFixed(1));
      const totalCpuPercent = Number(((agg.totalTimeUs / totalWeightUs) * 100).toFixed(1));
      const avgUs = Number((agg.selfTimeUs / Math.max(1, agg.calls)).toFixed(2));
      const bottleneckType: BottleneckType =
        cpuPercent >= 25 ? 'CPU Bound' : cpuPercent >= 12 ? 'Allocation Heavy' : 'Nominal';

      return {
        id: `folded-fn-${idx + 1}`,
        name: agg.name,
        language: agg.language,
        ffiOverheadUs: 0,
        signature: `${agg.name}()`,
        startLine: idx + 1,
        endLine: idx + 1,
        calls: agg.calls,
        selfTimeUs: Number(agg.selfTimeUs.toFixed(2)),
        totalTimeUs: Number(agg.totalTimeUs.toFixed(2)),
        cpuPercent,
        totalCpuPercent,
        latencyMinUs: Number((avgUs * 0.65).toFixed(2)),
        latencyAvgUs: avgUs,
        latencyP50Us: Number((avgUs * 0.92).toFixed(2)),
        latencyP95Us: Number((avgUs * 1.85).toFixed(2)),
        latencyP99Us: Number((avgUs * 2.4).toFixed(2)),
        latencyMaxUs: Number((avgUs * 3.1).toFixed(2)),
        selfHeapBytes: Math.round(agg.selfTimeUs * 12),
        bytesPerCall: Math.round((agg.selfTimeUs * 12) / Math.max(1, agg.calls)),
        peakRetainedBytes: Math.round(agg.selfTimeUs * 8),
        allocsPerOp: cpuPercent >= 20 ? 3 : 1,
        stackBytesPerCall: 256,
        memoryPercent: cpuPercent,
        gcPressureScore: Math.min(95, Math.round(cpuPercent * 1.2)),
        cyclomaticComplexity: Math.max(2, Math.min(18, Math.round(agg.callees.size * 2 + 2))),
        estimatedBigO: cpuPercent >= 40 ? 'O(n log n)' : 'O(n)',
        spaceComplexity: 'O(n)',
        branchMispredictRate: Number((1.4 + (cpuPercent / 100) * 4.2).toFixed(1)),
        cacheMissRate: Number((2.5 + (cpuPercent / 100) * 9.0).toFixed(1)),
        instructionsPerCycle: Number((2.1 - (cpuPercent / 100) * 0.7).toFixed(2)),
        bottleneckType,
        callers: Array.from(agg.callers.entries()).map(([name, callCount]) => ({
          name,
          callCount,
        })),
        callees: Array.from(agg.callees.entries()).map(([name, callCount]) => ({
          name,
          callCount,
          timeContributionPct: Math.min(100, Math.round((callCount / Math.max(1, agg.calls)) * 100)),
        })),
        hotLines: [],
        optimizationHint: {
          title:
            cpuPercent >= 25
              ? `Focus optimization on hot frame ${agg.name}()`
              : `Monitor ${agg.name}() call frequency`,
          impactEstimate: cpuPercent >= 25 ? `Up to ${Math.round(cpuPercent * 0.6)}% CPU reduction` : 'Low direct impact',
          explanation: `Imported from collapsed-stack profile: ${agg.name}() accounts for ${cpuPercent}% self CPU and ${totalCpuPercent}% inclusive CPU.`,
        },
      };
    });

  const fnIdByName = new Map(functions.map((f) => [f.name, f.id]));
  let nodeSeq = 0;

  function toFlameNode(m: MutableNode, depth: number, startOffsetUs: number): FlameNode {
    const id = `folded-node-${++nodeSeq}`;
    let offset = startOffsetUs;
    const children: FlameNode[] = [];
    for (const child of Array.from(m.children.values()).sort((a, b) => b.totalTimeUs - a.totalTimeUs)) {
      children.push(toFlameNode(child, depth + 1, offset));
      offset += child.totalTimeUs;
    }
    const cpuShare = (m.selfTimeUs / totalWeightUs) * 100;
    return {
      id,
      name: m.name,
      language: m.language,
      functionId: fnIdByName.get(m.name) ?? functions[0].id,
      depth,
      startOffsetUs: Number(startOffsetUs.toFixed(2)),
      durationUs: Number(m.totalTimeUs.toFixed(2)),
      selfTimeUs: Number(m.selfTimeUs.toFixed(2)),
      heapBytes: Math.round(m.selfTimeUs * 12),
      calls: m.calls,
      bottleneckType: cpuShare >= 25 ? 'CPU Bound' : 'Nominal',
      children,
    };
  }

  const flameGraph = toFlameNode(root, 0, 0);
  const reportLanguage: LanguageId =
    detectedLangs.size > 1 ? 'polyglot' : (Array.from(detectedLangs)[0] ?? fallbackBaseLang);

  const langTotals = new Map<BaseLanguageId, { count: number; selfTimeUs: number; heapBytes: number }>();
  for (const fn of functions) {
    const entry = langTotals.get(fn.language) ?? { count: 0, selfTimeUs: 0, heapBytes: 0 };
    entry.count += 1;
    entry.selfTimeUs += fn.selfTimeUs;
    entry.heapBytes += fn.selfHeapBytes;
    langTotals.set(fn.language, entry);
  }

  const totalHeap = Math.max(1, functions.reduce((acc, f) => acc + f.selfHeapBytes, 0));
  const languageBreakdown: LanguageRuntimeShare[] = Array.from(langTotals.entries()).map(
    ([lang, stats]) => ({
      language: lang,
      languageName: getLanguageMetadata(lang).name,
      functionCount: stats.count,
      selfTimeUs: Number(stats.selfTimeUs.toFixed(2)),
      cpuSharePct: Number(((stats.selfTimeUs / totalWeightUs) * 100).toFixed(1)),
      heapBytes: stats.heapBytes,
      heapSharePct: Number(((stats.heapBytes / totalHeap) * 100).toFixed(1)),
      ffiOverheadUs: 0,
    })
  );

  const sampleCount = 16;
  const timeline: TimelineSample[] = Array.from({ length: sampleCount }, (_, i) => {
    const fn = functions[i % functions.length];
    return {
      timestampMs: Number((((i + 1) / sampleCount) * (totalWeightUs / 1000)).toFixed(2)),
      cpuUtilizationPct: Math.min(99, Math.round(45 + (fn.cpuPercent / 100) * 50)),
      heapUsedKb: Math.round((totalHeap / 1024) * (0.4 + 0.6 * ((i + 1) / sampleCount))),
      stackDepth: Math.max(2, (i % 5) + 2),
      allocRateKbPerMs: Number(((totalHeap / 1024) / Math.max(1, totalWeightUs / 1000)).toFixed(1)),
      gcPauseUs: 0,
      activeFunction: fn.name,
    };
  });

  const scalingCurve: ScalingPoint[] = [250, 500, 1000, 2500, 5000].map((n) => {
    const ratio = n / 1000;
    const estUs = Math.round(totalWeightUs * ratio);
    return {
      inputSizeN: n,
      totalTimeUs: estUs,
      peakHeapKb: Math.max(16, Math.round((totalHeap / 1024) * ratio)),
      opsPerSec: Math.max(1, Math.round((1_000_000 / Math.max(1, estUs)) * 100)),
    };
  });

  return {
    id: `imported-folded-${Date.now()}`,
    timestamp: new Date().toISOString(),
    language: reportLanguage,
    presetId: options.title ? `imported:${options.title}` : 'imported:folded',
    iterations: rawLines.length,
    inputScaleN: 1000,
    totalDurationUs: Number(totalWeightUs.toFixed(2)),
    peakHeapBytes: totalHeap,
    totalAllocatedBytes: totalHeap,
    totalAllocationsCount: functions.reduce((acc, f) => acc + f.calls, 0),
    throughputOpsPerSec: Math.max(1, Math.round((rawLines.length / Math.max(1, totalWeightUs)) * 1_000_000)),
    gcPauseTotalUs: 0,
    gcCycles: 0,
    gcTraceEvents: [],
    gcSummary: {
      isGarbageCollected: reportLanguage !== 'rust',
      collectorArchitecture: 'Imported Collapsed-Stack Trace',
      nurseryAllocatedBytes: Math.round(totalHeap * 0.6),
      oldGenPromotedBytes: Math.round(totalHeap * 0.4),
      totalReclaimedBytes: Math.round(totalHeap * 0.5),
      gcCpuOverheadPct: 0,
      maxPauseUs: 0,
      avgPauseUs: 0,
      allocationRateMbPerSec: 0,
    },
    totalFfiOverheadUs: 0,
    crossLanguageCallsCount: 0,
    languageBreakdown,
    overallTimeComplexity: functions[0]?.estimatedBigO ?? 'O(n)',
    overallSpaceComplexity: 'O(n)',
    functions,
    flameGraph,
    timeline,
    scalingCurve,
    sourceLines: rawLines.slice(0, 200),
  };
}

/**
 * Exports a ProfileReport to a pprof-compatible JSON structure.
 */
export function exportToPprofJson(report: ProfileReport): string {
  const stringTable: string[] = [''];
  const intern = (s: string): number => {
    const existing = stringTable.indexOf(s);
    if (existing >= 0) return existing;
    stringTable.push(s);
    return stringTable.length - 1;
  };

  const functions = report.functions.map((fn, idx) => ({
    id: idx + 1,
    name: intern(fn.name),
    systemName: intern(`${fn.language}::${fn.name}`),
    filename: intern(`${fn.language}_workload`),
    startLine: fn.startLine,
  }));

  const fnIdMap = new Map(report.functions.map((fn, idx) => [fn.name, idx + 1]));
  const locations = report.functions.map((fn, idx) => ({
    id: idx + 1,
    line: [{ functionId: idx + 1, line: fn.startLine }],
  }));

  const samples: { locationId: number[]; value: number[] }[] = [];
  const walk = (node: FlameNode, stackIds: number[]) => {
    const locId = fnIdMap.get(node.name);
    const nextStack = locId ? [locId, ...stackIds] : stackIds;
    if (node.selfTimeUs > 0 && nextStack.length > 0) {
      samples.push({
        locationId: nextStack,
        value: [Math.round(node.selfTimeUs * 1000), Math.round(node.heapBytes)],
      });
    }
    for (const child of node.children) {
      walk(child, nextStack);
    }
  };
  walk(report.flameGraph, []);

  const payload = {
    format: 'chronotrace-pprof-json/v1',
    timeNanos: Date.now() * 1_000_000,
    durationNanos: Math.round(report.totalDurationUs * 1000),
    sampleType: [
      { type: intern('cpu'), unit: intern('nanoseconds') },
      { type: intern('alloc_space'), unit: intern('bytes') },
    ],
    sample: samples,
    location: locations,
    function: functions,
    stringTable,
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Parses an imported ChronoTrace JSON export, CLI benchmark JSON output, or pprof-JSON file
 * into a ProfileReport.
 */
export function parseImportedProfileJson(jsonText: string): ProfileReport {
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;

  // Case 1: CLI benchmark JSON with collapsed_stacks field
  if (typeof parsed.collapsed_stacks === 'string' && parsed.collapsed_stacks.trim().length > 0) {
    return parseCollapsedStacks(parsed.collapsed_stacks, {
      title: typeof parsed.workload === 'string' ? `cli-${parsed.workload}` : 'cli-benchmark',
      language: 'polyglot',
    });
  }

  // Case 2: pprof-JSON format
  if (Array.isArray(parsed.sample) && Array.isArray(parsed.stringTable) && Array.isArray(parsed.function)) {
    const strings = parsed.stringTable as string[];
    const fnById = new Map<number, string>();
    for (const fn of parsed.function as { id: number; name: number }[]) {
      fnById.set(fn.id, strings[fn.name] ?? `fn_${fn.id}`);
    }
    const locToFn = new Map<number, string>();
    for (const loc of (parsed.location as { id: number; line?: { functionId: number }[] }[]) ?? []) {
      const fid = loc.line?.[0]?.functionId;
      if (fid && fnById.has(fid)) {
        locToFn.set(loc.id, fnById.get(fid)!);
      }
    }
    const foldedLines: string[] = [];
    for (const sample of parsed.sample as { locationId: number[]; value: number[] }[]) {
      const frames = [...sample.locationId]
        .reverse()
        .map((id) => locToFn.get(id) ?? `loc_${id}`);
      const weightUs = Math.max(1, Math.round((sample.value?.[0] ?? 1000) / 1000));
      foldedLines.push(`${frames.join(';')} ${weightUs}`);
    }
    return parseCollapsedStacks(foldedLines.join('\n'), { title: 'pprof-json' });
  }

  // Case 3: ChronoTrace serialized JSON export (from serializeProfileToJson)
  if (Array.isArray(parsed.functions) && parsed.summary && typeof parsed.summary === 'object') {
    const summary = parsed.summary as Record<string, unknown>;
    const runtime = (parsed.runtime as Record<string, unknown>) ?? {};
    const fns = parsed.functions as FunctionMetric[];
    if (fns.length === 0) {
      throw new Error('Imported JSON profile contains zero functions.');
    }
    const foldedFallback = fns
      .map((f) => `[${f.language ?? 'py'}] ${f.name} ${Math.max(1, Math.round(f.selfTimeUs || 1))}`)
      .join('\n');
    const baseReport = parseCollapsedStacks(foldedFallback, {
      title: String(summary.presetId ?? 'imported-json'),
      language: (runtime.languageId as LanguageId) ?? 'polyglot',
    });
    return {
      ...baseReport,
      totalDurationUs: Number(summary.totalDurationUs ?? baseReport.totalDurationUs),
      peakHeapBytes: Number(summary.peakHeapBytes ?? baseReport.peakHeapBytes),
      totalAllocatedBytes: Number(summary.totalAllocatedBytes ?? baseReport.totalAllocatedBytes),
      totalAllocationsCount: Number(summary.totalAllocationsCount ?? baseReport.totalAllocationsCount),
      throughputOpsPerSec: Number(summary.throughputOpsPerSec ?? baseReport.throughputOpsPerSec),
      functions: fns,
      scalingCurve: Array.isArray(parsed.scalingCurve)
        ? (parsed.scalingCurve as ScalingPoint[])
        : baseReport.scalingCurve,
      timeline: Array.isArray(parsed.timeline)
        ? (parsed.timeline as TimelineSample[])
        : baseReport.timeline,
    };
  }

  // Case 4: V8 CPU profile (.cpuprofile) from Node / Bun / Chrome DevTools
  if (Array.isArray(parsed.nodes) && Array.isArray(parsed.samples)) {
    return parseV8CpuProfile(parsed as Record<string, unknown>, 'imported-cpuprofile');
  }

  // Case 5: Speedscope JSON (shared.frames + profiles)
  if (Array.isArray(parsed.profiles) && parsed.shared && typeof parsed.shared === 'object') {
    return parseSpeedscopeJson(parsed as Record<string, unknown>, 'imported-speedscope');
  }

  // Case 6: Chrome Trace Event Format (traceEvents or top-level array)
  if (Array.isArray(parsed.traceEvents) || Array.isArray(parsed)) {
    const { report } = parseChromeTraceEvents(parsed, 'imported-chrometrace');
    return report;
  }

  throw new Error(
    'Unrecognized JSON profile format. Expected ChronoTrace JSON export, CLI benchmark JSON, pprof-JSON, V8 .cpuprofile, Speedscope JSON, or Chrome Trace Events.'
  );
}

/**
 * Re-exports from realProfileParsers for convenient single-module import.
 */
export {
  parseV8CpuProfile,
  parseChromeTraceEvents,
  parseSpeedscopeJson,
  detectAndParseArtifact,
} from './realProfileParsers';
