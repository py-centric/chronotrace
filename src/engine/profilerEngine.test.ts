import test from 'node:test';
import assert from 'node:assert/strict';
import { CODE_PRESETS } from './presets';
import {
  compareProfiles,
  extractFunctions,
  filterFunctionsByName,
  formatBytes,
  formatDurationUs,
  runCodeProfiler,
} from './profilerEngine';
import {
  serializeProfileToCsv,
  serializeProfileToJson,
  serializeProfileToPdf,
} from './reportExporter';
import { computeLineDiff } from './codeDiff';
import { LanguageId } from './types';

test('extractFunctions parses function definitions across Python, Rust, Go, TS/JS, Dart, and Polyglot', () => {
  const languages: LanguageId[] = ['python', 'rust', 'go', 'ts', 'dart', 'polyglot'];
  for (const lang of languages) {
    const preset = CODE_PRESETS.find((p) => p.language === lang);
    assert.ok(preset, `Preset should exist for ${lang}`);
    const fns = extractFunctions(preset.code, lang);
    assert.ok(fns.length >= 3, `Expected at least 3 functions in ${lang} preset, got ${fns.length}`);
    for (const fn of fns) {
      assert.ok(fn.name.length > 0, 'Function name must be non-empty');
      assert.ok(fn.endLine >= fn.startLine, `Invalid line range for ${fn.name}`);
      assert.ok(fn.language, `Function ${fn.name} must have an attributed BaseLanguageId`);
    }
  }
});

test('runCodeProfiler profiles multi-language systems with cross-language FFI overhead and runtime breakdown', () => {
  const polyPreset = CODE_PRESETS.find((p) => p.id === 'poly-py-go-rust')!;
  const report = runCodeProfiler({
    code: polyPreset.code,
    language: 'polyglot',
    iterations: polyPreset.defaultIterations,
    inputScaleN: polyPreset.defaultInputN,
    presetId: polyPreset.id,
  });

  assert.equal(report.language, 'polyglot');
  assert.ok(report.languageBreakdown.length >= 3, 'Should detect Python, Go, and Rust in polyglot system');
  const detectedLangs = new Set(report.languageBreakdown.map((b) => b.language));
  assert.ok(detectedLangs.has('python'), 'Should detect Python functions');
  assert.ok(detectedLangs.has('go'), 'Should detect Go functions');
  assert.ok(detectedLangs.has('rust'), 'Should detect Rust functions');
  assert.ok(report.totalFfiOverheadUs > 0, 'Multi-language system should record positive FFI marshaling overhead');
  assert.ok(report.crossLanguageCallsCount > 0, 'Multi-language system should record cross-language call counts');
});

test('filterFunctionsByName filters functions case-insensitively by name, signature, or language', () => {
  const polyPreset = CODE_PRESETS.find((p) => p.id === 'poly-py-go-rust')!;
  const report = runCodeProfiler({
    code: polyPreset.code,
    language: 'polyglot',
    iterations: 1000,
    inputScaleN: 1000,
    presetId: polyPreset.id,
  });

  assert.equal(filterFunctionsByName(report.functions, '').length, report.functions.length);
  const kernelMatches = filterFunctionsByName(report.functions, 'l2_kernel');
  assert.equal(kernelMatches.length, 1);
  assert.equal(kernelMatches[0].name, 'compute_rust_l2_kernel');
  assert.equal(kernelMatches[0].language, 'rust');

  const rustLangMatches = filterFunctionsByName(report.functions, 'rust');
  assert.ok(rustLangMatches.length >= 1);
  assert.ok(rustLangMatches.every((fn) => fn.language === 'rust'));
});

test('runCodeProfiler computes valid per-function CPU, memory, latency, and flame graph metrics', () => {
  const rustPreset = CODE_PRESETS.find((p) => p.id === 'rs-zero-copy-parser')!;
  const report = runCodeProfiler({
    code: rustPreset.code,
    language: 'rust',
    iterations: 2000,
    inputScaleN: 1000,
    presetId: rustPreset.id,
  });

  assert.equal(report.language, 'rust');
  assert.ok(report.totalDurationUs > 0, 'Total duration must be positive');
  assert.ok(report.peakHeapBytes > 0, 'Peak heap bytes must be positive');
  assert.equal(report.functions.length, 4);
  assert.equal(report.timeline.length, 24);
  assert.equal(report.scalingCurve.length, 5);

  const cpuPctSum = report.functions.reduce((acc, f) => acc + f.cpuPercent, 0);
  assert.ok(cpuPctSum >= 98 && cpuPctSum <= 102, `CPU percentages should sum to ~100%, got ${cpuPctSum}`);

  for (const fn of report.functions) {
    assert.ok(fn.calls >= 2000, `Function ${fn.name} should have at least 2000 calls`);
    assert.ok(fn.totalTimeUs >= fn.selfTimeUs, `Total time >= self time for ${fn.name}`);
    assert.ok(fn.latencyP99Us >= fn.latencyP50Us, `p99 >= p50 for ${fn.name}`);
  }
});

