import test from 'node:test';
import assert from 'node:assert/strict';
import { CODE_PRESETS } from './presets';
import { runCodeProfiler } from './profilerEngine';
import {
  evaluateResourceThresholds,
  reconcileThresholdNotifications,
} from './resourceThresholds';
import {
  DEFAULT_HEATMAP_ITERATIONS,
  DEFAULT_HEATMAP_N_SCALES,
  classifyHeatmapBucket,
  computeScalingHeatmap,
  resolveHeatmapSourcePair,
} from './scalingHeatmap';

test('reconcileThresholdNotifications emits real-time breach, suppresses duplicates, and emits resolved notice', () => {
  const pyPreset = CODE_PRESETS.find((p) => p.id === 'py-log-analytics')!;
  const unoptReport = runCodeProfiler({
    code: pyPreset.code,
    language: 'python',
    iterations: 1000,
    inputScaleN: 1200,
    presetId: pyPreset.id,
  });
  const optReport = runCodeProfiler({
    code: pyPreset.optimizedCode,
    language: 'python',
    iterations: 1000,
    inputScaleN: 1200,
    presetId: pyPreset.id,
  });

  const strictConfig = { enabled: true, maxCpuTimeMs: 200, maxPeakHeapKb: 512 };
  const breachEval = evaluateResourceThresholds(unoptReport, strictConfig);
  assert.equal(breachEval.anyExceeded, true);
  assert.equal(breachEval.severity, 'critical');
  assert.ok(breachEval.cpuUtilizationPct > 100);
  assert.ok(breachEval.heapUtilizationPct > 100);

  // Transition 1: Initial breach fires live notification
  const step1 = reconcileThresholdNotifications({
    previousEvents: [],
    previousStateKey: null,
    wasPreviouslyExceeded: false,
    report: unoptReport,
    evaluation: breachEval,
    now: new Date('2026-12-07T14:55:00Z'),
  });
  assert.ok(step1.emittedEvent, 'Should emit breach notification on threshold violation');
  assert.equal(step1.emittedEvent.kind, 'breach');
  assert.equal(step1.emittedEvent.severity, 'critical');
  assert.equal(step1.events.length, 1);

  // Transition 2: Re-evaluating identical state suppresses duplicate toast spam
  const step2 = reconcileThresholdNotifications({
    previousEvents: step1.events,
    previousStateKey: step1.nextStateKey,
    wasPreviouslyExceeded: true,
    report: unoptReport,
    evaluation: breachEval,
    now: new Date('2026-12-07T14:55:02Z'),
  });
  assert.equal(step2.emittedEvent, null, 'Identical breach state should not re-emit duplicate alert');
  assert.equal(step2.events.length, 1);

  // Transition 3: Tightening limits escalates alert
  const tighterEval = evaluateResourceThresholds(unoptReport, {
    enabled: true,
    maxCpuTimeMs: 100,
    maxPeakHeapKb: 256,
  });
  const step3 = reconcileThresholdNotifications({
    previousEvents: step2.events,
    previousStateKey: step2.nextStateKey,
    wasPreviouslyExceeded: true,
    report: unoptReport,
    evaluation: tighterEval,
    now: new Date('2026-12-07T14:55:04Z'),
  });
  assert.ok(step3.emittedEvent);
  assert.equal(step3.emittedEvent.kind, 'escalated');
  assert.equal(step3.events.length, 2);

  // Transition 4: Optimizing code resolves breach and emits recovery notification
  const okEval = evaluateResourceThresholds(optReport, {
    enabled: true,
    maxCpuTimeMs: 500,
    maxPeakHeapKb: 1024,
  });
  assert.equal(okEval.anyExceeded, false);
  const step4 = reconcileThresholdNotifications({
    previousEvents: step3.events,
    previousStateKey: step3.nextStateKey,
    wasPreviouslyExceeded: true,
    report: optReport,
    evaluation: okEval,
    now: new Date('2026-12-07T14:55:06Z'),
  });
  assert.ok(step4.emittedEvent);
  assert.equal(step4.emittedEvent.kind, 'resolved');
  assert.equal(step4.events.length, 3);
});

