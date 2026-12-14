import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Flame, Grid3X3, TrendingDown, TrendingUp } from 'lucide-react';
import { formatBytes, formatDurationUs } from '../engine/profilerEngine';
import {
  HeatmapIntensityBucket,
  HeatmapMetric,
  ScalingHeatmapCell,
  computeScalingHeatmap,
  resolveHeatmapSourcePair,
} from '../engine/scalingHeatmap';
import { CodePreset, ProfileReport } from '../engine/types';

interface ScalingHeatmapProps {
  currentReport: ProfileReport;
  baselineReport: ProfileReport | null;
  activePreset: CodePreset;
  onSelectScaleAndIterations?: (inputScaleN: number, iterations: number) => void;
}

type ComparisonMode = 'baseline-vs-current' | 'preset-unopt-vs-opt';

function getCellToneClasses(bucket: HeatmapIntensityBucket, isSelected: boolean): string {
  const ring = isSelected
    ? 'ring-2 ring-blue-500 dark:ring-blue-400 ring-offset-1 ring-offset-white dark:ring-offset-slate-950'
    : '';
  switch (bucket) {
    case 'strong-improvement':
      return `bg-emerald-600/90 hover:bg-emerald-500 text-white border-emerald-500/70 ${ring}`;
    case 'improvement':
      return `bg-emerald-500/20 hover:bg-emerald-500/30 dark:bg-emerald-500/25 dark:hover:bg-emerald-500/35 text-emerald-900 dark:text-emerald-100 border-emerald-500/40 ${ring}`;
    case 'severe-regression':
      return `bg-rose-600/90 hover:bg-rose-500 text-white border-rose-500/70 ${ring}`;
    case 'regression':
      return `bg-amber-500/25 hover:bg-amber-500/35 dark:bg-rose-500/25 dark:hover:bg-rose-500/35 text-rose-950 dark:text-rose-100 border-rose-500/45 ${ring}`;
    default:
      return `bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 text-slate-700 dark:text-slate-200 border-slate-300/80 dark:border-slate-700 ${ring}`;
  }
}

function getBucketLabel(bucket: HeatmapIntensityBucket): string {
  switch (bucket) {
    case 'strong-improvement':
      return 'Strong Improvement';
    case 'improvement':
      return 'Improvement';
    case 'severe-regression':
      return 'Severe Regression';
    case 'regression':
      return 'Regression';
    default:
      return 'Neutral (±3%)';
  }
}

