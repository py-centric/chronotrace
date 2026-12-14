import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Filter,
  Flame,
  GitCompareArrows,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  WifiOff,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  EnterpriseTrace,
  OtelSpan,
  compareEnterpriseTraces,
  computeCriticalPath,
  computeLatencyHistogram,
  diagnoseTraceDeterministically,
} from '../engine/otelTraceEngine';

interface TraceWaterfallViewProps {
  traces: EnterpriseTrace[];
  activeTraceId: string;
  onSelectTrace: (traceId: string) => void;
  onOpenImportModal: () => void;
  ollamaEndpoint: string;
  ollamaModel: string;
  onExportTraceJson: (trace: EnterpriseTrace) => void;
  onExportTraceCsv: (trace: EnterpriseTrace) => void;
  onExportTraceMarkdown: (trace: EnterpriseTrace) => void;
}

const SERVICE_COLOR_PALETTE = [
  'bg-violet-600',
  'bg-indigo-600',
  'bg-sky-600',
  'bg-teal-600',
  'bg-amber-600',
  'bg-rose-600',
  'bg-fuchsia-600',
];

function getServiceBadgeColor(serviceName: string, orderedServices: string[]): string {
  const idx = Math.max(0, orderedServices.indexOf(serviceName));
  return SERVICE_COLOR_PALETTE[idx % SERVICE_COLOR_PALETTE.length];
}

function buildHierarchyDepthMap(spans: OtelSpan[]): Map<string, number> {
  const byId = new Map<string, OtelSpan>();
  for (const s of spans) byId.set(s.spanId, s);
  const depthMap = new Map<string, number>();
  for (const s of spans) {
    let depth = 0;
    let cur = s.parentSpanId;
    const seen = new Set<string>([s.spanId]);
    while (cur && byId.has(cur) && !seen.has(cur) && depth < 12) {
      seen.add(cur);
      depth += 1;
      cur = byId.get(cur)?.parentSpanId;
    }
    depthMap.set(s.spanId, depth);
  }
  return depthMap;
}

function orderSpansHierarchically(spans: OtelSpan[]): OtelSpan[] {
  const spanIds = new Set(spans.map((span) => span.spanId));
  const children = new Map<string, OtelSpan[]>();
  const roots: OtelSpan[] = [];
  for (const span of spans) {
    if (span.parentSpanId && spanIds.has(span.parentSpanId)) {
      const siblings = children.get(span.parentSpanId) ?? [];
      siblings.push(span);
      children.set(span.parentSpanId, siblings);
    } else {
      roots.push(span);
    }
  }
  const byStartTime = (a: OtelSpan, b: OtelSpan) =>
    a.startTimeMs - b.startTimeMs || a.spanId.localeCompare(b.spanId);
  roots.sort(byStartTime);
  for (const siblings of children.values()) siblings.sort(byStartTime);

  const ordered: OtelSpan[] = [];
  const visited = new Set<string>();
  const visit = (span: OtelSpan) => {
    if (visited.has(span.spanId)) return;
    visited.add(span.spanId);
    ordered.push(span);
    for (const child of children.get(span.spanId) ?? []) visit(child);
  };
  for (const root of roots) visit(root);
  for (const span of spans) visit(span);
  return ordered;
}

