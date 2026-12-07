import { getLanguageMetadata } from './presets';
import { formatBytes, formatDurationUs } from './profilerEngine';
import { AiBottleneckExplanation } from './reportExporter';
import { BigOClass, FunctionMetric, LanguageId, ProfileReport } from './types';

export interface DeterministicFinding {
  id: string;
  category: 'hotspot' | 'tail-latency' | 'allocation' | 'complexity' | 'concurrency' | 'microarch';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
}

export interface DeterministicAdviceReport extends AiBottleneckExplanation {
  engine: 'deterministic-local' | 'ollama-local';
  severityScore: number;
  findings: DeterministicFinding[];
  checklist: string[];
  tailRatio: number;
}

export interface LocalOllamaConfig {
  enabled: boolean;
  endpoint: string;
  model: string;
  apiKey?: string;
}

export const DEFAULT_OLLAMA_CONFIG: LocalOllamaConfig = {
  enabled: false,
  endpoint: 'http://127.0.0.1:11434',
  model: 'qwen2.5-coder:7b',
};

const QUADRATIC_OR_WORSE: Set<BigOClass> = new Set(['O(n²)', 'O(n³)', 'O(2^n)']);

function buildLanguageChecklist(
  fn: FunctionMetric,
  language: LanguageId,
  hasTailSpike: boolean,
  hasAllocPressure: boolean,
  hasBigORisk: boolean
): string[] {
  const steps: string[] = [];
  const effectiveLang = fn.language ?? (language === 'polyglot' ? 'python' : language);

  if (hasBigORisk) {
    steps.push(
      `Replace ${fn.estimatedBigO} nested scans in ${fn.name}() with a hash map, prefix index, or sorted two-pointer pass to reach O(n) or O(n log n).`
    );
  }

  if (effectiveLang === 'python') {
    if (fn.bottleneckType === 'GIL Contention') {
      steps.push(
        'Offload CPU-bound inner loops to C/Rust extensions (Polars expressions, NumPy views, or PyO3) that release the GIL, or benchmark on free-threaded Python 3.14t/3.15t.'
      );
    }
    if (hasAllocPressure) {
      steps.push(
        'Avoid repeated list/string concatenation inside loops; pre-allocate buffers, use generator expressions, and prefer __slots__ on hot record classes.'
      );
    }
    steps.push(
      'Verify with `python3 -m cProfile -s cumtime` and `tracemalloc` snapshots before and after refactoring.'
    );
  } else if (effectiveLang === 'rust') {
    if (hasAllocPressure) {
      steps.push(
        'Pre-size containers with Vec::with_capacity / HashMap::with_capacity and borrow slices (&[T], &str) instead of cloning owned values.'
      );
    }
    if (fn.cacheMissRate >= 10) {
      steps.push(
        'Pack hot fields into contiguous Struct-of-Arrays (SoA) or SmallVec storage to improve L1/L2 cache line utilization.'
      );
    }
    steps.push(
      'Build with `--release`, enable LTO (`lto = "thin"`), and inspect assembly with `cargo asm` or `perf record --call-graph dwarf`.'
    );
  } else if (effectiveLang === 'go') {
    if (hasAllocPressure || hasTailSpike) {
      steps.push(
        'Check escape analysis (`go build -gcflags="-m"`) to keep short-lived structs on the stack and reuse scratch buffers via sync.Pool.'
      );
    }
    steps.push(
      'Capture real profiles with `go test -bench=. -cpuprofile=cpu.out -memprofile=mem.out` and inspect with `go tool pprof`.'
    );
  } else if (effectiveLang === 'ts') {
    if (hasAllocPressure || hasTailSpike) {
      steps.push(
        'Avoid allocating intermediate arrays (.map().filter()) on hot paths; use single-pass loops and TypedArrays (Float64Array/Uint32Array) for numeric workloads.'
      );
    }
    steps.push(
      'Keep object shapes monomorphic so V8/JavaScriptCore inline caches remain fast, and verify with `bun test` / `--cpu-prof`.'
    );
  } else if (effectiveLang === 'dart') {
    if (hasAllocPressure || hasTailSpike) {
      steps.push(
        'Use Uint8List / Float64List typed buffers and pre-sized growable:false Lists to minimize Dart nursery scavenges.'
      );
    }
    steps.push(
      'Compile AOT (`dart compile exe`) for production CPU benchmarking and move heavy compute into background Isolates.'
    );
  }

  if (fn.ffiOverheadUs > 0) {
    steps.push(
      `Batch cross-language FFI calls in ${fn.name}() (${formatDurationUs(fn.ffiOverheadUs)} marshaling overhead) into columnar Arrow or contiguous byte buffers.`
    );
  }

  if (fn.optimizationHint?.title) {
    steps.push(
      `Apply primary hint: ${fn.optimizationHint.title} (est. ${fn.optimizationHint.impactEstimate}).`
    );
  }

  return Array.from(new Set(steps)).slice(0, 6);
}

