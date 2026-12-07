import test from 'node:test';
import assert from 'node:assert/strict';
import { CODE_PRESETS } from './presets';
import {
  exportToCollapsedStacks,
  exportToPprofJson,
  parseCollapsedStacks,
  parseImportedProfileJson,
} from './profileCodec';
import { runCodeProfiler } from './profilerEngine';
import { serializeProfileToJson } from './reportExporter';

test('exportToCollapsedStacks and parseCollapsedStacks round-trip polyglot stacks accurately', () => {
  const preset = CODE_PRESETS[0];
  const report = runCodeProfiler({
    code: preset.code,
    language: preset.language,
    iterations: 100,
    inputScaleN: 500,
    presetId: preset.id,
  });

  const folded = exportToCollapsedStacks(report);
  const lines = folded.trim().split('\n');
  assert.ok(lines.length >= 1, 'Exported folded output should contain at least one stack line');
  assert.ok(lines.every((l) => /^.+\s+\d+$/.test(l)), 'Every folded line must end with integer weight');

  const reimported = parseCollapsedStacks(folded, { title: 'roundtrip.folded' });
  assert.ok(reimported.functions.length >= 1);
  assert.ok(reimported.totalDurationUs > 0);
  assert.equal(reimported.presetId, 'imported:roundtrip.folded');
});

test('parseCollapsedStacks infers polyglot languages and builds caller/callee graph', () => {
  const sampleFolded = [
    '# ChronoTrace CLI collapsed stacks',
    'root;[py] main;[py] tokenize_events 420',
    'root;[rust] main;[rust] engine::aggregate_bucket 180',
    'root;[go] main;main.flushBatch 95',
    'root;[ts] main;[ts] renderFrame.ts 60',
  ].join('\n');

  const report = parseCollapsedStacks(sampleFolded, { title: 'cli-bench.folded' });
  assert.equal(report.language, 'polyglot');
  assert.equal(report.totalDurationUs, 755);
  assert.equal(report.functions[0].name, 'tokenize_events');
  assert.ok(report.languageBreakdown.length >= 4);
});

test('exportToPprofJson and parseImportedProfileJson round-trip pprof-JSON and ChronoTrace JSON', () => {
  const preset = CODE_PRESETS[0];
  const report = runCodeProfiler({
    code: preset.code,
    language: preset.language,
    iterations: 100,
    inputScaleN: 250,
    presetId: preset.id,
  });

  const pprofText = exportToPprofJson(report);
  const fromPprof = parseImportedProfileJson(pprofText);
  assert.ok(fromPprof.functions.length >= 1);
  assert.ok(fromPprof.totalDurationUs > 0);

  const ctJson = serializeProfileToJson(report);
  const fromCtJson = parseImportedProfileJson(ctJson);
  assert.equal(fromCtJson.functions.length, report.functions.length);

  const cliJson = JSON.stringify({
    workload: 'compute',
    collapsed_stacks: 'root;[py] compute_primes 1200\nroot;[rust] compute_primes 90\n',
  });
  const fromCli = parseImportedProfileJson(cliJson);
  assert.equal(fromCli.language, 'polyglot');
  assert.equal(fromCli.totalDurationUs, 1290);
});
