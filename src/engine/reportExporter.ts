import { LANGUAGES, getLanguageMetadata } from './presets';
import { formatBytes, formatDurationUs } from './profilerEngine';
import { CodePreset, ProfileReport } from './types';

export interface AiBottleneckExplanation {
  executiveSummary: string;
  cpuAndAlgorithmicDiagnosis: string;
  memoryAndAllocatorDiagnosis: string;
  refactoringSteps: string[];
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serializes a ProfileReport (plus any generated AI Analysis Summary entries) into formatted JSON.
 */
export function serializeProfileToJson(
  report: ProfileReport,
  aiAnalyses: Record<string, AiBottleneckExplanation> = {}
): string {
  const langMeta = getLanguageMetadata(report.language, report.pythonVersion);
  const payload = {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    runtime: {
      languageId: report.language,
      languageName: langMeta.name,
      runtimeEngine: langMeta.runtimeName,
      memoryModel: langMeta.memoryModel,
      pythonVersion: report.pythonVersion ?? null,
      threadCount: report.threadCount ?? null,
    },
    summary: {
      presetId: report.presetId,
      iterations: report.iterations,
      inputScaleN: report.inputScaleN,
      totalDurationUs: report.totalDurationUs,
      peakHeapBytes: report.peakHeapBytes,
      totalAllocatedBytes: report.totalAllocatedBytes,
      totalAllocationsCount: report.totalAllocationsCount,
      throughputOpsPerSec: report.throughputOpsPerSec,
      gcPauseTotalUs: report.gcPauseTotalUs,
      gcCycles: report.gcCycles,
      overallTimeComplexity: report.overallTimeComplexity,
      overallSpaceComplexity: report.overallSpaceComplexity,
      totalFfiOverheadUs: report.totalFfiOverheadUs,
      crossLanguageCallsCount: report.crossLanguageCallsCount,
      languageBreakdown: report.languageBreakdown,
      gcSummary: report.gcSummary,
      gilTelemetry: report.gilTelemetry ?? null,
    },
    gcTraceEvents: report.gcTraceEvents,
    functions: report.functions.map((fn) => ({
      ...fn,
      aiAnalysisSummary: aiAnalyses[fn.id] ?? null,
    })),
    scalingCurve: report.scalingCurve,
    timeline: report.timeline,
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Serializes a ProfileReport's per-function metrics into an RFC-4180 CSV document for external documentation.
 */
export function serializeProfileToCsv(report: ProfileReport): string {
  const headers = [
    'Language',
    'Function',
    'Signature',
    'StartLine',
    'EndLine',
    'Calls',
    'SelfTimeUs',
    'TotalTimeUs',
    'SelfCpuPercent',
    'TotalCpuPercent',
    'LatencyMinUs',
    'LatencyP50Us',
    'LatencyAvgUs',
    'LatencyP95Us',
    'LatencyP99Us',
    'LatencyMaxUs',
    'SelfHeapBytes',
    'BytesPerCall',
    'PeakRetainedBytes',
    'AllocsPerOp',
    'StackBytesPerCall',
    'MemoryPercent',
    'GcPressureScore',
    'CyclomaticComplexity',
    'TimeComplexity',
    'SpaceComplexity',
    'CacheMissRatePct',
    'BranchMispredictPct',
    'InstructionsPerCycle',
    'BottleneckType',
    'RecommendationTitle',
    'ImpactEstimate',
  ];

  const rows = report.functions.map((fn) =>
    [
      fn.language ?? report.language,
      fn.name,
      fn.signature,
      fn.startLine,
      fn.endLine,
      fn.calls,
      fn.selfTimeUs,
      fn.totalTimeUs,
      fn.cpuPercent,
      fn.totalCpuPercent,
      fn.latencyMinUs,
      fn.latencyP50Us,
      fn.latencyAvgUs,
      fn.latencyP95Us,
      fn.latencyP99Us,
      fn.latencyMaxUs,
      fn.selfHeapBytes,
      fn.bytesPerCall,
      fn.peakRetainedBytes,
      fn.allocsPerOp,
      fn.stackBytesPerCall,
      fn.memoryPercent,
      fn.gcPressureScore,
      fn.cyclomaticComplexity,
      fn.estimatedBigO,
      fn.spaceComplexity,
      fn.cacheMissRate,
      fn.branchMispredictRate,
      fn.instructionsPerCycle,
      fn.bottleneckType,
      fn.optimizationHint.title,
      fn.optimizationHint.impactEstimate,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

function sanitizePdfText(raw: string): string {
  return raw
    .replace(/μs/g, 'us')
    .replace(/²/g, '^2')
    .replace(/ⁿ/g, '^n')
    .replace(/·/g, '|')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '--')
    .replace(/→/g, '->')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapTextLine(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

/**
 * Generates a self-contained, printable PDF 1.4 summary document containing the profile metrics,
 * per-function telemetry table, asymptotic scaling curve, and optimization recommendations.
 */
export function serializeProfileToPdf(
  report: ProfileReport,
  activePreset?: CodePreset,
  aiAnalyses: Record<string, AiBottleneckExplanation> = {}
): string {
  const langMeta = getLanguageMetadata(report.language, report.pythonVersion);
  const ops: string[] = [];

  const drawRect = (
    x: number,
    y: number,
    w: number,
    h: number,
    fillRgb: [number, number, number],
    strokeRgb?: [number, number, number]
  ) => {
    ops.push(`${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg`);
    if (strokeRgb) {
      ops.push(`${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG`);
      ops.push(`0.75 w`);
      ops.push(`${x} ${y} ${w} ${h} re B`);
    } else {
      ops.push(`${x} ${y} ${w} ${h} re f`);
    }
  };

  const drawLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    rgb: [number, number, number] = [0.82, 0.85, 0.9]
  ) => {
    ops.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} RG 0.6 w ${x1} ${y1} m ${x2} ${y2} l S`);
  };

  const drawText = (
    text: string,
    x: number,
    y: number,
    font: 'F1' | 'F2' | 'F3' = 'F1',
    size = 9,
    rgb: [number, number, number] = [0.1, 0.14, 0.2]
  ) => {
    const safe = sanitizePdfText(text);
    ops.push(
      `BT /${font} ${size} Tf ${rgb[0]} ${rgb[1]} ${rgb[2]} rg 1 0 0 1 ${x} ${y} Tm (${safe}) Tj ET`
    );
  };

  // 1. Top Dark Slate Header Banner
  drawRect(36, 712, 540, 50, [0.06, 0.09, 0.16]);
  drawText(
    'CHRONOTRACE POLYGLOT PERFORMANCE BENCHMARK & PROFILER REPORT',
    48,
    742,
    'F2',
    11,
    [0.96, 0.98, 1.0]
  );
  const presetTitle = activePreset?.title ?? report.presetId;
  drawText(
    `Workload: ${presetTitle}  |  Runtime: ${langMeta.name} (${langMeta.runtimeName})`,
    48,
    724,
    'F1',
    8.5,
    [0.72, 0.8, 0.92]
  );

  // 2. Runtime & Workload Configuration Metadata Strip
  let cursorY = 694;
  drawText(
    `Iterations: ${report.iterations.toLocaleString()} calls   |   Payload Scale: N = ${report.inputScaleN.toLocaleString()}   |   Memory Model: ${langMeta.memoryModel}`,
    36,
    cursorY,
    'F1',
    8,
    [0.28, 0.33, 0.41]
  );
  cursorY -= 12;
  drawLine(36, cursorY, 576, cursorY);

  // 3. 5-Column Aggregate KPI Summary Cards
  cursorY -= 52;
  const kpis = [
    {
      label: 'Total CPU Time',
      value: formatDurationUs(report.totalDurationUs),
      sub: `${report.functions.length} traced functions`,
    },
    {
      label: 'Peak Resident Heap',
      value: formatBytes(report.peakHeapBytes),
      sub: `${formatBytes(report.totalAllocatedBytes)} cum. alloc`,
    },
    {
      label: 'Heap Allocations',
      value: report.totalAllocationsCount.toLocaleString(),
      sub: langMeta.hasGarbageCollector
        ? `${report.gcCycles} GC cycles (${formatDurationUs(report.gcPauseTotalUs)})`
        : '0 GC pauses (RAII)',
    },
    {
      label: 'Throughput',
      value: `${report.throughputOpsPerSec.toLocaleString()} ops/s`,
      sub: `Avg ${formatDurationUs(report.totalDurationUs / Math.max(1, report.iterations))}/iter`,
    },
    {
      label: 'Big-O Bound',
      value: `${report.overallTimeComplexity} Time`,
      sub: `Space: ${report.overallSpaceComplexity}`,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const boxX = 36 + idx * 109;
    drawRect(boxX, cursorY, 104, 44, [0.97, 0.98, 0.99], [0.85, 0.88, 0.92]);
    drawText(kpi.label, boxX + 7, cursorY + 31, 'F1', 7.5, [0.39, 0.45, 0.54]);
    drawText(kpi.value, boxX + 7, cursorY + 17, 'F2', 10, [0.06, 0.09, 0.16]);
    drawText(kpi.sub, boxX + 7, cursorY + 6, 'F1', 6.8, [0.39, 0.45, 0.54]);
  });

  // 4. Multi-Language System Breakdown (if applicable)
  if (report.language === 'polyglot' || report.languageBreakdown.length > 1) {
    cursorY -= 26;
    drawRect(36, cursorY, 540, 20, [0.95, 0.96, 1.0], [0.8, 0.84, 0.94]);
    const breakdownSummary = report.languageBreakdown
      .map(
        (b) =>
          `${LANGUAGES[b.language].shortName}: ${b.cpuSharePct}% CPU (${formatDurationUs(
            b.selfTimeUs
          )}), ${b.heapSharePct}% Heap`
      )
      .join('   |   ');
    drawText(
      `Polyglot Breakdown: ${breakdownSummary}   |   FFI Overhead: ${formatDurationUs(
        report.totalFfiOverheadUs
      )}`,
      44,
      cursorY + 6,
      'F2',
      7.5,
      [0.18, 0.24, 0.48]
    );
  }

  // 5. Per-Function Call Metrics Table
  cursorY -= 22;
  drawText(
    'PER-FUNCTION CPU, MEMORY & LATENCY TELEMETRY',
    36,
    cursorY,
    'F2',
    9,
    [0.06, 0.09, 0.16]
  );

  cursorY -= 18;
  drawRect(36, cursorY, 540, 15, [0.92, 0.94, 0.97]);
  drawText('Function (Lang)', 42, cursorY + 4, 'F2', 7.5, [0.15, 0.2, 0.28]);
  drawText('Calls', 180, cursorY + 4, 'F2', 7.5, [0.15, 0.2, 0.28]);
  drawText('Self CPU (%)', 228, cursorY + 4, 'F2', 7.5, [0.15, 0.2, 0.28]);
  drawText('Total CPU', 302, cursorY + 4, 'F2', 7.5, [0.15, 0.2, 0.28]);
  drawText('p50 / p99', 362, cursorY + 4, 'F2', 7.5, [0.15, 0.2, 0.28]);
  drawText('Heap Alloc', 435, cursorY + 4, 'F2', 7.5, [0.15, 0.2, 0.28]);
  drawText('Big-O / Status', 495, cursorY + 4, 'F2', 7.5, [0.15, 0.2, 0.28]);

  for (const fn of report.functions.slice(0, 10)) {
    cursorY -= 16;
    drawLine(36, cursorY, 576, cursorY, [0.9, 0.92, 0.95]);
    const fnLangShort = LANGUAGES[fn.language]?.shortName ?? fn.language;
    const fnLabel = `${fn.name}() [${fnLangShort}]`.slice(0, 26);
    drawText(fnLabel, 42, cursorY + 4, 'F3', 7.5, [0.06, 0.09, 0.16]);
    drawText(fn.calls.toLocaleString(), 180, cursorY + 4, 'F3', 7.2, [0.2, 0.25, 0.33]);
    drawText(
      `${formatDurationUs(fn.selfTimeUs)} (${fn.cpuPercent}%)`,
      228,
      cursorY + 4,
      'F3',
      7.2,
      [0.06, 0.09, 0.16]
    );
    drawText(formatDurationUs(fn.totalTimeUs), 302, cursorY + 4, 'F3', 7.2, [0.2, 0.25, 0.33]);
    drawText(
      `${formatDurationUs(fn.latencyP50Us)}/${formatDurationUs(fn.latencyP99Us)}`,
      362,
      cursorY + 4,
      'F3',
      6.8,
      [0.2, 0.25, 0.33]
    );
    drawText(
      `${formatBytes(fn.selfHeapBytes)} (${fn.allocsPerOp}/op)`,
      435,
      cursorY + 4,
      'F3',
      6.8,
      [0.2, 0.25, 0.33]
    );
    drawText(
      `${fn.estimatedBigO} | ${fn.bottleneckType}`.slice(0, 18),
      495,
      cursorY + 4,
      'F1',
      6.8,
      [0.15, 0.2, 0.28]
    );
  }

  // 6. Asymptotic Scaling Curve Summary
  cursorY -= 24;
  drawText(
    'EMPIRICAL ASYMPTOTIC SCALING CURVE (N = 250 -> 5,000)',
    36,
    cursorY,
    'F2',
    8.5,
    [0.06, 0.09, 0.16]
  );
  cursorY -= 14;
  const scalingSummary = report.scalingCurve
    .map((pt) => `N=${pt.inputSizeN}: ${formatDurationUs(pt.totalTimeUs)} (${pt.peakHeapKb} KB)`)
    .join('   |   ');
  drawText(scalingSummary, 36, cursorY, 'F3', 7.2, [0.2, 0.25, 0.33]);

  // 7. Bottleneck Diagnostics & Optimization Recommendations
  cursorY -= 24;
  drawLine(36, cursorY + 10, 576, cursorY + 10);
  drawText(
    'PROFILER BOTTLENECK DIAGNOSTICS & OPTIMIZATION RECOMMENDATIONS',
    36,
    cursorY - 2,
    'F2',
    9,
    [0.06, 0.09, 0.16]
  );
  cursorY -= 16;

  for (const fn of report.functions.slice(0, 4)) {
    if (cursorY < 75) break;
    drawText(
      `- ${fn.name}() [${fn.bottleneckType} | ${fn.optimizationHint.impactEstimate}]: ${fn.optimizationHint.title}`,
      40,
      cursorY,
      'F2',
      7.8,
      [0.1, 0.18, 0.35]
    );
    cursorY -= 11;

    const aiEntry = aiAnalyses[fn.id];
    const explanationSource = aiEntry
      ? `AI Diagnosis: ${aiEntry.executiveSummary}`
      : fn.optimizationHint.explanation;

    const wrappedLines = wrapTextLine(explanationSource, 98).slice(0, 2);
    for (const line of wrappedLines) {
      drawText(line, 48, cursorY, 'F1', 7.3, [0.25, 0.3, 0.38]);
      cursorY -= 10;
    }
    cursorY -= 4;
  }

  // Footer
  drawLine(36, 42, 576, 42);
  drawText(
    `Generated by ChronoTrace Polyglot Profiler  |  Exported ${new Date().toISOString()}`,
    36,
    30,
    'F1',
    7.2,
    [0.45, 0.5, 0.58]
  );

  const streamContent = ops.join('\n');

  const objects: string[] = [
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj`,
    `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj`,
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >> >> >>\nendobj`,
    `4 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj`,
    `5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj`,
    `6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj`,
    `7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];

  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += `${obj}\n`;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += `0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  pdf += `startxref\n${xrefOffset}\n%%EOF\n`;

  return pdf;
}

/**
 * Triggers a browser file download for a serialized JSON, CSV, or PDF report.
 */
export function triggerFileDownload(
  content: BlobPart,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