export const ScalingHeatmap: React.FC<ScalingHeatmapProps> = ({
  currentReport,
  baselineReport,
  activePreset,
  onSelectScaleAndIterations,
}) => {
  const [metric, setMetric] = useState<HeatmapMetric>('cpuTime');
  const [comparisonMode, setComparisonMode] = useState<ComparisonMode>(
    baselineReport ? 'baseline-vs-current' : 'preset-unopt-vs-opt'
  );
  const [selectedCellId, setSelectedCellId] = useState<string | null>(null);

  const effectiveMode: ComparisonMode =
    comparisonMode === 'baseline-vs-current' && !baselineReport
      ? 'preset-unopt-vs-opt'
      : comparisonMode;

  const matrix = useMemo(() => {
    const pair = resolveHeatmapSourcePair({
      mode: effectiveMode,
      baselineReport,
      currentReport,
      activePreset,
    });
    return computeScalingHeatmap({
      baselineCode: pair.baselineCode,
      currentCode: pair.currentCode,
      language: currentReport.language,
      presetId: activePreset.id,
      comparisonLabel: pair.comparisonLabel,
      metric,
      activeInputScaleN: currentReport.inputScaleN,
      activeIterations: currentReport.iterations,
      pythonVersion: currentReport.pythonVersion,
      threadCount: currentReport.threadCount,
    });
  }, [
    effectiveMode,
    baselineReport,
    currentReport,
    activePreset,
    metric,
  ]);

  const allCells = useMemo(() => matrix.rows.flatMap((r) => r.cells), [matrix]);
  const activeCell: ScalingHeatmapCell =
    allCells.find((c) => c.id === selectedCellId) ??
    allCells.find((c) => c.isCurrentConfigCell) ??
    matrix.bestCell;

  const formatSignedDelta = (val: number) => `${val > 0 ? '+' : ''}${val}%`;

  return (
    <section
      aria-label="N-scale by iterations performance scaling heatmap"
      data-testid="scaling-heatmap"
      className="ct-surface p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-4"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Grid3X3 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>N-Scale × Iterations Performance Heatmap</span>
          </div>
          <div className="text-[11px] font-medium text-blue-600 dark:text-blue-400 mt-0.5">
            {matrix.comparisonLabel}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Visualizes performance improvements (emerald) and regressions (amber/rose) across 25
            combinations of payload size N and benchmark iterations. Click any cell to inspect
            absolute metrics or jump to that workload scale.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {baselineReport && (
            <div
              role="group"
              aria-label="Heatmap comparison source"
              className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <button
                type="button"
                onClick={() => setComparisonMode('baseline-vs-current')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  effectiveMode === 'baseline-vs-current'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Pinned vs Current
              </button>
              <button
                type="button"
                onClick={() => setComparisonMode('preset-unopt-vs-opt')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  effectiveMode === 'preset-unopt-vs-opt'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Preset Unopt vs Opt
              </button>
            </div>
          )}

          <div
            role="group"
            aria-label="Heatmap metric dimension"
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            {(
              [
                { id: 'cpuTime', label: 'CPU Time' },
                { id: 'peakHeap', label: 'Peak Heap' },
                { id: 'throughput', label: 'Throughput' },
              ] as { id: HeatmapMetric; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMetric(opt.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  metric === opt.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 4-Column Summary Strip */}
      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono text-xs tabular-nums">
        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
          <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
            Improved Cells
          </dt>
          <dd className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 flex items-center gap-1.5">
            <TrendingDown className="w-3.5 h-3.5 shrink-0" />
            <span>
              {matrix.improvedCount} / {allCells.length}
            </span>
          </dd>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
          <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
            Regressed Cells
          </dt>
          <dd
            className={`text-sm font-bold mt-0.5 flex items-center gap-1.5 ${
              matrix.regressedCount > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 shrink-0" />
            <span>
              {matrix.regressedCount} / {allCells.length}
            </span>
          </dd>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
          <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
            Peak Gain Coordinate
          </dt>
          <dd className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 truncate">
            {formatSignedDelta(matrix.bestCell.activeDeltaPct)} · N=
            {matrix.bestCell.inputSizeN.toLocaleString()}
          </dd>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
          <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
            Worst Delta Coordinate
          </dt>
          <dd
            className={`text-sm font-bold mt-0.5 truncate ${
              matrix.worstCell.performanceScorePct < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {formatSignedDelta(matrix.worstCell.activeDeltaPct)} · N=
            {matrix.worstCell.inputSizeN.toLocaleString()}
          </dd>
        </div>
      </dl>

      {/* Interactive 5x5 Heatmap Matrix */}
      <div className="overflow-x-auto">
        <div className="min-w-[560px]">
          {/* Column Headers (Iterations) */}
          <div className="grid grid-cols-[110px_repeat(5,minmax(0,1fr))] gap-1.5 mb-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            <div className="px-2 py-1 font-sans font-semibold text-slate-700 dark:text-slate-300">
              Scale N \ Iters
            </div>
            {matrix.iterationSteps.map((iters) => (
              <div key={iters} className="text-center py-1 font-semibold">
                {iters >= 1000 ? `${iters / 1000}k` : iters} iters
              </div>
            ))}
          </div>

          {/* Matrix Rows */}
          <div className="space-y-1.5">
            {matrix.rows.map((row) => (
              <div
                key={row.inputSizeN}
                className="grid grid-cols-[110px_repeat(5,minmax(0,1fr))] gap-1.5 items-stretch"
              >
                <div className="px-2 py-2.5 rounded-md bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center tabular-nums">
                  N = {row.inputSizeN.toLocaleString()}
                </div>

                {row.cells.map((cell) => {
                  const isSelected = activeCell.id === cell.id;
                  return (
                    <button
                      key={cell.id}
                      type="button"
                      data-testid={`heatmap-cell-${cell.id}`}
                      onClick={() => setSelectedCellId(cell.id)}
                      onMouseEnter={() => setSelectedCellId(cell.id)}
                      aria-label={`N=${cell.inputSizeN}, ${cell.iterations} iterations: ${formatSignedDelta(
                        cell.activeDeltaPct
                      )} (${getBucketLabel(cell.bucket)})`}
                      className={`relative px-2 py-2 rounded-md border font-mono tabular-nums text-center transition-colors cursor-pointer ${getCellToneClasses(
                        cell.bucket,
                        isSelected
                      )}`}
                    >
                      <div className="text-xs font-bold leading-tight">
                        {formatSignedDelta(cell.activeDeltaPct)}
                      </div>
                      <div className="text-[10px] opacity-85 mt-0.5 leading-tight truncate">
                        {cell.speedupMultiplier >= 1
                          ? `${cell.speedupMultiplier}× faster`
                          : `${cell.speedupMultiplier}×`}
                      </div>
                      {cell.isCurrentConfigCell && (
                        <span
                          title="Closest to current workload scale"
                          className="absolute top-1 right-1 text-[9px] font-sans font-bold opacity-90"
                        >
                          ●
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Diverging Color Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-[11px] text-slate-600 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-medium text-slate-700 dark:text-slate-300">Scale:</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block" />
            <span>Strong Gain (≥35%)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-emerald-500/30 border border-emerald-500/50 inline-block" />
            <span>Improved</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-slate-200 dark:bg-slate-700 inline-block" />
            <span>Neutral</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-amber-500/35 dark:bg-rose-500/35 border border-rose-500/50 inline-block" />
            <span>Regressed</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-rose-600 inline-block" />
            <span>Severe Regression (≥25%)</span>
          </span>
        </div>
        <span className="font-mono text-[10px]">● Active benchmark coordinate</span>
      </div>

      {/* Selected Cell Deep Inspector */}
      <div
        data-testid="heatmap-cell-inspector"
        className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs"
      >
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
            <Flame className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              N = {activeCell.inputSizeN.toLocaleString()} ·{' '}
              {activeCell.iterations.toLocaleString()} iterations
            </span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span
              className={`font-sans font-semibold ${
                activeCell.performanceScorePct >= 3
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : activeCell.performanceScorePct <= -3
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {getBucketLabel(activeCell.bucket)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
            <span>
              CPU: {formatDurationUs(activeCell.baselineCpuUs)} →{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {formatDurationUs(activeCell.currentCpuUs)}
              </strong>{' '}
              ({formatSignedDelta(activeCell.cpuDeltaPct)})
            </span>
            <span>
              Heap: {formatBytes(activeCell.baselineHeapBytes)} →{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {formatBytes(activeCell.currentHeapBytes)}
              </strong>{' '}
              ({formatSignedDelta(activeCell.heapDeltaPct)})
            </span>
            <span>
              Throughput: {activeCell.baselineOpsPerSec.toLocaleString()} →{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {activeCell.currentOpsPerSec.toLocaleString()} ops/s
              </strong>{' '}
              ({formatSignedDelta(activeCell.throughputDeltaPct)})
            </span>
          </div>
        </div>

        {onSelectScaleAndIterations && (
          <button
            type="button"
            onClick={() =>
              onSelectScaleAndIterations(activeCell.inputSizeN, activeCell.iterations)
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-200 bg-blue-50 dark:bg-blue-950/70 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-500/40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Load This Scale</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </section>
  );
};