/**
 * 100% deterministic, zero-network local performance and hotspot advisor.
 * Identifies hot frames, tail latency spikes, allocation pressure, Big-O regression risks,
 * and microarchitectural stalls purely from captured FunctionMetric and ProfileReport data.
 */
export function generateDeterministicAdvice(
  activeFn: FunctionMetric,
  report: ProfileReport,
  sourceLines: string[] = []
): DeterministicAdviceReport {
  const langMeta = getLanguageMetadata(activeFn.language ?? report.language, report.pythonVersion);
  const findings: DeterministicFinding[] = [];
  let severityScore = 15;

  // 1. Hot frame analysis
  if (activeFn.cpuPercent >= 30) {
    severityScore += 30;
    findings.push({
      id: 'hot-frame-critical',
      category: 'hotspot',
      severity: 'critical',
      title: `Primary CPU Hotspot (${activeFn.cpuPercent}% self CPU)`,
      detail: `${activeFn.name}() consumes ${formatDurationUs(activeFn.selfTimeUs)} self CPU across ${activeFn.calls.toLocaleString()} calls (${activeFn.totalCpuPercent}% inclusive). Optimizing this single frame yields the highest end-to-end speedup.`,
    });
  } else if (activeFn.cpuPercent >= 12) {
    severityScore += 15;
    findings.push({
      id: 'hot-frame-elevated',
      category: 'hotspot',
      severity: 'warning',
      title: `Elevated CPU Share (${activeFn.cpuPercent}% self CPU)`,
      detail: `${activeFn.name}() accounts for ${formatDurationUs(activeFn.selfTimeUs)} of ${formatDurationUs(report.totalDurationUs)} total run time.`,
    });
  } else {
    findings.push({
      id: 'hot-frame-nominal',
      category: 'hotspot',
      severity: 'info',
      title: `Low Self-CPU Footprint (${activeFn.cpuPercent}%)`,
      detail: `${activeFn.name}() is not the dominant self-CPU bottleneck (${activeFn.totalCpuPercent}% inclusive). Check callees or upstream callers first.`,
    });
  }

  // 2. Tail latency spike analysis (p99 vs p50)
  const safeP50 = Math.max(0.01, activeFn.latencyP50Us);
  const tailRatio = Number((activeFn.latencyP99Us / safeP50).toFixed(2));
  const hasTailSpike = tailRatio >= 3.5 || activeFn.latencyP99Us >= 1000;
  if (tailRatio >= 5.0) {
    severityScore += 20;
    findings.push({
      id: 'tail-latency-spike',
      category: 'tail-latency',
      severity: 'critical',
      title: `Severe Tail Latency Spike (${tailRatio}x p99/p50)`,
      detail: `p99 latency (${formatDurationUs(activeFn.latencyP99Us)}) is ${tailRatio}x median p50 (${formatDurationUs(activeFn.latencyP50Us)}), indicating GC pauses, lock contention, or input-skew worst cases.`,
    });
  } else if (hasTailSpike) {
    severityScore += 10;
    findings.push({
      id: 'tail-latency-elevated',
      category: 'tail-latency',
      severity: 'warning',
      title: `Elevated Tail Variance (${tailRatio}x p99/p50)`,
      detail: `p99 reaches ${formatDurationUs(activeFn.latencyP99Us)} vs p50 ${formatDurationUs(activeFn.latencyP50Us)}. Investigate burst allocations or cold cache paths.`,
    });
  }

  // 3. Allocation pressure & GC impact
  const hasAllocPressure =
    activeFn.allocsPerOp >= 3 ||
    activeFn.gcPressureScore >= 45 ||
    activeFn.selfHeapBytes >= 256 * 1024;
  if (activeFn.allocsPerOp >= 5 || activeFn.gcPressureScore >= 65) {
    severityScore += 20;
    findings.push({
      id: 'alloc-pressure-high',
      category: 'allocation',
      severity: 'critical',
      title: `High Allocation Pressure (${activeFn.allocsPerOp} allocs/op)`,
      detail: `Allocates ${formatBytes(activeFn.selfHeapBytes)} (${formatBytes(activeFn.bytesPerCall)}/call, GC pressure ${activeFn.gcPressureScore}/100) under ${langMeta.memoryModel}.`,
    });
  } else if (hasAllocPressure) {
    severityScore += 10;
    findings.push({
      id: 'alloc-pressure-moderate',
      category: 'allocation',
      severity: 'warning',
      title: `Moderate Heap Churn (${formatBytes(activeFn.selfHeapBytes)})`,
      detail: `${activeFn.allocsPerOp} heap allocations per call (${activeFn.memoryPercent}% of profiled heap). Pre-allocation or object pooling can reduce GC overhead.`,
    });
  }

  // 4. Big-O complexity regression risk
  const hasBigORisk = QUADRATIC_OR_WORSE.has(activeFn.estimatedBigO);
  if (hasBigORisk) {
    severityScore += 25;
    const scaleFactor = activeFn.estimatedBigO === 'O(n²)' ? '100x' : '1,000x+';
    findings.push({
      id: 'bigo-regression',
      category: 'complexity',
      severity: 'critical',
      title: `Asymptotic Scaling Risk (${activeFn.estimatedBigO} time)`,
      detail: `At N = ${report.inputScaleN.toLocaleString()}, ${activeFn.name}() exhibits ${activeFn.estimatedBigO} growth. Scaling input 10x to ${(report.inputScaleN * 10).toLocaleString()} will increase CPU cost by roughly ${scaleFactor}.`,
    });
  }

  // 5. Concurrency / GIL / FFI boundary stalls
  if (activeFn.bottleneckType === 'GIL Contention' || activeFn.bottleneckType === 'Sync/Lock Contention') {
    severityScore += 15;
    findings.push({
      id: 'concurrency-contention',
      category: 'concurrency',
      severity: 'warning',
      title: `${activeFn.bottleneckType} Detected`,
      detail: `Multi-thread throughput is serialized inside ${activeFn.name}(). Reduce critical section scope or move compute to lock-free / GIL-free native paths.`,
    });
  }
  if (activeFn.ffiOverheadUs > 0) {
    severityScore += 10;
    findings.push({
      id: 'ffi-marshaling',
      category: 'concurrency',
      severity: 'warning',
      title: `Cross-Language FFI Marshaling (${formatDurationUs(activeFn.ffiOverheadUs)})`,
      detail: `Boundary bridge ${activeFn.boundaryBridge ?? 'FFI'} adds per-call serialization overhead. Vectorize or batch payloads across the boundary.`,
    });
  }

  // 6. Microarchitecture hints (cache misses, branch mispredicts, IPC)
  if (activeFn.cacheMissRate >= 10 || activeFn.branchMispredictRate >= 5) {
    severityScore += 10;
    findings.push({
      id: 'microarch-stalls',
      category: 'microarch',
      severity: 'warning',
      title: `Microarchitectural Stalls (${activeFn.cacheMissRate}% cache miss, ${activeFn.instructionsPerCycle} IPC)`,
      detail: `Branch mispredict rate is ${activeFn.branchMispredictRate}% with IPC ${activeFn.instructionsPerCycle}. Improve data locality and simplify inner-loop branches.`,
    });
  }

  const boundedScore = Math.min(100, severityScore);
  const snippetLines = sourceLines.slice(Math.max(0, activeFn.startLine - 1), activeFn.endLine);
  const lineSpanNote =
    snippetLines.length > 0
      ? ` (lines ${activeFn.startLine}-${activeFn.endLine})`
      : '';

  const executiveSummary =
    `${activeFn.name}()${lineSpanNote} on ${langMeta.runtimeName} is classified as ` +
    `${activeFn.bottleneckType} (risk score ${boundedScore}/100): ${activeFn.cpuPercent}% self CPU ` +
    `(${formatDurationUs(activeFn.selfTimeUs)}), p99/p50 tail ratio ${tailRatio}x, ` +
    `${formatBytes(activeFn.selfHeapBytes)} heap (${activeFn.allocsPerOp} allocs/op), and ` +
    `${activeFn.estimatedBigO} time complexity.`;

  const cpuAndAlgorithmicDiagnosis = hasBigORisk
    ? `Asymptotic ${activeFn.estimatedBigO} complexity dominates CPU scaling at N=${report.inputScaleN.toLocaleString()}. ` +
      `Cyclomatic complexity is ${activeFn.cyclomaticComplexity} with ${activeFn.instructionsPerCycle} IPC and ` +
      `${activeFn.branchMispredictRate}% branch mispredictions. ${activeFn.optimizationHint?.explanation ?? ''}`
    : `Execution scales at ${activeFn.estimatedBigO} time and ${activeFn.spaceComplexity} space across ` +
      `${activeFn.calls.toLocaleString()} calls (avg ${formatDurationUs(activeFn.latencyAvgUs)}, p99 ${formatDurationUs(activeFn.latencyP99Us)}). ` +
      `${activeFn.optimizationHint?.explanation ?? ''}`;

  const memoryAndAllocatorDiagnosis =
    `${activeFn.name}() allocates ${formatBytes(activeFn.selfHeapBytes)} total ` +
    `(${formatBytes(activeFn.bytesPerCall)}/call, peak retained ${formatBytes(activeFn.peakRetainedBytes)}) ` +
    `with ${activeFn.allocsPerOp} allocs/op and GC pressure score ${activeFn.gcPressureScore}/100 ` +
    `under ${langMeta.memoryModel}.`;

  const checklist = buildLanguageChecklist(
    activeFn,
    report.language,
    hasTailSpike,
    hasAllocPressure,
    hasBigORisk
  );

  return {
    engine: 'deterministic-local',
    severityScore: boundedScore,
    findings,
    checklist,
    tailRatio,
    executiveSummary,
    cpuAndAlgorithmicDiagnosis,
    memoryAndAllocatorDiagnosis,
    refactoringSteps: checklist,
  };
}

