import { formatBytes, formatDurationUs } from './profilerEngine';
import { ProfileReport } from './types';

export type KpiMetricId =
  | 'cpuExecution'
  | 'peakHeap'
  | 'heapAllocations'
  | 'throughput'
  | 'complexity';

export interface KpiTooltipDefinition {
  id: KpiMetricId;
  title: string;
  formula: string;
  howCalculated: string;
  whyItMatters: string;
}

export const KPI_TOOLTIP_DEFINITIONS: Record<KpiMetricId, KpiTooltipDefinition> = {
  cpuExecution: {
    id: 'cpuExecution',
    title: 'Total CPU Execution Time',
    formula: 'Σ(Function Self CPU) + Cross-Runtime FFI Overhead',
    howCalculated:
      'Aggregates instruction-level self execution time across all traced functions over the configured iteration count, including cross-language FFI marshaling latency.',
    whyItMatters:
      'Directly determines wall-clock request latency and compute saturation. High CPU time pinpoints hot loops, quadratic scans, or serialization bottlenecks.',
  },
  peakHeap: {
    id: 'peakHeap',
    title: 'Peak Resident Heap Memory',
    formula: 'max(Live Retained Heap Bytes across 24 sampling intervals)',
    howCalculated:
      'Tracks the high-water mark of simultaneously live heap allocations before garbage collection sweeps or deterministic RAII scope drops reclaim memory.',
    whyItMatters:
      'Governs container OOM risk and L2/L3 cache locality. Spikes reveal deep object cloning, uncollected closures, or oversized intermediate buffers.',
  },
  heapAllocations: {
    id: 'heapAllocations',
    title: 'Heap Allocations & GC Activity',
    formula: 'Σ(Calls × Allocs/op) across all call-graph frames',
    howCalculated:
      'Counts discrete heap allocator invocations (malloc, Box/Vec resize, PyObject creation, or GC nursery bumps) and derives stop-the-world GC cycle frequency.',
    whyItMatters:
      'High allocation frequency causes allocator lock contention, memory fragmentation, and frequent stop-the-world GC pauses that degrade tail p99 latency.',
  },
  throughput: {
    id: 'throughput',
    title: 'Benchmark Throughput (ops/s)',
    formula: 'Iterations / (Total CPU Execution Time in seconds)',
    howCalculated:
      'Divides total completed benchmark iterations by the cumulative execution duration to measure sustained operations processed per second.',
    whyItMatters:
      'Measures end-to-end system capacity under load. Higher throughput means fewer compute nodes are needed to handle peak traffic.',
  },
  complexity: {
    id: 'complexity',
    title: 'Asymptotic Time & Space Complexity',
    formula: 'Empirical curve fit across N = 250 → 5,000 + AST loop depth',
    howCalculated:
      'Combines static AST control-flow analysis (nested loop depth, recursion, and allocation growth) with empirical scaling runs across 5 payload sizes.',
    whyItMatters:
      'Predicts how code behaves when production payloads grow 10× or 100×. An O(n²) function that passes small tests will stall production at scale.',
  },
};

export interface ResourceThresholdConfig {
  enabled: boolean;
  maxCpuTimeMs: number;
  maxPeakHeapKb: number;
}

export interface ThresholdBreachAlert {
  metricId: 'cpuExecution' | 'peakHeap';
  metricLabel: string;
  observedFormatted: string;
  limitFormatted: string;
  overagePct: number;
  message: string;
}

export interface ResourceThresholdEvaluation {
  enabled: boolean;
  cpuExceeded: boolean;
  cpuLimitUs: number;
  cpuOveragePct: number;
  cpuUtilizationPct: number;
  heapExceeded: boolean;
  heapLimitBytes: number;
  heapOveragePct: number;
  heapUtilizationPct: number;
  anyExceeded: boolean;
  severity: 'ok' | 'warning' | 'critical';
  alerts: ThresholdBreachAlert[];
}

export type ThresholdNotificationKind = 'breach' | 'escalated' | 'resolved';

