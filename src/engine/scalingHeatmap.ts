import { formatBytes, formatDurationUs, runCodeProfiler } from './profilerEngine';
import {
  CodePreset,
  LanguageId,
  ProfileReport,
  PythonRuntimeVersion,
} from './types';

export type HeatmapMetric = 'cpuTime' | 'peakHeap' | 'throughput';

export type HeatmapIntensityBucket =
  | 'strong-improvement'
  | 'improvement'
  | 'neutral'
  | 'regression'
  | 'severe-regression';

export interface ScalingHeatmapCell {
  id: string;
  inputSizeN: number;
  iterations: number;
  baselineCpuUs: number;
  currentCpuUs: number;
  cpuDeltaPct: number;
  baselineHeapBytes: number;
  currentHeapBytes: number;
  heapDeltaPct: number;
  baselineOpsPerSec: number;
  currentOpsPerSec: number;
  throughputDeltaPct: number;
  /** Active metric delta % (negative is good for cpu/heap, positive is good for throughput) */
  activeDeltaPct: number;
  /** Signed performance gain score: positive = improvement, negative = regression */
  performanceScorePct: number;
  speedupMultiplier: number;
  bucket: HeatmapIntensityBucket;
  baselineFormatted: string;
  currentFormatted: string;
  isCurrentConfigCell: boolean;
}

export interface ScalingHeatmapRow {
  inputSizeN: number;
  cells: ScalingHeatmapCell[];
}

export interface ScalingHeatmapMatrix {
  metric: HeatmapMetric;
  comparisonLabel: string;
  nScales: number[];
  iterationSteps: number[];
  rows: ScalingHeatmapRow[];
  improvedCount: number;
  regressedCount: number;
  neutralCount: number;
  bestCell: ScalingHeatmapCell;
  worstCell: ScalingHeatmapCell;
}

export const DEFAULT_HEATMAP_N_SCALES = [250, 500, 1000, 2500, 5000] as const;
export const DEFAULT_HEATMAP_ITERATIONS = [500, 1000, 2000, 5000, 10000] as const;

function calcDeltaPct(baseline: number, current: number): number {
  if (baseline <= 0) return 0;
  return Number((((current - baseline) / baseline) * 100).toFixed(1));
}

export function classifyHeatmapBucket(performanceScorePct: number): HeatmapIntensityBucket {
  if (performanceScorePct >= 35) return 'strong-improvement';
  if (performanceScorePct >= 3) return 'improvement';
  if (performanceScorePct <= -25) return 'severe-regression';
  if (performanceScorePct <= -3) return 'regression';
  return 'neutral';
}

/**
 * Computes a deterministic 2D scaling heatmap matrix across payload sizes (N) and
 * benchmark iteration counts comparing a baseline source implementation against a target
 * implementation (either Pinned Baseline vs Current Run, or Preset Unoptimized vs Optimized).
 */