/**
 * Optional local Ollama / OpenAI-compatible BYOK advisor hook.
 * Disabled by default; performs zero network calls unless explicitly enabled by the user.
 */
export async function queryLocalOllamaAdvisor(
  config: LocalOllamaConfig,
  activeFn: FunctionMetric,
  report: ProfileReport,
  sourceLines: string[] = []
): Promise<DeterministicAdviceReport> {
  if (!config.enabled) {
    return generateDeterministicAdvice(activeFn, report, sourceLines);
  }

  const baseline = generateDeterministicAdvice(activeFn, report, sourceLines);
  const endpoint = config.endpoint.replace(/\/+$/, '');
  const snippet = sourceLines
    .slice(Math.max(0, activeFn.startLine - 1), activeFn.endLine)
    .join('\n')
    .slice(0, 1500);

  const prompt = [
    'You are a systems performance engineer. Return ONLY valid JSON with keys:',
    'executiveSummary (string), cpuAndAlgorithmicDiagnosis (string), memoryAndAllocatorDiagnosis (string), refactoringSteps (string[]).',
    `Function: ${activeFn.name} (${activeFn.language})`,
    `Metrics: selfTimeUs=${activeFn.selfTimeUs}, cpuPercent=${activeFn.cpuPercent}%, p50=${activeFn.latencyP50Us}us, p99=${activeFn.latencyP99Us}us, heapBytes=${activeFn.selfHeapBytes}, allocsPerOp=${activeFn.allocsPerOp}, bigO=${activeFn.estimatedBigO}, bottleneck=${activeFn.bottleneckType}`,
    snippet ? `Source:\n${snippet}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey && config.apiKey.trim()) {
    headers['Authorization'] = `Bearer ${config.apiKey.trim()}`;
  }

  const response = await fetch(`${endpoint}/api/generate`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: config.model || DEFAULT_OLLAMA_CONFIG.model,
      prompt,
      stream: false,
      format: 'json',
    }),
  });

  if (!response.ok) {
    throw new Error(`Local Ollama endpoint returned HTTP ${response.status}`);
  }

  const data = (await response.json()) as { response?: string };
  if (!data.response) {
    throw new Error('Local Ollama endpoint returned an empty response.');
  }

  const parsed = JSON.parse(data.response) as Partial<AiBottleneckExplanation>;
  return {
    ...baseline,
    engine: 'ollama-local',
    executiveSummary: parsed.executiveSummary || baseline.executiveSummary,
    cpuAndAlgorithmicDiagnosis:
      parsed.cpuAndAlgorithmicDiagnosis || baseline.cpuAndAlgorithmicDiagnosis,
    memoryAndAllocatorDiagnosis:
      parsed.memoryAndAllocatorDiagnosis || baseline.memoryAndAllocatorDiagnosis,
    refactoringSteps:
      Array.isArray(parsed.refactoringSteps) && parsed.refactoringSteps.length > 0
        ? parsed.refactoringSteps.map(String)
        : baseline.refactoringSteps,
  };
}