test('compareProfiles detects CPU and memory improvements when applying optimized code across all 6 language modes', () => {
  const languages: LanguageId[] = ['python', 'rust', 'go', 'ts', 'dart', 'polyglot'];

  for (const lang of languages) {
    const preset = CODE_PRESETS.find((p) => p.language === lang)!;
    const baseline = runCodeProfiler({
      code: preset.code,
      language: lang,
      iterations: preset.defaultIterations,
      inputScaleN: preset.defaultInputN,
      presetId: preset.id,
    });

    const optimized = runCodeProfiler({
      code: preset.optimizedCode,
      language: lang,
      iterations: preset.defaultIterations,
      inputScaleN: preset.defaultInputN,
      presetId: preset.id,
    });

    const diff = compareProfiles(baseline, optimized);
    assert.ok(
      diff.totalTimeDeltaPct < 0,
      `Expected optimized ${lang} preset to reduce total CPU time, got ${diff.totalTimeDeltaPct}%`
    );
    assert.ok(
      diff.peakHeapDeltaPct < 0,
      `Expected optimized ${lang} preset to reduce peak heap memory, got ${diff.peakHeapDeltaPct}%`
    );
    assert.ok(
      diff.throughputDeltaPct > 0,
      `Expected optimized ${lang} preset to increase throughput ops/sec, got ${diff.throughputDeltaPct}%`
    );
  }
});

test('formatDurationUs and formatBytes produce clean tabular strings', () => {
  assert.equal(formatDurationUs(420), '420 μs');
  assert.equal(formatDurationUs(15400), '15.40 ms');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(20480), '20.0 KB');
});

test('serializeProfileToJson, serializeProfileToCsv, and serializeProfileToPdf export valid JSON, CSV, and PDF documents', () => {
  const pyPreset = CODE_PRESETS.find((p) => p.id === 'py-log-analytics')!;
  const report = runCodeProfiler({
    code: pyPreset.code,
    language: 'python',
    iterations: 1000,
    inputScaleN: 1200,
    presetId: pyPreset.id,
  });

  const jsonOutput = serializeProfileToJson(report);
  const parsedJson = JSON.parse(jsonOutput);
  assert.equal(parsedJson.runtime.languageId, 'python');
  assert.equal(parsedJson.functions.length, report.functions.length);
  assert.equal(parsedJson.summary.iterations, 1000);

  const csvOutput = serializeProfileToCsv(report);
  const csvLines = csvOutput.trim().split('\n');
  assert.equal(csvLines.length, report.functions.length + 1);
  assert.ok(csvLines[0].startsWith('Language,Function,Signature,StartLine'));
  assert.ok(csvLines[1].includes('python,'));

  const pdfOutput = serializeProfileToPdf(report, pyPreset);
  assert.ok(pdfOutput.startsWith('%PDF-1.4'), 'PDF output must begin with %PDF-1.4 header');
  assert.ok(pdfOutput.includes('CHRONOTRACE POLYGLOT PERFORMANCE BENCHMARK'), 'PDF must include report header');
  assert.ok(pdfOutput.includes('extract_token_ngrams'), 'PDF must include profiled function rows');
  assert.ok(pdfOutput.trim().endsWith('%%EOF'), 'PDF output must end with %%EOF marker');
});

test('computeLineDiff accurately identifies added, removed, and unchanged lines between original and optimized code', () => {
  const pyPreset = CODE_PRESETS.find((p) => p.id === 'py-log-analytics')!;
  const diffResult = computeLineDiff(pyPreset.code, pyPreset.optimizedCode);

  assert.ok(diffResult.addedCount > 0, 'Expected added lines in optimized preset');
  assert.ok(diffResult.removedCount > 0, 'Expected removed lines from unoptimized preset');
  assert.ok(diffResult.unchangedCount > 0, 'Expected unchanged lines shared between versions');
  assert.equal(
    diffResult.lines.length,
    diffResult.addedCount + diffResult.removedCount + diffResult.unchangedCount
  );
});