export const TraceWaterfallView: React.FC<TraceWaterfallViewProps> = ({
  traces,
  activeTraceId,
  onSelectTrace,
  onOpenImportModal,
  ollamaEndpoint,
  ollamaModel,
  onExportTraceJson,
  onExportTraceCsv,
  onExportTraceMarkdown,
}) => {
  const activeTrace = useMemo(
    () => traces.find((t) => t.id === activeTraceId) ?? traces[0],
    [traces, activeTraceId]
  );

  const [compareTraceId, setCompareTraceId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedService, setSelectedService] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ERROR' | 'CRITICAL'>('ALL');
  const [highlightCriticalPath, setHighlightCriticalPath] = useState<boolean>(true);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [selectedBucketIndex, setSelectedBucketIndex] = useState<number | null>(null);
  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(null);

  // Local AI Root-Cause Assistant state (graceful offline Ollama :11434 handling)
  const [ollamaStatus, setOllamaStatus] = useState<
    'idle' | 'checking' | 'analyzing' | 'online' | 'offline'
  >('idle');
  const [ollamaNote, setOllamaNote] = useState<string | null>(null);
  const [ollamaDetail, setOllamaDetail] = useState<string | null>(null);

  useEffect(() => {
    setSelectedSpanId(null);
    setSelectedBucketIndex(null);
    setOllamaNote(null);
    setOllamaDetail(null);
  }, [activeTrace?.id]);

  useEffect(() => {
    setOllamaStatus('idle');
    setOllamaNote(null);
    setOllamaDetail(null);
  }, [ollamaEndpoint, ollamaModel]);

  const orderedServices = useMemo(() => {
    if (!activeTrace) return [];
    return Array.from(new Set(activeTrace.spans.map((s) => s.serviceName)));
  }, [activeTrace]);

  const criticalPathIds = useMemo(
    () => (activeTrace ? computeCriticalPath(activeTrace) : new Set<string>()),
    [activeTrace]
  );

  const histogram = useMemo(
    () => (activeTrace ? computeLatencyHistogram(activeTrace) : null),
    [activeTrace]
  );

  const diagnosis = useMemo(
    () => (activeTrace ? diagnoseTraceDeterministically(activeTrace) : null),
    [activeTrace]
  );

  const depthMap = useMemo(
    () => (activeTrace ? buildHierarchyDepthMap(activeTrace.spans) : new Map<string, number>()),
    [activeTrace]
  );

  const compareTrace = useMemo(
    () => traces.find((t) => t.id === compareTraceId && t.id !== activeTrace?.id) ?? null,
    [traces, compareTraceId, activeTrace]
  );

  const diffSummary = useMemo(() => {
    if (!activeTrace || !compareTrace) return null;
    return compareEnterpriseTraces(compareTrace, activeTrace);
  }, [activeTrace, compareTrace]);

  const filteredSpans = useMemo(() => {
    if (!activeTrace) return [];
    const q = searchQuery.trim().toLowerCase();
    const selectedBucket =
      selectedBucketIndex === null ? null : histogram?.buckets[selectedBucketIndex] ?? null;
    const matching = activeTrace.spans.filter((span) => {
      if (selectedService !== 'ALL' && span.serviceName !== selectedService) return false;
      if (statusFilter === 'ERROR' && span.status !== 'ERROR') return false;
      if (statusFilter === 'CRITICAL' && !criticalPathIds.has(span.spanId)) return false;
      if (selectedBucket) {
        const isFinalBucket = selectedBucketIndex === (histogram?.buckets.length ?? 0) - 1;
        if (span.durationMs < selectedBucket.minMs) return false;
        if (!isFinalBucket && span.durationMs >= selectedBucket.maxMs) return false;
      }
      if (q) {
        const hay = `${span.serviceName} ${span.operationName} ${span.spanId} ${JSON.stringify(span.attributes)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return orderSpansHierarchically(matching);
  }, [
    activeTrace,
    searchQuery,
    selectedService,
    statusFilter,
    criticalPathIds,
    selectedBucketIndex,
    histogram,
  ]);

  const selectedSpan = useMemo(() => {
    if (!activeTrace || !selectedSpanId) return null;
    return activeTrace.spans.find((span) => span.spanId === selectedSpanId) ?? null;
  }, [activeTrace, selectedSpanId]);

  const selectedSpanSelfMs = useMemo(() => {
    if (!activeTrace || !selectedSpan) return 0;
    const childDurationMs = activeTrace.spans
      .filter((span) => span.parentSpanId === selectedSpan.spanId)
      .reduce((sum, span) => sum + span.durationMs, 0);
    return Math.max(0, selectedSpan.durationMs - childDurationMs);
  }, [activeTrace, selectedSpan]);

  const probeOllama = async (signal: AbortSignal): Promise<string> => {
    const base = ollamaEndpoint.trim().replace(/\/+$/, '');
    if (!base) throw new Error('An Ollama endpoint is required.');
    const response = await fetch(`${base}/api/tags`, { signal });
    if (!response.ok) throw new Error(`Ollama probe returned HTTP ${response.status}`);
    return base;
  };

  const handleProbeOllama = async () => {
    setOllamaStatus('checking');
    setOllamaDetail(null);
    setOllamaNote(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      await probeOllama(controller.signal);
      setOllamaStatus('online');
    } catch {
      setOllamaStatus('offline');
      setOllamaDetail(
        `Local Ollama at ${ollamaEndpoint} is unreachable. Deterministic offline diagnostics remain available.`
      );
    } finally {
      window.clearTimeout(timer);
    }
  };

  const handleAnalyzeWithOllama = async () => {
    if (!activeTrace || !diagnosis) return;
    setOllamaStatus('analyzing');
    setOllamaDetail(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      const base = await probeOllama(controller.signal);
      const prompt = `Summarize the root cause in 2 sentences for trace "${activeTrace.name}" (${activeTrace.totalDurationMs}ms, ${activeTrace.errorCount} errors). Primary bottleneck: ${diagnosis.rootCauseSpan?.serviceName} ${diagnosis.rootCauseSpan?.operationName} (${diagnosis.rootCauseSpan?.durationMs}ms).`;
      const response = await fetch(`${base}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: ollamaModel, prompt, stream: false }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Ollama generate returned HTTP ${response.status}`);
      const data = (await response.json()) as { response?: string };
      setOllamaStatus('online');
      setOllamaNote(data.response?.trim() || 'Local Ollama analysis completed.');
    } catch {
      setOllamaStatus('offline');
      setOllamaDetail(
        `Local Ollama at ${ollamaEndpoint} is offline or could not run ${ollamaModel}. The deterministic root-cause summary is still available.`
      );
    } finally {
      window.clearTimeout(timer);
    }
  };

  if (!activeTrace || !histogram || !diagnosis) {
    return (
      <div className="ct-surface p-10 text-center space-y-3 border border-slate-200 dark:border-slate-800 rounded-xl">
        <Activity className="w-8 h-8 mx-auto text-violet-600 dark:text-violet-400" />
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          No Distributed Traces Loaded
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Import an OpenTelemetry OTLP JSON export or load a sample enterprise trace to inspect span waterfalls and critical paths.
        </p>
        <button
          type="button"
          onClick={onOpenImportModal}
          className="bg-[#5B21B6] hover:bg-[#7C3AED] transition-colors inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Import OTel Trace</span>
        </button>
      </div>
    );
  }

  const maxBucketCount = Math.max(1, ...histogram.buckets.map((b) => b.count));
  const timelineDurationMs = Math.max(0.001, activeTrace.totalDurationMs);

  return (
    <div className="space-y-5 tabular-nums" data-testid="trace-waterfall-view">
      {/* Trace Control Bar */}
      <div className="ct-surface p-4 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label
                htmlFor="ct-trace-select"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
              >
                Active Distributed Trace
              </label>
              <select
                id="ct-trace-select"
                value={activeTrace.id}
                onChange={(e) => {
                  onSelectTrace(e.target.value);
                  setSelectedService('ALL');
                  setSelectedBucketIndex(null);
                  setSelectedSpanId(null);
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 cursor-pointer"
              >
                {traces.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.totalDurationMs.toFixed(1)} ms)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="ct-trace-compare"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
              >
                Compare Baseline (Diff)
              </label>
              <select
                id="ct-trace-compare"
                value={compareTraceId}
                onChange={(e) => setCompareTraceId(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0B0F19] text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                <option value="">None (Single Trace Mode)</option>
                {traces
                  .filter((t) => t.id !== activeTrace.id)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      vs {t.name} ({t.totalDurationMs.toFixed(1)} ms)
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenImportModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-violet-500/40 bg-violet-600/10 text-violet-700 dark:text-violet-300 hover:bg-violet-600/20 transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Ingest OTel JSON</span>
            </button>
            <button
              type="button"
              onClick={() => onExportTraceJson(activeTrace)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0B0F19] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>JSON</span>
            </button>
            <button
              type="button"
              onClick={() => onExportTraceCsv(activeTrace)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0B0F19] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => onExportTraceMarkdown(activeTrace)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0B0F19] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Markdown</span>
            </button>
          </div>
        </div>

        {/* Filter & Zoom Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter spans, ops, attributes..."
                aria-label="Filter spans"
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 w-56"
              />
            </div>

            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-[#0B0F19]">
              {(['ALL', 'ERROR', 'CRITICAL'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setStatusFilter(mode)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                    statusFilter === mode
                      ? 'bg-[#5B21B6] text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {mode === 'ALL' ? 'All' : mode === 'ERROR' ? 'Errors' : 'Critical Path'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setHighlightCriticalPath((prev) => !prev)}
              aria-pressed={highlightCriticalPath}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                highlightCriticalPath
                  ? 'border-violet-500/60 bg-violet-600/15 text-violet-700 dark:text-violet-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Critical Path Highlight</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <ZoomIn className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
            <label htmlFor="ct-waterfall-zoom" className="text-[11px] font-medium">
              Timeline Zoom
            </label>
            <input
              id="ct-waterfall-zoom"
              type="range"
              min={1}
              max={4}
              step={0.5}
              value={zoomLevel}
              onChange={(e) => setZoomLevel(Number(e.target.value))}
              className="w-24 accent-violet-600 cursor-pointer"
            />
            <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-800 dark:text-slate-200 w-8">
              {zoomLevel.toFixed(1)}x
            </span>
          </div>
        </div>

        {/* Service Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 mr-1">
            <Filter className="w-3 h-3" /> Services:
          </span>
          <button
            type="button"
            onClick={() => setSelectedService('ALL')}
            className={`px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
              selectedService === 'ALL'
                ? 'border-violet-600 bg-[#5B21B6] text-white'
                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            All ({activeTrace.spans.length})
          </button>
          {orderedServices.map((svc) => (
            <button
              key={svc}
              type="button"
              onClick={() => setSelectedService(svc)}
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-mono rounded-md border transition-colors cursor-pointer ${
                selectedService === svc
                  ? 'border-violet-600 bg-[#5B21B6] text-white'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${getServiceBadgeColor(svc, orderedServices)}`} />
              <span>{svc}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Latency Distribution Histogram + Anomaly/Diff Comparison Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 ct-surface p-4 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
              Span Latency Distribution
            </span>
            <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
              <span className="text-slate-600 dark:text-slate-400">p50 {histogram.p50Ms}ms</span>
              <span className="text-amber-600 dark:text-amber-400 font-semibold">p95 {histogram.p95Ms}ms</span>
              <span className="text-rose-600 dark:text-rose-400 font-semibold">p99 {histogram.p99Ms}ms</span>
            </div>
          </div>
          <div className="h-20 flex items-end gap-2 pt-2" aria-label="Latency histogram filters">
            {histogram.buckets.map((bucket, index) => {
              const pct = Math.max(12, Math.round((bucket.count / maxBucketCount) * 100));
              const isActive = selectedBucketIndex === index;
              return (
                <button
                  key={bucket.label}
                  type="button"
                  aria-pressed={isActive}
                  aria-label={`Filter ${bucket.label}, ${bucket.count} spans`}
                  title={`${bucket.label}: ${bucket.count} spans. Click to filter the waterfall.`}
                  onClick={() => setSelectedBucketIndex(isActive ? null : index)}
                  className={`flex-1 flex flex-col items-center gap-1 h-full justify-end rounded-t px-0.5 transition-colors cursor-pointer ${
                    isActive ? 'bg-[#7C3AED]/15' : 'hover:bg-[#7C3AED]/10'
                  }`}
                >
                  <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                    {bucket.count}
                  </span>
                  <span
                    style={{ height: `${pct}%` }}
                    className={`w-full rounded-t transition-colors ${
                      isActive ? 'bg-[#5B21B6]' : 'bg-[#7C3AED]/80'
                    }`}
                  />
                  <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-full">
                    {bucket.label}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
            <span>
              {selectedBucketIndex === null
                ? 'Click a bar to filter spans by latency.'
                : `Filtering ${histogram.buckets[selectedBucketIndex]?.label}`}
            </span>
            {selectedBucketIndex !== null && (
              <button
                type="button"
                onClick={() => setSelectedBucketIndex(null)}
                className="font-semibold text-[#5B21B6] dark:text-violet-300 hover:underline cursor-pointer"
              >
                Clear bucket
              </button>
            )}
          </div>
        </div>

        {/* Trace Diff / Anomaly Panel */}
        <div className="lg:col-span-7 ct-surface p-4 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <GitCompareArrows className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
              {diffSummary
                ? `Differential Trace Comparison vs ${compareTrace?.name}`
                : 'Automated Trace Telemetry Summary'}
            </span>
            {diffSummary && (
              <span
                className={`font-mono tabular-nums text-xs font-bold px-2 py-0.5 rounded ${
                  diffSummary.totalDeltaMs <= 0
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                }`}
              >
                {diffSummary.totalDeltaMs > 0 ? '+' : ''}
                {diffSummary.totalDeltaMs.toFixed(1)} ms ({diffSummary.totalDeltaPct > 0 ? '+' : ''}
                {diffSummary.totalDeltaPct}%)
              </span>
            )}
          </div>

          {diffSummary ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
              {diffSummary.regressions.slice(0, 4).map((reg) => (
                <div
                  key={`${reg.serviceName}-${reg.operationName}`}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {reg.serviceName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {reg.operationName}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div
                      className={`text-xs font-bold ${
                        reg.deltaMs <= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {reg.deltaMs > 0 ? '+' : ''}
                      {reg.deltaMs.toFixed(1)} ms
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {reg.baselineMs}ms -&gt; {reg.candidateMs}ms
                    </div>
                  </div>
                </div>
                ))}
              </div>
              {diffSummary.regressions.length === 0 && (
                <div className="px-3 py-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-300">
                  No operation regressions detected against this baseline.
                </div>
              )}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] px-3 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Candidate Anomalies ({diffSummary.anomalies.length})
                </div>
                {diffSummary.anomalies.length === 0 ? (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                    No error, warning, or tail-latency anomalies detected.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {diffSummary.anomalies.slice(0, 4).map((anomaly) => (
                      <div key={anomaly.spanId} className="flex items-start gap-2 text-[11px]">
                        <span
                          className={`mt-0.5 px-1.5 py-0.5 rounded font-bold uppercase text-[9px] shrink-0 ${
                            anomaly.severity === 'critical'
                              ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {anomaly.severity}
                        </span>
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                            {anomaly.serviceName}
                          </span>
                          <p className="text-slate-500 dark:text-slate-400">{anomaly.reason}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-1 font-mono tabular-nums">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Wall Time</div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {activeTrace.totalDurationMs.toFixed(1)} ms
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Critical Path</div>
                <div className="text-sm font-bold text-violet-700 dark:text-violet-400 mt-0.5">
                  {criticalPathIds.size} spans ({diagnosis.criticalPathPct}%)
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Error Spans</div>
                <div
                  className={`text-sm font-bold mt-0.5 ${
                    activeTrace.errorCount > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {activeTrace.errorCount} / {activeTrace.spans.length}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Environment</div>
                <div className="text-sm font-bold uppercase text-slate-900 dark:text-slate-100 mt-0.5">
                  {activeTrace.environment}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Split: Interactive Waterfall + Span Detail Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 ct-surface border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-[#0F1422]">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <Layers className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
              <span>Span Waterfall Timeline ({filteredSpans.length} shown)</span>
            </div>
            <div className="flex items-center gap-4 font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
              <span>0 ms</span>
              <span>{(activeTrace.totalDurationMs * 0.5).toFixed(0)} ms</span>
              <span>{activeTrace.totalDurationMs.toFixed(0)} ms</span>
            </div>
          </div>

          {filteredSpans.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                No spans match the current search, service, status, or latency filters.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedService('ALL');
                  setStatusFilter('ALL');
                  setSelectedBucketIndex(null);
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-violet-500/40 text-violet-700 dark:text-violet-300 hover:bg-violet-600/10 cursor-pointer"
              >
                Reset All Filters
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div style={{ minWidth: `${Math.round(640 * zoomLevel)}px` }} className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {filteredSpans.map((span) => {
                  const depth = depthMap.get(span.spanId) ?? 0;
                  const isCritical = criticalPathIds.has(span.spanId);
                  const isSelected = selectedSpan?.spanId === span.spanId;
                  const leftPct = Math.min(98, (span.startTimeMs / timelineDurationMs) * 100);
                  const widthPct = Math.max(
                    1.5,
                    Math.min(100 - leftPct, (span.durationMs / timelineDurationMs) * 100)
                  );
                  const barTone =
                    highlightCriticalPath && isCritical
                      ? 'bg-[#7C3AED] ring-1 ring-[#5B21B6]'
                      : span.status === 'ERROR'
                      ? 'bg-rose-600'
                      : span.status === 'WARN'
                      ? 'bg-amber-500'
                      : getServiceBadgeColor(span.serviceName, orderedServices);

                  return (
                    <button
                      key={span.spanId}
                      type="button"
                      onClick={() => setSelectedSpanId(span.spanId)}
                      className={`w-full px-4 py-2.5 grid grid-cols-12 items-center gap-3 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-violet-600/12 dark:bg-violet-500/15'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div
                        className="col-span-5 flex items-center gap-2 min-w-0"
                        style={{ paddingLeft: `${depth * 14}px` }}
                      >
                        <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${getServiceBadgeColor(
                            span.serviceName,
                            orderedServices
                          )}`}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {span.serviceName}
                            </span>
                            {span.status === 'ERROR' && (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-rose-600/15 text-rose-700 dark:text-rose-300">
                                ERR
                              </span>
                            )}
                            {span.status === 'WARN' && (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                WARN
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
                            {span.operationName}
                          </div>
                        </div>
                      </div>

                      <div className="col-span-5 relative h-6 flex items-center">
                        <div className="w-full h-1.5 rounded-full bg-slate-200/70 dark:bg-slate-800 relative overflow-hidden">
                          <div
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                            className={`absolute top-0 bottom-0 rounded-full ${barTone}`}
                          />
                        </div>
                      </div>

                      <div className="col-span-2 text-right font-mono tabular-nums text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {span.durationMs.toFixed(1)} ms
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Span Detail Drawer */}
        <aside
          aria-label="Span detail inspector"
          className="xl:col-span-4 ct-surface border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4"
        >
          {selectedSpan ? (
            <>
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-mono text-violet-700 dark:text-violet-400 font-semibold">
                    {selectedSpan.serviceName} ({selectedSpan.kind})
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 break-all mt-0.5">
                    {selectedSpan.operationName}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSpanId(null)}
                  aria-label="Clear span selection"
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-xs">
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-sans text-slate-500">Start</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    +{selectedSpan.startTimeMs.toFixed(1)}ms
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-sans text-slate-500">Duration</div>
                  <div className="font-semibold text-violet-700 dark:text-violet-400">
                    {selectedSpan.durationMs.toFixed(1)}ms
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-sans text-slate-500">Status</div>
                  <div
                    className={`font-semibold ${
                      selectedSpan.status === 'ERROR'
                        ? 'text-rose-600 dark:text-rose-400'
                        : selectedSpan.status === 'WARN'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {selectedSpan.status}
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] p-3 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Timing Breakdown
                </div>
                <dl className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[11px]">
                  <div>
                    <dt className="text-slate-500">End</dt>
                    <dd className="font-semibold text-slate-900 dark:text-slate-100">
                      +{(selectedSpan.startTimeMs + selectedSpan.durationMs).toFixed(1)}ms
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Wall share</dt>
                    <dd className="font-semibold text-slate-900 dark:text-slate-100">
                      {activeTrace.totalDurationMs > 0
                        ? ((selectedSpan.durationMs / activeTrace.totalDurationMs) * 100).toFixed(1)
                        : '0.0'}%
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Exclusive est.</dt>
                    <dd className="font-semibold text-slate-900 dark:text-slate-100">
                      {selectedSpanSelfMs.toFixed(1)}ms
                    </dd>
                  </div>
                </dl>
                <div className="flex flex-wrap gap-1.5" aria-label="Span tags">
                  {[selectedSpan.kind, selectedSpan.status, selectedSpan.serviceName].map((tag) => (
                    <span
                      key={tag}
                      className="px-1.5 py-0.5 rounded bg-[#7C3AED]/10 text-[#5B21B6] dark:text-violet-300 text-[10px] font-mono"
                    >
                      {tag}
                    </span>
                  ))}
                  {criticalPathIds.has(selectedSpan.spanId) && (
                    <span className="px-1.5 py-0.5 rounded bg-[#7C3AED] text-white text-[10px] font-semibold">
                      critical-path
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Span Attributes
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/70 dark:divide-slate-800/70 text-xs font-mono">
                  <div className="px-2.5 py-1.5 flex justify-between gap-2">
                    <span className="text-slate-500">span.id</span>
                    <span className="text-slate-900 dark:text-slate-100 break-all text-right">
                      {selectedSpan.spanId}
                    </span>
                  </div>
                  <div className="px-2.5 py-1.5 flex justify-between gap-2">
                    <span className="text-slate-500">trace.id</span>
                    <span className="text-slate-900 dark:text-slate-100 break-all text-right">
                      {selectedSpan.traceId}
                    </span>
                  </div>
                  <div className="px-2.5 py-1.5 flex justify-between gap-2">
                    <span className="text-slate-500">parent.span_id</span>
                    <span className="text-slate-900 dark:text-slate-100 break-all text-right">
                      {selectedSpan.parentSpanId ?? 'root'}
                    </span>
                  </div>
                  {Object.entries(selectedSpan.attributes).map(([k, v]) => (
                    <div key={k} className="px-2.5 py-1.5 flex justify-between gap-2">
                      <span className="text-slate-500 truncate">{k}</span>
                      <span className="text-slate-900 dark:text-slate-100 font-semibold truncate">
                        {String(v)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {selectedSpan.events && selectedSpan.events.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Span Timeline Events
                  </div>
                  <div className="space-y-1.5">
                    {selectedSpan.events.map((ev, idx) => (
                      <div
                        key={`${ev.name}-${idx}`}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] text-xs"
                      >
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            {ev.name}
                          </span>
                          <span className="tabular-nums text-slate-500">+{ev.timestampMs}ms</span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                          {ev.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="text-xs text-slate-500">Select a span to inspect attributes.</div>
          )}
        </aside>
      </div>

      {/* Local AI Root-Cause Assistant Panel (Graceful Offline State for Ollama :11434) */}
      <section
        aria-label="Local AI Root-Cause Assistant"
        className="ct-surface border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-violet-600/15 text-violet-700 dark:text-violet-300">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Local AI Root-Cause Assistant
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Zero-telemetry deterministic engine + optional local Ollama ({ollamaEndpoint})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {ollamaStatus === 'offline' ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                <WifiOff className="w-3.5 h-3.5" />
                <span>Ollama Offline (Deterministic Mode)</span>
              </span>
            ) : ollamaStatus === 'online' ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Ollama Connected</span>
              </span>
            ) : null}

            <button
              type="button"
              onClick={handleProbeOllama}
              disabled={ollamaStatus === 'checking' || ollamaStatus === 'analyzing'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${ollamaStatus === 'checking' ? 'animate-spin' : ''}`} />
              <span>{ollamaStatus === 'checking' ? 'Probing...' : 'Probe Connection'}</span>
            </button>
            <button
              type="button"
              onClick={handleAnalyzeWithOllama}
              disabled={ollamaStatus === 'checking' || ollamaStatus === 'analyzing'}
              className="bg-[#5B21B6] hover:bg-[#7C3AED] transition-colors inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-lg disabled:opacity-60 cursor-pointer"
            >
              <Bot className={`w-3.5 h-3.5 ${ollamaStatus === 'analyzing' ? 'animate-pulse' : ''}`} />
              <span>{ollamaStatus === 'analyzing' ? 'Analyzing...' : 'Analyze with Ollama'}</span>
            </button>
          </div>
        </div>

        {ollamaDetail && (
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{ollamaDetail}</span>
          </div>
        )}

        {ollamaNote && (
          <div className="p-3 rounded-lg bg-violet-600/10 border border-violet-500/30 text-xs text-slate-800 dark:text-slate-100">
            <div className="font-semibold text-violet-700 dark:text-violet-300 mb-1">
              Ollama ({ollamaModel}) Synthesis
            </div>
            <p className="leading-relaxed">{ollamaNote}</p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              {diagnosis.headline}
            </div>
            <ul className="space-y-1.5 text-slate-700 dark:text-slate-300">
              {diagnosis.findings.map((f, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-violet-600 dark:text-violet-400 font-bold">-</span>
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Recommended Remediation Steps</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-slate-700 dark:text-slate-300">
              {diagnosis.recommendations.map((rec, i) => (
                <li key={i}>{rec}</li>
              ))}
            </ol>
          </div>
        </div>
      </section>
    </div>
  );
};
