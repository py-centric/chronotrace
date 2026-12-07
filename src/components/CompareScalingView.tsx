import React, { useState } from 'react';
import { Check, Copy, FileDown, FileText, Sparkles } from 'lucide-react';
import {
  compareProfiles,
  formatBytes,
  formatDurationUs,
} from '../engine/profilerEngine';
import { LANGUAGES } from '../engine/presets';
import { CodePreset, ProfileReport } from '../engine/types';
import { CodeDiffViewer } from './CodeDiffViewer';
import { ScalingHeatmap } from './ScalingHeatmap';

interface CompareScalingViewProps {
  currentReport: ProfileReport;
  baselineReport: ProfileReport | null;
  activePreset: CodePreset;
  onRunAutoABComparison: () => void;
  onDownloadPdf: () => void;
  onDownloadJson: () => void;
  onDownloadCsv: () => void;
  onSelectScaleAndIterations?: (inputScaleN: number, iterations: number) => void;
}

export const CompareScalingView: React.FC<CompareScalingViewProps> = ({
  currentReport,
  baselineReport,
  activePreset,
  onRunAutoABComparison,
  onDownloadPdf,
  onDownloadJson,
  onDownloadCsv,
  onSelectScaleAndIterations,
}) => {
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  const comparison = baselineReport
    ? compareProfiles(baselineReport, currentReport)
    : null;

  const langMeta = LANGUAGES[currentReport.language];
  const maxScalingTime = Math.max(
    1,
    ...currentReport.scalingCurve.map((p) => p.totalTimeUs)
  );

  const formatDelta = (deltaPct: number, inverseGood = true) => {
    if (deltaPct === 0) {
      return <span className="text-slate-500 dark:text-slate-400">0.0%</span>;
    }
    const isGood = inverseGood ? deltaPct < 0 : deltaPct > 0;
    const sign = deltaPct > 0 ? '+' : '';
    return (
      <span
        className={
          isGood
            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
            : 'text-rose-600 dark:text-rose-400 font-semibold'
        }
      >
        {sign}
        {deltaPct}%
      </span>
    );
  };

  const generateMarkdownReport = () => {
    const lines = [
      `# ChronoTrace Performance Benchmark Report`,
      `- Language Runtime: ${langMeta.name} (${langMeta.runtimeName})`,
      `- Workload: ${activePreset.title} (${currentReport.iterations.toLocaleString()} iterations, N=${currentReport.inputScaleN})`,
      `- Total CPU Duration: ${formatDurationUs(currentReport.totalDurationUs)}`,
      `- Peak Heap Memory: ${formatBytes(currentReport.peakHeapBytes)}`,
      `- Throughput: ${currentReport.throughputOpsPerSec.toLocaleString()} ops/sec`,
      `- Complexity: ${currentReport.overallTimeComplexity} time · ${currentReport.overallSpaceComplexity} space`,
      ``,
      `| Function | Language | Calls | Self CPU | Total CPU | p99 Latency | Heap Alloc | Allocs/op | Big-O |`,
      `| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |`,
      ...currentReport.functions.map(
        (f) =>
          `| ${f.name}() | ${LANGUAGES[f.language]?.shortName ?? f.language} | ${f.calls.toLocaleString()} | ${formatDurationUs(
            f.selfTimeUs
          )} (${f.cpuPercent}%) | ${formatDurationUs(f.totalTimeUs)} | ${
            f.latencyP99Us
          } μs | ${formatBytes(f.selfHeapBytes)} | ${f.allocsPerOp} | ${
            f.estimatedBigO
          } |`
      ),
    ];
    return lines.join('\n');
  };

  const handleCopyMarkdown = () => {
    const md = generateMarkdownReport();
    if (navigator.clipboard) {
      navigator.clipboard.writeText(md).catch(() => {});
    }
    setCopiedMarkdown(true);
    setTimeout(() => setCopiedMarkdown(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Section 1: A/B Baseline Comparison */}
      <section className="ct-surface p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              A/B Differential Benchmark Comparison
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {activePreset.optimizationSummary}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRunAutoABComparison}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Run One-Click A/B Optimization Diff</span>
            </button>
          </div>
        </div>

        {!comparison ? (
          <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-950 text-center space-y-3">
            <p className="text-xs text-slate-700 dark:text-slate-300">
              No baseline profile pinned yet. Pin the current run or trigger an automated A/B
              comparison between the unoptimized and optimized implementations.
            </p>
            <button
              type="button"
              onClick={onRunAutoABComparison}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-700 dark:text-blue-200 bg-blue-50 dark:bg-blue-950/80 border border-blue-500/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Compare Unoptimized vs Optimized Now</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Summary Delta Strip */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 font-mono text-xs tabular-nums">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
                  CPU Time Delta
                </div>
                <div className="text-sm mt-1 flex items-baseline gap-2">
                  {formatDelta(comparison.totalTimeDeltaPct, true)}
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    ({formatDurationUs(baselineReport!.totalDurationUs)} →{' '}
                    {formatDurationUs(currentReport.totalDurationUs)})
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
                  Peak Heap Delta
                </div>
                <div className="text-sm mt-1 flex items-baseline gap-2">
                  {formatDelta(comparison.peakHeapDeltaPct, true)}
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    ({formatBytes(baselineReport!.peakHeapBytes)} →{' '}
                    {formatBytes(currentReport.peakHeapBytes)})
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
                  Allocations Count
                </div>
                <div className="text-sm mt-1 flex items-baseline gap-2">
                  {formatDelta(comparison.totalAllocsDeltaPct, true)}
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    ({baselineReport!.totalAllocationsCount.toLocaleString()} →{' '}
                    {currentReport.totalAllocationsCount.toLocaleString()})
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
                  Throughput Gain
                </div>
                <div className="text-sm mt-1 flex items-baseline gap-2">
                  {formatDelta(comparison.throughputDeltaPct, false)}
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    ({currentReport.throughputOpsPerSec.toLocaleString()} ops/s)
                  </span>
                </div>
              </div>
            </div>

            {/* Per-Function Diff Table */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto bg-white dark:bg-slate-950">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/70">
                    <th className="py-2 px-4">Function</th>
                    <th className="py-2 px-3 text-right">Baseline Self CPU</th>
                    <th className="py-2 px-3 text-right">Current Self CPU</th>
                    <th className="py-2 px-3 text-right">CPU Delta</th>
                    <th className="py-2 px-3 text-right">Baseline Heap</th>
                    <th className="py-2 px-3 text-right">Current Heap</th>
                    <th className="py-2 px-4 text-right">Heap Delta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70 font-mono tabular-nums">
                  {comparison.functionDiffs.map((fd) => (
                    <tr key={fd.name} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                      <td className="py-2.5 px-4 font-semibold text-slate-800 dark:text-slate-200">
                        {fd.name}()
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-500 dark:text-slate-400">
                        {fd.baselineSelfTimeUs > 0
                          ? formatDurationUs(fd.baselineSelfTimeUs)
                          : ' - '}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-800 dark:text-slate-200">
                        {fd.currentSelfTimeUs > 0
                          ? formatDurationUs(fd.currentSelfTimeUs)
                          : ' - '}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {formatDelta(fd.timeDeltaPct, true)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-500 dark:text-slate-400">
                        {fd.baselineHeapBytes > 0
                          ? formatBytes(fd.baselineHeapBytes)
                          : ' - '}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-800 dark:text-slate-200">
                        {fd.currentHeapBytes > 0
                          ? formatBytes(fd.currentHeapBytes)
                          : ' - '}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {formatDelta(fd.heapDeltaPct, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: N-Scale × Iterations Performance Heatmap */}
      <ScalingHeatmap
        currentReport={currentReport}
        baselineReport={baselineReport}
        activePreset={activePreset}
        onSelectScaleAndIterations={onSelectScaleAndIterations}
      />

      {/* Section 3: Inline Code Diff Viewer (Original vs Optimized) */}
      <CodeDiffViewer
        originalCode={activePreset.code}
        optimizedCode={activePreset.optimizedCode}
        title="Inline Code Diff Viewer (Original Unoptimized vs Optimized Version)"
        subtitle={`Highlighting exact source transformations for ${activePreset.title}`}
      />

      {/* Section 4: Asymptotic Big-O Scaling Curve & Export */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="ct-surface lg:col-span-2 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Empirical Asymptotic Scaling Curve (N = 250 → 5,000)
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Detected Dominant Complexity: {currentReport.overallTimeComplexity} Time ·{' '}
                {currentReport.overallSpaceComplexity} Space
              </p>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            {currentReport.scalingCurve.map((pt) => {
              const widthPct = Math.max(
                6,
                Math.min(100, (pt.totalTimeUs / maxScalingTime) * 100)
              );
              return (
                <div
                  key={pt.inputSizeN}
                  className="grid grid-cols-12 items-center gap-3 font-mono text-xs tabular-nums"
                >
                  <div className="col-span-2 text-slate-700 dark:text-slate-300">
                    N = {pt.inputSizeN.toLocaleString()}
                  </div>
                  <div className="col-span-6 h-3 bg-slate-100 dark:bg-slate-950 rounded overflow-hidden border border-slate-200 dark:border-slate-800">
                    <div
                      style={{ width: `${widthPct}%` }}
                      className={`h-full ${
                        currentReport.overallTimeComplexity === 'O(n²)'
                          ? 'bg-amber-500'
                          : 'bg-blue-600 dark:bg-blue-500'
                      }`}
                    />
                  </div>
                  <div className="col-span-4 text-right text-slate-700 dark:text-slate-300">
                    {formatDurationUs(pt.totalTimeUs)} · {pt.peakHeapKb} KB
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Export & Report Panel */}
        <section className="ct-surface p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 flex flex-col justify-between space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Download Report & Export Artifact
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              Export the current profile analysis as a printable formatted PDF document, a
              structured JSON payload, a spreadsheet-ready CSV table, or a Markdown summary.
            </p>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={onDownloadPdf}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Download Report as PDF</span>
            </button>

            <button
              type="button"
              onClick={onDownloadJson}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Download Report (JSON)</span>
            </button>

            <button
              type="button"
              onClick={onDownloadCsv}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Download Report (CSV)</span>
            </button>

            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              {copiedMarkdown ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Copied Markdown Table</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Markdown Benchmark Report</span>
                </>
              )}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