test('evaluateResourceThresholds triggers CPU and memory breach warnings when limits are exceeded', async () => {
  const { KPI_TOOLTIP_DEFINITIONS, evaluateResourceThresholds } = await import(
    './resourceThresholds'
  );

  // Verify all 5 KPI tooltip definitions exist with calculation formula and whyItMatters
  assert.equal(Object.keys(KPI_TOOLTIP_DEFINITIONS).length, 5);
  for (const def of Object.values(KPI_TOOLTIP_DEFINITIONS)) {
    assert.ok(def.formula.length > 0);
    assert.ok(def.howCalculated.length > 10);
    assert.ok(def.whyItMatters.length > 10);
  }

  const pyPreset = CODE_PRESETS.find((p) => p.id === 'py-log-analytics')!;
  const unoptReport = runCodeProfiler({
    code: pyPreset.code,
    language: 'python',
    iterations: 1000,
    inputScaleN: 1200,
    presetId: pyPreset.id,
  });

  // Strict thresholds that unoptimized Python code exceeds (e.g. 500 ms CPU, 1024 KB Heap)
  const breachEval = evaluateResourceThresholds(unoptReport, {
    enabled: true,
    maxCpuTimeMs: 500,
    maxPeakHeapKb: 1024,
  });

  assert.equal(breachEval.anyExceeded, true);
  assert.equal(breachEval.cpuExceeded, true);
  assert.equal(breachEval.heapExceeded, true);
  assert.equal(breachEval.alerts.length, 2);
  assert.ok(breachEval.cpuOveragePct > 0);
  assert.ok(breachEval.heapOveragePct > 0);

  // Optimized code should pass under the same 500 ms CPU / 1024 KB Heap budget
  const optReport = runCodeProfiler({
    code: pyPreset.optimizedCode,
    language: 'python',
    iterations: 1000,
    inputScaleN: 1200,
    presetId: pyPreset.id,
  });

  const passEval = evaluateResourceThresholds(optReport, {
    enabled: true,
    maxCpuTimeMs: 500,
    maxPeakHeapKb: 1024,
  });

  assert.equal(passEval.anyExceeded, false);
  assert.equal(passEval.cpuExceeded, false);
  assert.equal(passEval.heapExceeded, false);
  assert.equal(passEval.alerts.length, 0);
});

test('runCodeProfiler generates garbage collection trace events for GC languages and zero-GC telemetry for Rust', () => {
  const gcLanguages: LanguageId[] = ['python', 'go', 'ts', 'dart', 'polyglot'];
  for (const lang of gcLanguages) {
    const preset = CODE_PRESETS.find((p) => p.language === lang)!;
    const report = runCodeProfiler({
      code: preset.code,
      language: lang,
      iterations: preset.defaultIterations,
      inputScaleN: preset.defaultInputN,
      presetId: preset.id,
    });

    assert.equal(report.gcSummary.isGarbageCollected, true, `${lang} should be marked as garbage-collected`);
    assert.ok(report.gcTraceEvents.length >= 1, `Expected GC trace events for ${lang}`);
    assert.equal(report.gcTraceEvents.length, report.gcCycles);
    for (const ev of report.gcTraceEvents) {
      assert.ok(ev.pauseDurationUs > 0, 'GC pause duration must be positive');
      assert.ok(ev.heapBeforeKb > ev.heapAfterKb, 'GC must reclaim heap memory');
      assert.ok(ev.reclaimedKb > 0, 'Reclaimed KB must be positive');
      assert.ok(ev.triggerFunction.length > 0, 'Trigger function must be attributed');
    }
  }

  const rustPreset = CODE_PRESETS.find((p) => p.language === 'rust')!;
  const rustReport = runCodeProfiler({
    code: rustPreset.code,
    language: 'rust',
    iterations: rustPreset.defaultIterations,
    inputScaleN: rustPreset.defaultInputN,
    presetId: rustPreset.id,
  });

  assert.equal(rustReport.gcSummary.isGarbageCollected, false);
  assert.equal(rustReport.gcCycles, 0);
  assert.equal(rustReport.gcTraceEvents.length, 0);
});

