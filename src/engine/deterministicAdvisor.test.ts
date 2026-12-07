import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_OLLAMA_CONFIG,
  generateDeterministicAdvice,
  queryLocalOllamaAdvisor,
} from './deterministicAdvisor';
import { CODE_PRESETS } from './presets';
import { runCodeProfiler } from './profilerEngine';

test('generateDeterministicAdvice flags hotspots, tail latency, allocation pressure, and Big-O risks with zero network calls', () => {
  const preset = CODE_PRESETS[0];
  const report = runCodeProfiler({
    code: preset.code,
    language: preset.language,
    iterations: preset.defaultIterations,
    inputScaleN: preset.defaultInputN,
    presetId: preset.id,
  });

  const hotFn = report.functions[0];
  assert.ok(hotFn, 'Profile report should have at least one function');

  const advice = generateDeterministicAdvice(hotFn, report, report.sourceLines);
  assert.equal(advice.engine, 'deterministic-local');
  assert.ok(advice.severityScore >= 15 && advice.severityScore <= 100);
  assert.ok(advice.findings.length >= 1);
  assert.ok(advice.checklist.length >= 2);
  assert.ok(advice.executiveSummary.includes(hotFn.name));
  assert.ok(advice.cpuAndAlgorithmicDiagnosis.length > 20);
  assert.ok(advice.memoryAndAllocatorDiagnosis.length > 20);
  assert.equal(advice.refactoringSteps.length, advice.checklist.length);
});

test('generateDeterministicAdvice detects severe tail latency spikes and O(n^2) scaling risks', () => {
  const preset = CODE_PRESETS[0];
  const report = runCodeProfiler({
    code: preset.code,
    language: preset.language,
    iterations: 200,
    inputScaleN: 1000,
    presetId: preset.id,
  });

  const syntheticHotFn = {
    ...report.functions[0],
    cpuPercent: 52,
    latencyP50Us: 10,
    latencyP99Us: 85,
    allocsPerOp: 8,
    gcPressureScore: 78,
    estimatedBigO: 'O(n²)' as const,
  };

  const advice = generateDeterministicAdvice(syntheticHotFn, report);
  assert.ok(advice.findings.some((f) => f.id === 'hot-frame-critical'));
  assert.ok(advice.findings.some((f) => f.id === 'tail-latency-spike'));
  assert.ok(advice.findings.some((f) => f.id === 'alloc-pressure-high'));
  assert.ok(advice.findings.some((f) => f.id === 'bigo-regression'));
  assert.equal(advice.tailRatio, 8.5);
  assert.ok(advice.severityScore >= 85);
});

test('queryLocalOllamaAdvisor returns deterministic advice immediately when disabled by default', async () => {
  assert.equal(DEFAULT_OLLAMA_CONFIG.enabled, false);
  const preset = CODE_PRESETS[0];
  const report = runCodeProfiler({
    code: preset.code,
    language: preset.language,
    iterations: 100,
    inputScaleN: 250,
    presetId: preset.id,
  });

  const advice = await queryLocalOllamaAdvisor(
    DEFAULT_OLLAMA_CONFIG,
    report.functions[0],
    report
  );
  assert.equal(advice.engine, 'deterministic-local');
});