export interface ThresholdNotificationEvent {
  id: string;
  timestamp: string;
  kind: ThresholdNotificationKind;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
  breachedMetrics: ('cpuExecution' | 'peakHeap')[];
  cpuObservedFormatted: string;
  heapObservedFormatted: string;
  presetId: string;
  acknowledged: boolean;
}

/**
 * Evaluates a ProfileReport against user-configured CPU and Memory resource thresholds.
 */
export function evaluateResourceThresholds(
  report: ProfileReport,
  config: ResourceThresholdConfig
): ResourceThresholdEvaluation {
  const cpuLimitUs = Math.max(1, config.maxCpuTimeMs * 1000);
  const heapLimitBytes = Math.max(1, config.maxPeakHeapKb * 1024);
  const cpuUtilizationPct = Number(((report.totalDurationUs / cpuLimitUs) * 100).toFixed(1));
  const heapUtilizationPct = Number(((report.peakHeapBytes / heapLimitBytes) * 100).toFixed(1));

  if (!config.enabled) {
    return {
      enabled: false,
      cpuExceeded: false,
      cpuLimitUs,
      cpuOveragePct: 0,
      cpuUtilizationPct,
      heapExceeded: false,
      heapLimitBytes,
      heapOveragePct: 0,
      heapUtilizationPct,
      anyExceeded: false,
      severity: 'ok',
      alerts: [],
    };
  }

  const cpuExceeded = report.totalDurationUs > cpuLimitUs;
  const cpuOveragePct = cpuExceeded
    ? Number((((report.totalDurationUs - cpuLimitUs) / cpuLimitUs) * 100).toFixed(1))
    : 0;

  const heapExceeded = report.peakHeapBytes > heapLimitBytes;
  const heapOveragePct = heapExceeded
    ? Number((((report.peakHeapBytes - heapLimitBytes) / heapLimitBytes) * 100).toFixed(1))
    : 0;

  const alerts: ThresholdBreachAlert[] = [];

  if (cpuExceeded) {
    const observedFormatted = formatDurationUs(report.totalDurationUs);
    const limitFormatted = formatDurationUs(cpuLimitUs);
    alerts.push({
      metricId: 'cpuExecution',
      metricLabel: 'Total CPU Execution',
      observedFormatted,
      limitFormatted,
      overagePct: cpuOveragePct,
      message: `CPU execution (${observedFormatted}) exceeds budget limit of ${limitFormatted} by +${cpuOveragePct}%.`,
    });
  }

  if (heapExceeded) {
    const observedFormatted = formatBytes(report.peakHeapBytes);
    const limitFormatted = formatBytes(heapLimitBytes);
    alerts.push({
      metricId: 'peakHeap',
      metricLabel: 'Peak Resident Heap',
      observedFormatted,
      limitFormatted,
      overagePct: heapOveragePct,
      message: `Peak heap memory (${observedFormatted}) exceeds budget limit of ${limitFormatted} by +${heapOveragePct}%.`,
    });
  }

  const anyExceeded = cpuExceeded || heapExceeded;
  const maxOverage = Math.max(cpuOveragePct, heapOveragePct);
  const severity: 'ok' | 'warning' | 'critical' = !anyExceeded
    ? 'ok'
    : (cpuExceeded && heapExceeded) || maxOverage >= 50
    ? 'critical'
    : 'warning';

  return {
    enabled: true,
    cpuExceeded,
    cpuLimitUs,
    cpuOveragePct,
    cpuUtilizationPct,
    heapExceeded,
    heapLimitBytes,
    heapOveragePct,
    heapUtilizationPct,
    anyExceeded,
    severity,
    alerts,
  };
}

/**
 * Deterministic fingerprint for a threshold evaluation state so real-time notifications
 * fire on genuine transitions (new breach, worsened overage, or resolution) without duplicates.
 */
