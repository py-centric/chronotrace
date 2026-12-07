export type BaseLanguageId = 'python' | 'rust' | 'go' | 'ts' | 'dart';
export type LanguageId = BaseLanguageId | 'polyglot';

export type PythonRuntimeVersion =
  | '3.12'
  | '3.13'
  | '3.13t'
  | '3.14'
  | '3.14t'
  | '3.15'
  | '3.15t';

export interface PythonRuntimeSpec {
  version: PythonRuntimeVersion;
  label: string;
  shortLabel: string;
  isFreeThreaded: boolean;
  runtimeName: string;
  memoryModel: string;
  jitStatus: string;
  singleThreadCostMultiplier: number;
  maxThreadScalingEfficiency: number;
  gilSwitchIntervalMs: number;
}

export interface LanguageMetadata {
  id: LanguageId;
  name: string;
  shortName: string;
  runtimeName: string;
  memoryModel: string;
  fileExtension: string;
  baseOverheadNs: number;
  allocCostBytesMultiplier: number;
  hasGarbageCollector: boolean;
}

export type BigOClass =
  | 'O(1)'
  | 'O(log n)'
  | 'O(n)'
  | 'O(n log n)'
  | 'O(n²)'
  | 'O(n³)'
  | 'O(2^n)';

export type BottleneckType =
  | 'CPU Bound'
  | 'Memory Bound'
  | 'Allocation Heavy'
  | 'Sync/Lock Contention'
  | 'GIL Contention'
  | 'FFI Boundary Marshaling'
  | 'Nominal';

export interface HotLineMetric {
  line: number;
  code: string;
  cpuSharePct: number;
  allocBytes: number;
  note: string;
}

export interface OptimizationHint {
  title: string;
  impactEstimate: string;
  explanation: string;
  suggestedCodeSnippet?: string;
}

export interface FunctionMetric {
  id: string;
  name: string;
  language: BaseLanguageId;
  boundaryBridge?: string;
  ffiOverheadUs: number;
  signature: string;
  startLine: number;
  endLine: number;
  calls: number;
  selfTimeUs: number;
  totalTimeUs: number;
  cpuPercent: number;
  totalCpuPercent: number;
  latencyMinUs: number;
  latencyAvgUs: number;
  latencyP50Us: number;
  latencyP95Us: number;
  latencyP99Us: number;
  latencyMaxUs: number;
  selfHeapBytes: number;
  bytesPerCall: number;
  peakRetainedBytes: number;
  allocsPerOp: number;
  stackBytesPerCall: number;
  memoryPercent: number;
  gcPressureScore: number;
  cyclomaticComplexity: number;
  estimatedBigO: BigOClass;
  spaceComplexity: BigOClass;
  branchMispredictRate: number;
  cacheMissRate: number;
  instructionsPerCycle: number;
  bottleneckType: BottleneckType;
  callees: { name: string; callCount: number; timeContributionPct: number; isCrossLanguage?: boolean }[];
  callers: { name: string; callCount: number; isCrossLanguage?: boolean }[];
  hotLines: HotLineMetric[];
  optimizationHint: OptimizationHint;
}

export interface FlameNode {
  id: string;
  name: string;
  language: BaseLanguageId;
  functionId: string;
  depth: number;
  startOffsetUs: number;
  durationUs: number;
  selfTimeUs: number;
  heapBytes: number;
  calls: number;
  bottleneckType: BottleneckType;
  children: FlameNode[];
}

export interface TimelineSample {
  timestampMs: number;
  cpuUtilizationPct: number;
  heapUsedKb: number;
  stackDepth: number;
  allocRateKbPerMs: number;
  gcPauseUs: number;
  activeFunction: string;
}

export interface ScalingPoint {
  inputSizeN: number;
  totalTimeUs: number;
  peakHeapKb: number;
  opsPerSec: number;
}

export interface LanguageRuntimeShare {
  language: BaseLanguageId;
  languageName: string;
  functionCount: number;
  selfTimeUs: number;
  cpuSharePct: number;
  heapBytes: number;
  heapSharePct: number;
  ffiOverheadUs: number;
}