test('Python 3.12-3.15t monitors GIL bottlenecks on standard builds and free-threaded speedup on t-builds', () => {
  const litestarPreset = CODE_PRESETS.find((p) => p.id === 'py-litestar-polars')!;
  assert.ok(litestarPreset, 'Litestar + Polars preset should exist');

  const gilVersions = ['3.12', '3.13', '3.14', '3.15'] as const;
  const freeThreadedVersions = ['3.13t', '3.14t', '3.15t'] as const;

  for (const ver of gilVersions) {
    const report = runCodeProfiler({
      code: litestarPreset.code,
      language: 'python',
      iterations: 1000,
      inputScaleN: 1200,
      presetId: litestarPreset.id,
      pythonVersion: ver,
      threadCount: 4,
    });
    assert.ok(report.gilTelemetry, `Expected gilTelemetry for Python ${ver}`);
    assert.equal(report.gilTelemetry.gilEnabled, true);
    assert.equal(report.gilTelemetry.isFreeThreaded, false);
    assert.ok(report.gilTelemetry.gilHoldPct > 0, `Expected positive GIL hold for Python ${ver}`);
    assert.ok(report.gilTelemetry.gilWaitTimeUs > 0, `Expected positive GIL wait for Python ${ver} at 4T`);
    assert.equal(report.gilTelemetry.threads.length, 4);
    assert.ok(report.gilTelemetry.detectedEcosystem.includes('Litestar'));
    assert.ok(report.gilTelemetry.detectedEcosystem.includes('Polars'));
  }

  for (const ver of freeThreadedVersions) {
    const report = runCodeProfiler({
      code: litestarPreset.code,
      language: 'python',
      iterations: 1000,
      inputScaleN: 1200,
      presetId: litestarPreset.id,
      pythonVersion: ver,
      threadCount: 4,
    });
    assert.ok(report.gilTelemetry, `Expected gilTelemetry for Python ${ver}`);
    assert.equal(report.gilTelemetry.gilEnabled, false);
    assert.equal(report.gilTelemetry.isFreeThreaded, true);
    assert.equal(report.gilTelemetry.gilHoldPct, 0);
    assert.equal(report.gilTelemetry.gilWaitTimeUs, 0);
    assert.equal(report.gilTelemetry.threads.length, 4);
  }

  // Compare Python 3.15 (GIL) vs Python 3.15t (Free-Threaded) at 4 threads
  const py315Gil = runCodeProfiler({
    code: litestarPreset.code,
    language: 'python',
    iterations: 1000,
    inputScaleN: 1200,
    presetId: litestarPreset.id,
    pythonVersion: '3.15',
    threadCount: 4,
  });
  const py315t = runCodeProfiler({
    code: litestarPreset.code,
    language: 'python',
    iterations: 1000,
    inputScaleN: 1200,
    presetId: litestarPreset.id,
    pythonVersion: '3.15t',
    threadCount: 4,
  });

  assert.ok(
    py315t.gilTelemetry!.parallelSpeedupFactor > py315Gil.gilTelemetry!.parallelSpeedupFactor,
    'Python 3.15t should achieve higher parallel speedup than GIL-bound 3.15'
  );
  assert.ok(
    py315t.totalDurationUs < py315Gil.totalDurationUs,
    'Python 3.15t should run faster than GIL-bound Python 3.15 on multi-threaded workload'
  );
});

test('all new ecosystem presets (Litestar/Polars, FastAPI/Pandas/SciPy, Tokio/Axum, Ratatui, React 19, Vue 3, React Native, Polyglot) parse and optimize cleanly', () => {
  const targetIds = [
    'py-litestar-polars',
    'py-fastapi-pandas-scipy',
    'rs-tokio-axum',
    'rs-ratatui-tui',
    'ts-react19-concurrent',
    'ts-vue3-reactivity',
    'ts-react-native-jsi',
    'poly-litestar-axum-react19',
  ];

  for (const presetId of targetIds) {
    const preset = CODE_PRESETS.find((p) => p.id === presetId);
    assert.ok(preset, `Preset ${presetId} must exist`);
    const baseline = runCodeProfiler({
      code: preset.code,
      language: preset.language,
      iterations: preset.defaultIterations,
      inputScaleN: preset.defaultInputN,
      presetId: preset.id,
    });
    const optimized = runCodeProfiler({
      code: preset.optimizedCode,
      language: preset.language,
      iterations: preset.defaultIterations,
      inputScaleN: preset.defaultInputN,
      presetId: preset.id,
    });
    assert.ok(
      baseline.functions.length >= 3,
      `Expected >= 3 functions in ${presetId}, got ${baseline.functions.length}`
    );
    const diff = compareProfiles(baseline, optimized);
    assert.ok(
      diff.totalTimeDeltaPct < 0,
      `Expected ${presetId} optimization to reduce CPU time, got ${diff.totalTimeDeltaPct}%`
    );
    assert.ok(
      diff.peakHeapDeltaPct < 0,
      `Expected ${presetId} optimization to reduce peak heap, got ${diff.peakHeapDeltaPct}%`
    );
    assert.ok(
      diff.throughputDeltaPct > 0,
      `Expected ${presetId} optimization to increase throughput, got ${diff.throughputDeltaPct}%`
    );
  }
});