export function buildThresholdStateKey(
  report: ProfileReport,
  evaluation: ResourceThresholdEvaluation
): string {
  if (!evaluation.enabled) return 'disabled';
  if (!evaluation.anyExceeded) return 'within-budget';
  return [
    report.presetId,
    evaluation.cpuExceeded ? `cpu:${Math.round(evaluation.cpuOveragePct)}` : 'cpu:ok',
    evaluation.heapExceeded ? `heap:${Math.round(evaluation.heapOveragePct)}` : 'heap:ok',
  ].join('|');
}

export function formatAlertTimestamp(date: Date = new Date()): string {
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * Pure state-transition reconciler for the real-time KPI threshold notification stream.
 * Returns the updated event list and the newly emitted live alert (if any).
 */
export function reconcileThresholdNotifications(params: {
  previousEvents: ThresholdNotificationEvent[];
  previousStateKey: string | null;
  wasPreviouslyExceeded: boolean;
  report: ProfileReport;
  evaluation: ResourceThresholdEvaluation;
  now?: Date;
  maxHistory?: number;
}): {
  nextStateKey: string;
  events: ThresholdNotificationEvent[];
  emittedEvent: ThresholdNotificationEvent | null;
} {
  const {
    previousEvents,
    previousStateKey,
    wasPreviouslyExceeded,
    report,
    evaluation,
    now = new Date(),
    maxHistory = 12,
  } = params;

  const nextStateKey = buildThresholdStateKey(report, evaluation);

  if (nextStateKey === previousStateKey) {
    return {
      nextStateKey,
      events: previousEvents,
      emittedEvent: null,
    };
  }

  const timestamp = formatAlertTimestamp(now);
  const cpuObs = formatDurationUs(report.totalDurationUs);
  const heapObs = formatBytes(report.peakHeapBytes);

  if (evaluation.enabled && evaluation.anyExceeded) {
    const kind: ThresholdNotificationKind = wasPreviouslyExceeded ? 'escalated' : 'breach';
    const breachedMetrics = evaluation.alerts.map((a) => a.metricId);
    const title =
      breachedMetrics.length === 2
        ? 'Critical: CPU & Heap Thresholds Breached'
        : breachedMetrics[0] === 'cpuExecution'
        ? `CPU Execution Limit Exceeded (+${evaluation.cpuOveragePct}%)`
        : `Peak Heap Limit Exceeded (+${evaluation.heapOveragePct}%)`;

    const emittedEvent: ThresholdNotificationEvent = {
      id: `thr-${now.getTime()}-${previousEvents.length + 1}`,
      timestamp,
      kind,
      severity: evaluation.severity === 'critical' ? 'critical' : 'warning',
      title,
      detail: evaluation.alerts.map((a) => a.message).join(' · '),
      breachedMetrics,
      cpuObservedFormatted: cpuObs,
      heapObservedFormatted: heapObs,
      presetId: report.presetId,
      acknowledged: false,
    };

    return {
      nextStateKey,
      events: [emittedEvent, ...previousEvents].slice(0, maxHistory),
      emittedEvent,
    };
  }

  if (evaluation.enabled && !evaluation.anyExceeded && wasPreviouslyExceeded) {
    const emittedEvent: ThresholdNotificationEvent = {
      id: `thr-ok-${now.getTime()}-${previousEvents.length + 1}`,
      timestamp,
      kind: 'resolved',
      severity: 'info',
      title: 'Resource Usage Back Within Budget',
      detail: `CPU ${cpuObs} (≤ ${formatDurationUs(evaluation.cpuLimitUs)}) · Heap ${heapObs} (≤ ${formatBytes(evaluation.heapLimitBytes)})`,
      breachedMetrics: [],
      cpuObservedFormatted: cpuObs,
      heapObservedFormatted: heapObs,
      presetId: report.presetId,
      acknowledged: false,
    };

    return {
      nextStateKey,
      events: [emittedEvent, ...previousEvents].slice(0, maxHistory),
      emittedEvent,
    };
  }

  return {
    nextStateKey,
    events: previousEvents,
    emittedEvent: null,
  };
}