export type GcCollectionPhase =
  | 'Nursery Scavenge (Minor)'
  | 'Concurrent Mark & Sweep'
  | 'Stop-The-World Compact (Major)'
  | 'Reference Cycle Collection';

export interface GcTraceEvent {
  id: string;
  cycleNumber: number;
  sampleIndex: number;
  timestampMs: number;
  collectorName: string;
  phase: GcCollectionPhase;
  triggerFunction: string;
  language: BaseLanguageId;
  pauseDurationUs: number;
  heapBeforeKb: number;
  heapAfterKb: number;
  reclaimedKb: number;
  survivalRatePct: number;
  allocationTriggerReason: string;
}

export interface GcTelemetrySummary {
  isGarbageCollected: boolean;
  collectorArchitecture: string;
  nurseryAllocatedBytes: number;
  oldGenPromotedBytes: number;
  totalReclaimedBytes: number;
  gcCpuOverheadPct: number;
  maxPauseUs: number;
  avgPauseUs: number;
  allocationRateMbPerSec: number;
}

export interface ThreadGilBreakdown {
  threadId: string;
  role: string;
  executingPythonPct: number;
  gilWaitPct: number;
  cExtensionReleasedPct: number;
  contextSwitches: number;
  activeFunction: string;
}

export interface GilContentionHotspot {
  functionName: string;
  gilHoldPct: number;
  gilWaitUs: number;
  cExtReleasesGil: boolean;
  severity: 'High' | 'Moderate' | 'Low';
  diagnosis: string;
}

export interface GilTelemetrySummary {
  pythonVersion: PythonRuntimeVersion;
  runtimeLabel: string;
  isFreeThreaded: boolean;
  gilEnabled: boolean;
  threadCount: number;
  gilHoldPct: number;
  gilWaitTimeUs: number;
  gilContentionEvents: number;
  switchIntervalMs: number;
  cExtensionReleasePct: number;
  parallelSpeedupFactor: number;
  projectedFreeThreadedSpeedup: number;
  criticalSectionOverheadPct: number;
  detectedEcosystem: string[];
  threads: ThreadGilBreakdown[];
  contentionHotspots: GilContentionHotspot[];
}

export interface ProfileReport {
  id: string;
  timestamp: string;
  language: LanguageId;
  pythonVersion?: PythonRuntimeVersion;
  threadCount?: number;
  presetId: string;
  iterations: number;
  inputScaleN: number;
  totalDurationUs: number;
  peakHeapBytes: number;
  totalAllocatedBytes: number;
  totalAllocationsCount: number;
  throughputOpsPerSec: number;
  gcPauseTotalUs: number;
  gcCycles: number;
  gcTraceEvents: GcTraceEvent[];
  gcSummary: GcTelemetrySummary;
  gilTelemetry?: GilTelemetrySummary;
  totalFfiOverheadUs: number;
  crossLanguageCallsCount: number;
  languageBreakdown: LanguageRuntimeShare[];
  overallTimeComplexity: BigOClass;
  overallSpaceComplexity: BigOClass;
  functions: FunctionMetric[];
  flameGraph: FlameNode;
  timeline: TimelineSample[];
  scalingCurve: ScalingPoint[];
  sourceLines: string[];
}

export interface FunctionDiff {
  name: string;
  baselineSelfTimeUs: number;
  currentSelfTimeUs: number;
  timeDeltaPct: number;
  baselineHeapBytes: number;
  currentHeapBytes: number;
  heapDeltaPct: number;
  baselineAllocsPerOp: number;
  currentAllocsPerOp: number;
  status: 'improved' | 'regressed' | 'unchanged' | 'added' | 'removed';
}

export interface ProfileComparison {
  totalTimeDeltaPct: number;
  peakHeapDeltaPct: number;
  totalAllocsDeltaPct: number;
  throughputDeltaPct: number;
  gcPauseDeltaPct: number;
  functionDiffs: FunctionDiff[];
}

export interface CodePreset {
  id: string;
  language: LanguageId;
  title: string;
  category: string;
  description: string;
  defaultIterations: number;
  defaultInputN: number;
  code: string;
  optimizedCode: string;
  optimizationSummary: string;
}
