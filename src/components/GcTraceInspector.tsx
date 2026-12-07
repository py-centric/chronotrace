import React, { useState } from 'react';
import { Activity, Clock, Cpu, Recycle, ShieldCheck } from 'lucide-react';
import { LANGUAGES } from '../engine/presets';
import { formatBytes, formatDurationUs } from '../engine/profilerEngine';
import { ProfileReport } from '../engine/types';

interface GcTraceInspectorProps {
  report: ProfileReport;
  onSelectSampleIndex?: (sampleIdx: number) => void;
  onSelectFunctionName?: (fnName: string) => void;
}

export const GcTraceInspector: React.FC<GcTraceInspectorProps> = ({
  report,
  onSelectSampleIndex,
  onSelectFunctionName,
}) => {
  const { gcSummary, gcTraceEvents } = report;
  const [selectedEventId, setSelectedEventId] = useState<string | null>(
    gcTraceEvents[0]?.id ?? null
  );

  const activeEvent =
    gcTraceEvents.find((e) => e.id === selectedEventId) ?? gcTraceEvents[0] ?? null;

  if (!gcSummary.isGarbageCollected) {
    return (
      <section
        aria-label="Garbage Collection Trace Inspector"
        className="ct-surface p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Deterministic RAII & Ownership Deallocation Trace (Zero-GC Runtime)
            </h3>
          </div>
          <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
            0 GC Cycles · 0 μs Stop-The-World Pauses
          </span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {gcSummary.collectorArchitecture}. In Rust, heap allocations (`Vec`, `Box`, `String`)
          are deterministically freed via `Drop::drop` immediately when their owning binding
          exits lexical scope - eliminating background collector threads, nursery scavenging, and
          stop-the-world latency spikes.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="Garbage Collection Trace Inspector"
      className="ct-surface p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3.5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-rose-600 dark:text-rose-400">
            <Recycle className="w-3.5 h-3.5 shrink-0" />
            <span>Garbage Collection Tracing & Generational Heap Telemetry</span>
          </div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            {gcSummary.collectorArchitecture}
          </h3>
        </div>

        <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
          <span>
            Cycles:{' '}
            <strong className="text-slate-900 dark:text-slate-100">
              {report.gcCycles}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Total STW Pause:{' '}
            <strong className="text-rose-600 dark:text-rose-400">
              {formatDurationUs(report.gcPauseTotalUs)}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Alloc Rate:{' '}
            <strong className="text-blue-600 dark:text-blue-400">
              {gcSummary.allocationRateMbPerSec} MB/s
            </strong>
          </span>
        </div>
      </div>

      {/* 4-Column Generational GC Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 font-mono text-xs tabular-nums">
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
            Nursery / Young Gen Alloc
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">
            {formatBytes(gcSummary.nurseryAllocatedBytes)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            82% short-lived ephemerals
          </div>
        </div>

        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
            Old-Gen Tenured / Promoted
          </div>
          <div className="text-sm font-bold text-amber-600 dark:text-amber-400 mt-1">
            {formatBytes(gcSummary.oldGenPromotedBytes)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Survived minor scavenges
          </div>
        </div>

        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
            Total Reclaimed Heap
          </div>
          <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            {formatBytes(gcSummary.totalReclaimedBytes)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Freed across {report.gcCycles} GC sweeps
          </div>
        </div>

        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
            GC Pause CPU Share
          </div>
          <div className="text-sm font-bold text-rose-600 dark:text-rose-400 mt-1">
            {gcSummary.gcCpuOverheadPct}% of run
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Max pause: {formatDurationUs(gcSummary.maxPauseUs)}
          </div>
        </div>
      </div>

      {/* Traced GC Sweep Events Table */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto bg-white dark:bg-slate-950">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/70 whitespace-nowrap">
              <th className="py-2 px-3.5">GC Cycle & Timestamp</th>
              <th className="py-2 px-3">Collection Phase</th>
              <th className="py-2 px-3">Triggering Function</th>
              <th className="py-2 px-3 text-right">Heap Before → After</th>
              <th className="py-2 px-3 text-right">Reclaimed (Survival %)</th>
              <th className="py-2 px-3.5 text-right">STW Pause</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70 font-mono tabular-nums">
            {gcTraceEvents.map((ev) => {
              const isSelected = activeEvent?.id === ev.id;
              const langShort = LANGUAGES[ev.language]?.shortName ?? ev.language;
              return (
                <tr
                  key={ev.id}
                  onClick={() => {
                    setSelectedEventId(ev.id);
                    onSelectSampleIndex?.(ev.sampleIndex);
                    onSelectFunctionName?.(ev.triggerFunction);
                  }}
                  className={`transition-colors cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-rose-50/80 dark:bg-rose-950/35'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
                  }`}
                >
                  <td className="py-2.5 px-3.5">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Cycle #{ev.cycleNumber}
                    </span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="text-slate-600 dark:text-slate-400">
                      t = {ev.timestampMs} ms
                    </span>
                  </td>

                  <td className="py-2.5 px-3 font-sans font-medium text-slate-800 dark:text-slate-200">
                    {ev.phase}
                  </td>

                  <td className="py-2.5 px-3">
                    <span className="font-semibold text-blue-600 dark:text-blue-400">
                      {ev.triggerFunction}()
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-1.5">
                      [{langShort}]
                    </span>
                  </td>

                  <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                    {ev.heapBeforeKb} KB → {ev.heapAfterKb} KB
                  </td>

                  <td className="py-2.5 px-3 text-right">
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                      -{ev.reclaimedKb} KB
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-1.5">
                      ({ev.survivalRatePct}% survived)
                    </span>
                  </td>

                  <td className="py-2.5 px-3.5 text-right font-semibold text-rose-600 dark:text-rose-400">
                    {formatDurationUs(ev.pauseDurationUs)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Selected GC Cycle Root-Cause Inspector */}
      {activeEvent && (
        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            <Activity className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Cycle #{activeEvent.cycleNumber} Trigger Diagnosis ({activeEvent.phase})
              </div>
              <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                {activeEvent.allocationTriggerReason}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 font-mono text-[11px] text-slate-600 dark:text-slate-400 shrink-0">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-rose-500" />
              <span>STW: {formatDurationUs(activeEvent.pauseDurationUs)}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Cpu className="w-3.5 h-3.5 text-blue-500" />
              <span>Sample Interval #{activeEvent.sampleIndex + 1}/24</span>
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
