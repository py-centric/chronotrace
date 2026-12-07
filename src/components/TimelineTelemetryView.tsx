import React, { useState } from 'react';
import { getLanguageMetadata } from '../engine/presets';
import { formatBytes, formatDurationUs } from '../engine/profilerEngine';
import { ProfileReport, PythonRuntimeVersion } from '../engine/types';
import { GcTraceInspector } from './GcTraceInspector';
import { PythonGilMonitor } from './PythonGilMonitor';

interface TimelineTelemetryViewProps {
  report: ProfileReport;
  onChangePythonVersion?: (version: PythonRuntimeVersion) => void;
}

export const TimelineTelemetryView: React.FC<TimelineTelemetryViewProps> = ({
  report,
  onChangePythonVersion,
}) => {
  const [selectedSampleIdx, setSelectedSampleIdx] = useState<number>(
    Math.floor(report.timeline.length / 2)
  );
  const langMeta = getLanguageMetadata(report.language, report.pythonVersion);
  const samples = report.timeline;
  const maxHeapKb = Math.max(1, ...samples.map((s) => s.heapUsedKb));
  const activeSample = samples[selectedSampleIdx] ?? samples[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Synchronized CPU & Heap Memory Sampling Timeline
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            24 high-frequency execution snapshots across {formatDurationUs(report.totalDurationUs)}{' '}
            runtime window. Click any sample interval to inspect active stack & allocator state.
          </p>
        </div>
        <div className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
          {langMeta.hasGarbageCollector
            ? `GC Cycles: ${report.gcCycles} · Total GC Pause: ${formatDurationUs(report.gcPauseTotalUs)}`
            : 'Zero-GC Runtime · Deterministic RAII Scope Drops'}
        </div>
      </div>

      {/* Dual Chart Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* CPU Core Utilization Bar Timeline */}
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              CPU Thread Utilization (%) & Active Function
            </span>
            <span className="text-xs font-mono text-blue-600 dark:text-blue-400 tabular-nums">
              t = {activeSample.timestampMs} ms · {activeSample.cpuUtilizationPct}%
            </span>
          </div>

          <div className="h-44 flex items-end gap-1.5 pt-4 pb-1 border-b border-slate-200 dark:border-slate-800">
            {samples.map((sample, idx) => {
              const isSelected = idx === selectedSampleIdx;
              return (
                <button
                  key={`cpu-sample-${idx}`}
                  type="button"
                  aria-label={`Sample ${idx + 1} at ${sample.timestampMs}ms, CPU ${sample.cpuUtilizationPct}%`}
                  onClick={() => setSelectedSampleIdx(idx)}
                  className="flex-1 h-full flex flex-col justify-end group cursor-pointer"
                >
                  <div
                    style={{ height: `${Math.max(10, sample.cpuUtilizationPct)}%` }}
                    className={`w-full rounded-t transition-colors ${
                      isSelected
                        ? 'bg-blue-500 dark:bg-blue-400'
                        : sample.cpuUtilizationPct > 85
                        ? 'bg-amber-500/80 group-hover:bg-amber-400'
                        : 'bg-blue-600/75 group-hover:bg-blue-500'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span>0.00 ms</span>
            <span>Active frame: {activeSample.activeFunction}()</span>
            <span>{samples[samples.length - 1]?.timestampMs} ms</span>
          </div>
        </div>

        {/* Heap Memory Sawtooth / Allocation Curve */}
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Live Heap Residency (KB) &{' '}
              {langMeta.hasGarbageCollector ? 'GC Sweep Events' : 'RAII Arena Drops'}
            </span>
            <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
              {activeSample.heapUsedKb} KB · {activeSample.allocRateKbPerMs} KB/ms
            </span>
          </div>

          <div className="h-44 flex items-end gap-1.5 pt-4 pb-1 border-b border-slate-200 dark:border-slate-800">
            {samples.map((sample, idx) => {
              const isSelected = idx === selectedSampleIdx;
              const heightPct = Math.max(10, (sample.heapUsedKb / maxHeapKb) * 100);
              const isGcEvent = sample.gcPauseUs > 0;
              return (
                <button
                  key={`heap-sample-${idx}`}
                  type="button"
                  aria-label={`Heap sample ${idx + 1} at ${sample.timestampMs}ms, ${sample.heapUsedKb} KB`}
                  onClick={() => setSelectedSampleIdx(idx)}
                  className="flex-1 h-full flex flex-col justify-end group cursor-pointer"
                >
                  <div
                    style={{ height: `${heightPct}%` }}
                    className={`w-full rounded-t transition-colors ${
                      isSelected
                        ? 'bg-emerald-500 dark:bg-emerald-400'
                        : isGcEvent
                        ? 'bg-rose-500 group-hover:bg-rose-400'
                        : 'bg-emerald-600/75 group-hover:bg-emerald-500'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span>Peak Heap: {formatBytes(report.peakHeapBytes)}</span>
            <span>
              {activeSample.gcPauseUs > 0
                ? `GC Pause Sweep: ${activeSample.gcPauseUs} μs`
                : `Stack Depth: ${activeSample.stackDepth} frames`}
            </span>
            <span>Total Alloc: {formatBytes(report.totalAllocatedBytes)}</span>
          </div>
        </div>
      </div>

      {/* Selected Interval Snapshot Details */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 grid grid-cols-2 md:grid-cols-5 gap-4 font-mono text-xs tabular-nums">
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
            Sample Timestamp
          </div>
          <div className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
            {activeSample.timestampMs} ms (Interval #{selectedSampleIdx + 1}/24)
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
            Executing Function
          </div>
          <div className="text-blue-600 dark:text-blue-400 font-semibold mt-0.5">
            {activeSample.activeFunction}()
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
            CPU Core Load
          </div>
          <div className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
            {activeSample.cpuUtilizationPct}% · Depth {activeSample.stackDepth}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
            Resident Heap
          </div>
          <div className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
            {activeSample.heapUsedKb} KB ({activeSample.allocRateKbPerMs} KB/ms)
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
            Collector Activity
          </div>
          <div className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
            {activeSample.gcPauseUs > 0
              ? `Stop-the-World ${activeSample.gcPauseUs} μs`
              : langMeta.hasGarbageCollector
              ? 'Mutator Active (0 μs pause)'
              : 'RAII Stack Drop (0 μs)'}
          </div>
        </div>
      </div>

      {/* Python Threading & GIL Bottleneck Monitor */}
      {report.gilTelemetry && (
        <PythonGilMonitor
          report={report}
          onChangePythonVersion={onChangePythonVersion}
        />
      )}

      {/* Garbage Collection Trace Inspector */}
      <GcTraceInspector
        report={report}
        onSelectSampleIndex={(idx) => setSelectedSampleIdx(idx)}
      />
    </div>
  );
};
