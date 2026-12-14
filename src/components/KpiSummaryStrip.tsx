import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  ChevronDown,
  Info,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { LANGUAGES } from '../engine/presets';
import { formatBytes, formatDurationUs } from '../engine/profilerEngine';
import {
  KPI_TOOLTIP_DEFINITIONS,
  KpiMetricId,
  ResourceThresholdConfig,
  ThresholdNotificationEvent,
  evaluateResourceThresholds,
  reconcileThresholdNotifications,
} from '../engine/resourceThresholds';
import { ProfileReport } from '../engine/types';

interface KpiSummaryStripProps {
  report: ProfileReport;
  iterations: number;
  thresholdConfig: ResourceThresholdConfig;
  onChangeThresholdConfig: (updated: ResourceThresholdConfig) => void;
  isOptimizedApplied: boolean;
  onApplyOptimization: () => void;
}

export const KpiSummaryStrip: React.FC<KpiSummaryStripProps> = ({
  report,
  iterations,
  thresholdConfig,
  onChangeThresholdConfig,
  isOptimizedApplied,
  onApplyOptimization,
}) => {
  const [hoveredTooltipId, setHoveredTooltipId] = useState<KpiMetricId | null>(null);
  const [pinnedTooltipId, setPinnedTooltipId] = useState<KpiMetricId | null>(null);
  const [showThresholdDrawer, setShowThresholdDrawer] = useState<boolean>(false);
  const [showAlertFeed, setShowAlertFeed] = useState<boolean>(false);
  const [notificationHistory, setNotificationHistory] = useState<ThresholdNotificationEvent[]>([]);
  const [activeLiveAlert, setActiveLiveAlert] = useState<ThresholdNotificationEvent | null>(null);

  const stripRef = useRef<HTMLDivElement>(null);
  const prevStateKeyRef = useRef<string | null>(null);
  const prevExceededRef = useRef<boolean>(false);
  const resolvedTimerRef = useRef<number | null>(null);

  const openTooltipId = pinnedTooltipId ?? hoveredTooltipId;
  const langMeta = LANGUAGES[report.language];

  useEffect(() => {
    if (!pinnedTooltipId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPinnedTooltipId(null);
        setHoveredTooltipId(null);
      }
    };
    const handlePointerDown = (event: MouseEvent) => {
      if (stripRef.current && !stripRef.current.contains(event.target as Node)) {
        setPinnedTooltipId(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [pinnedTooltipId]);

  const evaluation = useMemo(
    () => evaluateResourceThresholds(report, thresholdConfig),
    [report, thresholdConfig]
  );

  // Real-time threshold monitor: triggers immediate visual alert notifications on breaches, escalations, and recoveries
  useEffect(() => {
    const result = reconcileThresholdNotifications({
      previousEvents: notificationHistory,
      previousStateKey: prevStateKeyRef.current,
      wasPreviouslyExceeded: prevExceededRef.current,
      report,
      evaluation,
    });

    prevStateKeyRef.current = result.nextStateKey;
    prevExceededRef.current = evaluation.enabled && evaluation.anyExceeded;

    if (result.emittedEvent) {
      setNotificationHistory(result.events);
      setActiveLiveAlert(result.emittedEvent);

      if (resolvedTimerRef.current !== null) {
        window.clearTimeout(resolvedTimerRef.current);
        resolvedTimerRef.current = null;
      }

      // Auto-dismiss transient "resolved" notices after 4.5s; keep active breach alerts visible until resolved or dismissed
      if (result.emittedEvent.kind === 'resolved') {
        resolvedTimerRef.current = window.setTimeout(() => {
          setActiveLiveAlert((current) =>
            current?.id === result.emittedEvent?.id ? null : current
          );
        }, 4500);
      }
    } else if (!evaluation.enabled) {
      setActiveLiveAlert(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, evaluation]);

  useEffect(() => {
    return () => {
      if (resolvedTimerRef.current !== null) {
        window.clearTimeout(resolvedTimerRef.current);
      }
    };
  }, []);

  const unreadAlertCount = useMemo(
    () => notificationHistory.filter((evt) => !evt.acknowledged && evt.kind !== 'resolved').length,
    [notificationHistory]
  );

  const handleToggleAlertFeed = () => {
    setShowAlertFeed((prev) => {
      const next = !prev;
      if (next) {
        setNotificationHistory((items) =>
          items.map((item) => ({ ...item, acknowledged: true }))
        );
      }
      return next;
    });
  };

  const handleDismissLiveAlert = () => {
    if (activeLiveAlert) {
      setNotificationHistory((items) =>
        items.map((item) =>
          item.id === activeLiveAlert.id ? { ...item, acknowledged: true } : item
        )
      );
    }
    setActiveLiveAlert(null);
  };

  const handleToggleTooltip = (id: KpiMetricId) => {
    setPinnedTooltipId((prev) => (prev === id ? null : id));
  };

  const renderTooltipPopover = (id: KpiMetricId, alignRight = false) => {
    if (openTooltipId !== id) return null;
    const def = KPI_TOOLTIP_DEFINITIONS[id];
    return (
      <div
        role="tooltip"
        aria-label={`${def.title} explanation`}
        className={`ct-surface-elevated absolute z-30 top-full mt-2 w-72 sm:w-80 p-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl text-left font-sans text-xs space-y-2 ${
          alignRight ? 'right-0' : 'left-0'
        }`}
      >
        <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between">
          <span>{def.title}</span>
          <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400">
            Metric Guide
          </span>
        </div>

        <div className="p-2 rounded bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-800 dark:text-slate-200">
          {def.formula}
        </div>

        <div>
          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            How It Is Calculated
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed mt-0.5">
            {def.howCalculated}
          </p>
        </div>

        <div>
          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            Why It Matters for Profiling
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed mt-0.5">
            {def.whyItMatters}
          </p>
        </div>
      </div>
    );
  };

  const kpiCards: {
    id: KpiMetricId;
    label: string;
    explainLabel: string;
    value: string;
    subtext: string;
    valueColorClass?: string;
    colSpanClass?: string;
    exceeded?: boolean;
    limitFormatted?: string;
    overagePct?: number;
    utilizationPct?: number;
  }[] = [
    {
      id: 'cpuExecution',
      label: 'Total CPU Time',
      explainLabel: 'Explain Total CPU Execution',
      value: formatDurationUs(report.totalDurationUs),
      subtext: `${report.functions.length} traced functions`,
      exceeded: evaluation.cpuExceeded,
      limitFormatted: formatDurationUs(evaluation.cpuLimitUs),
      overagePct: evaluation.cpuOveragePct,
      utilizationPct: thresholdConfig.enabled ? evaluation.cpuUtilizationPct : undefined,
    },
    {
      id: 'peakHeap',
      label: 'Peak Heap',
      explainLabel: 'Explain Peak Resident Heap',
      value: formatBytes(report.peakHeapBytes),
      subtext: `${formatBytes(report.totalAllocatedBytes)} total alloc`,
      exceeded: evaluation.heapExceeded,
      limitFormatted: formatBytes(evaluation.heapLimitBytes),
      overagePct: evaluation.heapOveragePct,
      utilizationPct: thresholdConfig.enabled ? evaluation.heapUtilizationPct : undefined,
    },
    {
      id: 'heapAllocations',
      label: 'Allocations',
      explainLabel: 'Explain Heap Allocations',
      value: report.totalAllocationsCount.toLocaleString(),
      subtext: langMeta.hasGarbageCollector
        ? `${report.gcCycles} GC (${formatDurationUs(report.gcPauseTotalUs)})`
        : '0 GC pauses (RAII)',
    },
    {
      id: 'throughput',
      label: 'Throughput',
      explainLabel: 'Explain Benchmark Throughput',
      value: `${report.throughputOpsPerSec.toLocaleString()} ops/s`,
      subtext: `Avg ${formatDurationUs(
        report.totalDurationUs / Math.max(1, iterations)
      )}/iter`,
      valueColorClass: 'text-blue-600 dark:text-blue-400',
    },
    {
      id: 'complexity',
      label: 'Complexity',
      explainLabel: 'Explain Asymptotic Complexity',
      value: report.overallTimeComplexity,
      subtext: `Space: ${report.overallSpaceComplexity}`,
      colSpanClass: 'col-span-2 md:col-span-1',
    },
  ];

  return (
    <div ref={stripRef} className="space-y-3">
      {/* Compact Resource Threshold Guardrails & Real-Time Alert Feed Bar */}
      <section
        aria-label="Resource Threshold Configuration"
        className="ct-surface px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Resource Guardrails
            </span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
              CPU ≤ {thresholdConfig.maxCpuTimeMs}ms · Heap ≤ {thresholdConfig.maxPeakHeapKb}KB
            </span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            {thresholdConfig.enabled ? (
              evaluation.anyExceeded ? (
                <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                  {evaluation.severity === 'critical' ? (
                    <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {evaluation.severity === 'critical' ? 'Critical Breach' : 'Warning'}:{' '}
                    {evaluation.alerts.length}{' '}
                    {evaluation.alerts.length === 1 ? 'Limit' : 'Limits'} Exceeded
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Within Budget</span>
                </span>
              )
            ) : (
              <span className="text-slate-500 dark:text-slate-400">Paused</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-expanded={showAlertFeed}
              aria-label={`Alert feed (${notificationHistory.length} events)`}
              onClick={handleToggleAlertFeed}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                unreadAlertCount > 0
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-500/60 text-rose-700 dark:text-rose-300'
                  : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {unreadAlertCount > 0 ? (
                <BellRing className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Bell className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                Alerts{notificationHistory.length > 0 ? ` (${notificationHistory.length})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                onChangeThresholdConfig({
                  ...thresholdConfig,
                  enabled: !thresholdConfig.enabled,
                })
              }
              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                thresholdConfig.enabled
                  ? 'bg-blue-600/10 dark:bg-blue-600/20 border-blue-500/60 text-blue-700 dark:text-blue-200'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              {thresholdConfig.enabled ? 'Active' : 'Enable'}
            </button>

            <button
              type="button"
              aria-expanded={showThresholdDrawer}
              onClick={() => setShowThresholdDrawer((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{showThresholdDrawer ? 'Hide Limits' : 'Configure Limits'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  showThresholdDrawer ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {/* Real-Time Alert History Drawer */}
        {showAlertFeed && (
          <div
            data-testid="threshold-alert-feed"
            className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                Real-Time Threshold Notification Log
              </span>
              {notificationHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setNotificationHistory([])}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear Log</span>
                </button>
              )}
            </div>

            {notificationHistory.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-1">
                No threshold violations triggered yet. Lower a limit or scale up iterations/N to test
                real-time breach alerts.
              </p>
            ) : (
              <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {notificationHistory.map((evt) => (
                  <li
                    key={evt.id}
                    className="px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                        {evt.timestamp}
                      </span>
                      <span
                        className={`font-semibold shrink-0 ${
                          evt.kind === 'resolved'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : evt.severity === 'critical'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {evt.title}
                      </span>
                      <span className="text-slate-600 dark:text-slate-400 truncate">
                        {evt.detail}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                      CPU {evt.cpuObservedFormatted} · Heap {evt.heapObservedFormatted}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Threshold Limits Configuration Drawer */}
        {showThresholdDrawer && (
          <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800/80 grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* CPU Limit Input & Quick Presets */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="cpu-threshold-input"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                CPU Execution Limit (ms):
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="cpu-threshold-input"
                  type="number"
                  min={1}
                  step={50}
                  aria-label="CPU Execution Limit (ms)"
                  value={thresholdConfig.maxCpuTimeMs}
                  onChange={(e) => {
                    const val = Math.max(1, Number(e.target.value) || 1);
                    onChangeThresholdConfig({
                      ...thresholdConfig,
                      enabled: true,
                      maxCpuTimeMs: val,
                    });
                  }}
                  className="w-24 px-2.5 py-1 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
                {[100, 200, 500, 1000].map((presetMs) => (
                  <button
                    key={presetMs}
                    type="button"
                    onClick={() =>
                      onChangeThresholdConfig({
                        ...thresholdConfig,
                        enabled: true,
                        maxCpuTimeMs: presetMs,
                      })
                    }
                    className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors cursor-pointer ${
                      thresholdConfig.maxCpuTimeMs === presetMs
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {presetMs}ms
                  </button>
                ))}
              </div>
            </div>

            {/* Peak Heap Memory Limit Input & Quick Presets */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="heap-threshold-input"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Peak Heap Limit (KB):
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="heap-threshold-input"
                  type="number"
                  min={1}
                  step={128}
                  aria-label="Peak Heap Limit (KB)"
                  value={thresholdConfig.maxPeakHeapKb}
                  onChange={(e) => {
                    const val = Math.max(1, Number(e.target.value) || 1);
                    onChangeThresholdConfig({
                      ...thresholdConfig,
                      enabled: true,
                      maxPeakHeapKb: val,
                    });
                  }}
                  className="w-24 px-2.5 py-1 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
                {[256, 512, 1024, 2048].map((presetKb) => (
                  <button
                    key={presetKb}
                    type="button"
                    onClick={() =>
                      onChangeThresholdConfig({
                        ...thresholdConfig,
                        enabled: true,
                        maxPeakHeapKb: presetKb,
                      })
                    }
                    className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors cursor-pointer ${
                      thresholdConfig.maxPeakHeapKb === presetKb
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {presetKb}KB
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Real-Time Visual Alert Notification Banner (Breach / Escalated / Resolved) */}
      {(activeLiveAlert || evaluation.anyExceeded) && (
        <div
          key={activeLiveAlert?.id ?? 'active-breach'}
          role="alert"
          aria-live="assertive"
          data-testid="realtime-threshold-alert"
          aria-label="Real-time resource threshold notification"
          className={`ct-alert-animate px-3.5 py-2.5 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
            activeLiveAlert?.kind === 'resolved' && !evaluation.anyExceeded
              ? 'border-emerald-500/60 bg-emerald-50/90 dark:bg-emerald-950/35'
              : evaluation.severity === 'critical'
              ? 'border-rose-500/70 bg-rose-50/90 dark:bg-rose-950/45'
              : 'border-amber-500/70 bg-amber-50/90 dark:bg-amber-950/35'
          }`}
        >
          <div className="flex items-start gap-2.5 text-xs flex-1 min-w-0">
            {activeLiveAlert?.kind === 'resolved' && !evaluation.anyExceeded ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : evaluation.severity === 'critical' ? (
              <AlertOctagon className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0 leading-relaxed">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`font-semibold ${
                    activeLiveAlert?.kind === 'resolved' && !evaluation.anyExceeded
                      ? 'text-emerald-900 dark:text-emerald-100'
                      : evaluation.severity === 'critical'
                      ? 'text-rose-900 dark:text-rose-100'
                      : 'text-amber-900 dark:text-amber-100'
                  }`}
                >
                  {activeLiveAlert?.title ?? 'Resource Threshold Exceeded'}
                </span>
                {activeLiveAlert?.timestamp && (
                  <>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                      Triggered at {activeLiveAlert.timestamp}
                    </span>
                  </>
                )}
              </div>
              <div
                className={`font-mono text-[11px] mt-0.5 ${
                  activeLiveAlert?.kind === 'resolved' && !evaluation.anyExceeded
                    ? 'text-emerald-800 dark:text-emerald-200/90'
                    : evaluation.severity === 'critical'
                    ? 'text-rose-800 dark:text-rose-200/90'
                    : 'text-amber-800 dark:text-amber-200/90'
                }`}
              >
                {evaluation.anyExceeded
                  ? evaluation.alerts.map((a) => a.message).join(' · ')
                  : activeLiveAlert?.detail}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {evaluation.anyExceeded && !isOptimizedApplied && (
              <button
                type="button"
                onClick={onApplyOptimization}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Optimize to Resolve</span>
              </button>
            )}
            {activeLiveAlert && (
              <button
                type="button"
                aria-label="Dismiss threshold alert"
                onClick={handleDismissLiveAlert}
                className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* 5-Column Benchmark Summary KPI Strip with Interactive Tooltips & Real-Time Budget Meters */}
      <section
        aria-label="Aggregate benchmark telemetry summary"
        className="grid grid-cols-2 md:grid-cols-5 gap-3 font-mono tabular-nums"
      >
        {kpiCards.map((card, idx) => {
          const isTooltipOpen = openTooltipId === card.id;
          const isBreached = Boolean(card.exceeded);
          const alignRight = idx >= 3;
          const utilPct = card.utilizationPct;

          return (
            <div
              key={card.id}
              data-testid={`kpi-card-${card.id}`}
              onMouseEnter={() => setHoveredTooltipId(card.id)}
              onMouseLeave={() =>
                setHoveredTooltipId((prev) => (prev === card.id ? null : prev))
              }
              className={`relative p-3.5 rounded-lg border transition-colors ${
                card.colSpanClass ?? ''
              } ${
                isBreached
                  ? 'ct-kpi-card-breached border-rose-500 dark:border-rose-500/80 bg-rose-50/70 dark:bg-rose-950/30'
                  : 'ct-kpi-card border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-sans text-slate-600 dark:text-slate-400 truncate">
                  {card.label}
                </span>

                <button
                  type="button"
                  aria-label={card.explainLabel}
                  aria-expanded={isTooltipOpen}
                  onClick={() => handleToggleTooltip(card.id)}
                  onFocus={() => setHoveredTooltipId(card.id)}
                  onBlur={() =>
                    setHoveredTooltipId((prev) => (prev === card.id ? null : prev))
                  }
                  className={`p-0.5 rounded transition-colors cursor-pointer shrink-0 ${
                    isTooltipOpen
                      ? 'text-blue-600 dark:text-blue-400 bg-blue-500/10'
                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              </div>

              <div
                className={`text-lg font-bold mt-1 flex items-center gap-1.5 ${
                  isBreached
                    ? 'text-rose-600 dark:text-rose-400'
                    : card.valueColorClass ?? 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {isBreached && <AlertTriangle className="w-4 h-4 shrink-0" />}
                <span>{card.value}</span>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {card.subtext}
              </div>

              {/* Real-Time Budget Utilization Bar on Threshold-Monitored KPI Cards */}
              {typeof utilPct === 'number' && card.limitFormatted && (
                <div className="mt-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-800/80 space-y-1">
                  <div className="w-full h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-[width] duration-200 ${
                        isBreached
                          ? 'bg-rose-500'
                          : utilPct >= 75
                          ? 'bg-amber-500'
                          : 'bg-blue-600 dark:bg-blue-500'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(4, utilPct))}%` }}
                    />
                  </div>
                  <div
                    className={`text-[10px] font-semibold flex items-center justify-between gap-1 whitespace-nowrap ${
                      isBreached
                        ? 'text-rose-700 dark:text-rose-300'
                        : utilPct >= 75
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <span className="truncate">Max {card.limitFormatted}</span>
                    <span className="shrink-0">
                      {isBreached ? `+${card.overagePct}% over` : `${utilPct}%`}
                    </span>
                  </div>
                </div>
              )}

              {renderTooltipPopover(card.id, alignRight)}
            </div>
          );
        })}
      </section>
    </div>
  );
};