test('computeScalingHeatmap builds 5x5 N-scale x iterations matrix and accurately distinguishes improvements vs regressions', () => {
  const litestarPreset = CODE_PRESETS.find((p) => p.id === 'py-litestar-polars')!;

  // Forward comparison: unoptimized -> optimized should show improvements across all 25 cells
  const improvementMatrix = computeScalingHeatmap({
    baselineCode: litestarPreset.code,
    currentCode: litestarPreset.optimizedCode,
    language: 'python',
    presetId: litestarPreset.id,
    comparisonLabel: 'Unoptimized vs Optimized',
    metric: 'cpuTime',
    activeInputScaleN: 1200,
    activeIterations: 1000,
  });

  assert.equal(improvementMatrix.rows.length, DEFAULT_HEATMAP_N_SCALES.length);
  assert.equal(improvementMatrix.iterationSteps.length, DEFAULT_HEATMAP_ITERATIONS.length);
  const allCells = improvementMatrix.rows.flatMap((r) => r.cells);
  assert.equal(allCells.length, 25);
  assert.equal(improvementMatrix.improvedCount, 25);
  assert.equal(improvementMatrix.regressedCount, 0);
  assert.ok(allCells.every((c) => c.cpuDeltaPct < 0 && c.performanceScorePct > 0));
  assert.equal(
    allCells.filter((c) => c.isCurrentConfigCell).length,
    1,
    'Exactly one cell should match the active (N, iterations) coordinate'
  );

  // Reverse comparison: optimized baseline -> unoptimized current should flag regressions across all 25 cells
  const regressionMatrix = computeScalingHeatmap({
    baselineCode: litestarPreset.optimizedCode,
    currentCode: litestarPreset.code,
    language: 'python',
    presetId: litestarPreset.id,
    comparisonLabel: 'Optimized Baseline vs Regressed Current',
    metric: 'cpuTime',
  });
  assert.equal(regressionMatrix.regressedCount, 25);
  assert.equal(regressionMatrix.improvedCount, 0);
  assert.ok(
    regressionMatrix.rows.flatMap((r) => r.cells).every((c) => c.cpuDeltaPct > 0 && c.performanceScorePct < 0)
  );

  // Throughput metric treats positive delta as improvement
  const throughputMatrix = computeScalingHeatmap({
    baselineCode: litestarPreset.code,
    currentCode: litestarPreset.optimizedCode,
    language: 'python',
    presetId: litestarPreset.id,
    comparisonLabel: 'Unoptimized vs Optimized',
    metric: 'throughput',
  });
  assert.equal(throughputMatrix.improvedCount, 25);
  assert.ok(
    throughputMatrix.rows.flatMap((r) => r.cells).every((c) => c.activeDeltaPct > 0)
  );

  assert.equal(classifyHeatmapBucket(55), 'strong-improvement');
  assert.equal(classifyHeatmapBucket(12), 'improvement');
  assert.equal(classifyHeatmapBucket(0), 'neutral');
  assert.equal(classifyHeatmapBucket(-12), 'regression');
  assert.equal(classifyHeatmapBucket(-40), 'severe-regression');
});

test('resolveHeatmapSourcePair uses pinned baseline when available and falls back to preset diff otherwise', () => {
  const rustPreset = CODE_PRESETS.find((p) => p.id === 'rs-tokio-axum')!;
  const baseReport = runCodeProfiler({
    code: rustPreset.code,
    language: 'rust',
    iterations: 1000,
    inputScaleN: 1000,
    presetId: rustPreset.id,
  });
  const optReport = runCodeProfiler({
    code: rustPreset.optimizedCode,
    language: 'rust',
    iterations: 1000,
    inputScaleN: 1000,
    presetId: rustPreset.id,
  });

  const withBaseline = resolveHeatmapSourcePair({
    mode: 'baseline-vs-current',
    baselineReport: baseReport,
    currentReport: optReport,
    activePreset: rustPreset,
  });
  assert.equal(withBaseline.comparisonLabel, 'Pinned Baseline vs. Current Profile');

  const withoutBaseline = resolveHeatmapSourcePair({
    mode: 'baseline-vs-current',
    baselineReport: null,
    currentReport: baseReport,
    activePreset: rustPreset,
  });
  assert.equal(withoutBaseline.comparisonLabel, 'Unoptimized Preset vs. Optimized Implementation');
});