export function computeScalingHeatmap(params: {
  baselineCode: string;
  currentCode: string;
  language: LanguageId;
  presetId: string;
  comparisonLabel: string;
  metric: HeatmapMetric;
  activeInputScaleN?: number;
  activeIterations?: number;
  pythonVersion?: PythonRuntimeVersion;
  threadCount?: number;
  nScales?: readonly number[];
  iterationSteps?: readonly number[];
}): ScalingHeatmapMatrix {
  const {
    baselineCode,
    currentCode,
    language,
    presetId,
    comparisonLabel,
    metric,
    activeInputScaleN,
    activeIterations,
    pythonVersion,
    threadCount,
    nScales = DEFAULT_HEATMAP_N_SCALES,
    iterationSteps = DEFAULT_HEATMAP_ITERATIONS,
  } = params;

  const refIterations = 1000;
  const baselineByN = new Map<number, ProfileReport>();
  const currentByN = new Map<number, ProfileReport>();

  for (const n of nScales) {
    baselineByN.set(
      n,
      runCodeProfiler({
        code: baselineCode,
        language,
        iterations: refIterations,
        inputScaleN: n,
        presetId,
        pythonVersion,
        threadCount,
      })
    );
    currentByN.set(
      n,
      runCodeProfiler({
        code: currentCode,
        language,
        iterations: refIterations,
        inputScaleN: n,
        presetId,
        pythonVersion,
        threadCount,
      })
    );
  }

  // Find closest active N and iteration bucket for highlighting the current run coordinate
  const closestN = activeInputScaleN
    ? nScales.reduce((prev, curr) =>
        Math.abs(curr - activeInputScaleN) < Math.abs(prev - activeInputScaleN) ? curr : prev
      )
    : -1;
  const closestIter = activeIterations
    ? iterationSteps.reduce((prev, curr) =>
        Math.abs(curr - activeIterations) < Math.abs(prev - activeIterations) ? curr : prev
      )
    : -1;

  const rows: ScalingHeatmapRow[] = [];
  let improvedCount = 0;
  let regressedCount = 0;
  let neutralCount = 0;
  let bestCell: ScalingHeatmapCell | null = null;
  let worstCell: ScalingHeatmapCell | null = null;

  for (const n of nScales) {
    const baseReport = baselineByN.get(n)!;
    const currReport = currentByN.get(n)!;
    const cells: ScalingHeatmapCell[] = [];

    for (const iters of iterationSteps) {
      const iterRatio = iters / refIterations;
      // Sustained high-iteration runs accumulate slight GC / cache-pressure amplification
      // proportional to allocation density & GC cycles
      const baseGcDrag =
        1 + Math.min(0.24, (baseReport.gcCycles * 0.015) * Math.log2(Math.max(1, iterRatio + 1)));
      const currGcDrag =
        1 + Math.min(0.24, (currReport.gcCycles * 0.015) * Math.log2(Math.max(1, iterRatio + 1)));

      const baselineCpuUs = Math.max(1, Math.round(baseReport.totalDurationUs * iterRatio * baseGcDrag));
      const currentCpuUs = Math.max(1, Math.round(currReport.totalDurationUs * iterRatio * currGcDrag));

      // Peak retained heap grows sub-linearly with iteration pressure (arena/GC high-water mark)
      const heapScaleFactor = 1 + Math.log10(Math.max(1, iterRatio)) * 0.16;
      const baselineHeapBytes = Math.max(256, Math.round(baseReport.peakHeapBytes * heapScaleFactor));
      const currentHeapBytes = Math.max(256, Math.round(currReport.peakHeapBytes * heapScaleFactor));

      const baselineOpsPerSec = Math.max(1, Math.round((iters / baselineCpuUs) * 1_000_000));
      const currentOpsPerSec = Math.max(1, Math.round((iters / currentCpuUs) * 1_000_000));

      const cpuDeltaPct = calcDeltaPct(baselineCpuUs, currentCpuUs);
      const heapDeltaPct = calcDeltaPct(baselineHeapBytes, currentHeapBytes);
      const throughputDeltaPct = calcDeltaPct(baselineOpsPerSec, currentOpsPerSec);

      let activeDeltaPct: number;
      let performanceScorePct: number;
      let baselineFormatted: string;
      let currentFormatted: string;

      if (metric === 'cpuTime') {
        activeDeltaPct = cpuDeltaPct;
        performanceScorePct = -cpuDeltaPct;
        baselineFormatted = formatDurationUs(baselineCpuUs);
        currentFormatted = formatDurationUs(currentCpuUs);
      } else if (metric === 'peakHeap') {
        activeDeltaPct = heapDeltaPct;
        performanceScorePct = -heapDeltaPct;
        baselineFormatted = formatBytes(baselineHeapBytes);
        currentFormatted = formatBytes(currentHeapBytes);
      } else {
        activeDeltaPct = throughputDeltaPct;
        performanceScorePct = throughputDeltaPct;
        baselineFormatted = `${baselineOpsPerSec.toLocaleString()} ops/s`;
        currentFormatted = `${currentOpsPerSec.toLocaleString()} ops/s`;
      }

      const bucket = classifyHeatmapBucket(performanceScorePct);
      if (bucket === 'strong-improvement' || bucket === 'improvement') {
        improvedCount += 1;
      } else if (bucket === 'regression' || bucket === 'severe-regression') {
        regressedCount += 1;
      } else {
        neutralCount += 1;
      }

      const speedupMultiplier =
        currentCpuUs > 0 ? Number((baselineCpuUs / currentCpuUs).toFixed(2)) : 1;

      const cell: ScalingHeatmapCell = {
        id: `n-${n}-iter-${iters}`,
        inputSizeN: n,
        iterations: iters,
        baselineCpuUs,
        currentCpuUs,
        cpuDeltaPct,
        baselineHeapBytes,
        currentHeapBytes,
        heapDeltaPct,
        baselineOpsPerSec,
        currentOpsPerSec,
        throughputDeltaPct,
        activeDeltaPct,
        performanceScorePct,
        speedupMultiplier,
        bucket,
        baselineFormatted,
        currentFormatted,
        isCurrentConfigCell: n === closestN && iters === closestIter,
      };

      if (!bestCell || cell.performanceScorePct > bestCell.performanceScorePct) {
        bestCell = cell;
      }
      if (!worstCell || cell.performanceScorePct < worstCell.performanceScorePct) {
        worstCell = cell;
      }

      cells.push(cell);
    }

    rows.push({ inputSizeN: n, cells });
  }

  return {
    metric,
    comparisonLabel,
    nScales: [...nScales],
    iterationSteps: [...iterationSteps],
    rows,
    improvedCount,
    regressedCount,
    neutralCount,
    bestCell: bestCell!,
    worstCell: worstCell!,
  };
}

/**
 * Convenience helper to derive baseline & current code inputs for the heatmap from the
 * active preset and optional pinned baseline report.
 */
export function resolveHeatmapSourcePair(params: {
  mode: 'baseline-vs-current' | 'preset-unopt-vs-opt';
  baselineReport: ProfileReport | null;
  currentReport: ProfileReport;
  activePreset: CodePreset;
}): {
  baselineCode: string;
  currentCode: string;
  comparisonLabel: string;
} {
  const { mode, baselineReport, currentReport, activePreset } = params;
  if (mode === 'baseline-vs-current' && baselineReport) {
    return {
      baselineCode: baselineReport.sourceLines.join('\n'),
      currentCode: currentReport.sourceLines.join('\n'),
      comparisonLabel: 'Pinned Baseline vs. Current Profile',
    };
  }
  return {
    baselineCode: activePreset.code,
    currentCode: activePreset.optimizedCode,
    comparisonLabel: 'Unoptimized Preset vs. Optimized Implementation',
  };
}
