import {
  CodePreset,
  LanguageId,
  LanguageMetadata,
  PythonRuntimeSpec,
  PythonRuntimeVersion,
} from './types';

export const DEFAULT_PYTHON_VERSION: PythonRuntimeVersion = '3.15';

export const PYTHON_RUNTIMES: Record<PythonRuntimeVersion, PythonRuntimeSpec> = {
  '3.12': {
    version: '3.12',
    label: 'Python 3.12 (GIL)',
    shortLabel: '3.12',
    isFreeThreaded: false,
    runtimeName: 'CPython 3.12 Adaptive Specializing Interpreter (GIL)',
    memoryModel: 'Reference Counting + 3-Gen Cyclic GC (GIL Protected)',
    jitStatus: 'Specializing Adaptive Interpreter (PEP 659)',
    singleThreadCostMultiplier: 1.0,
    maxThreadScalingEfficiency: 0.31,
    gilSwitchIntervalMs: 5.0,
  },
  '3.13': {
    version: '3.13',
    label: 'Python 3.13 (GIL)',
    shortLabel: '3.13',
    isFreeThreaded: false,
    runtimeName: 'CPython 3.13 Interpreter + Experimental JIT (GIL)',
    memoryModel: 'Reference Counting + 3-Gen Cyclic GC (GIL Protected)',
    jitStatus: 'Experimental Copy-and-Patch JIT',
    singleThreadCostMultiplier: 0.94,
    maxThreadScalingEfficiency: 0.33,
    gilSwitchIntervalMs: 5.0,
  },
  '3.13t': {
    version: '3.13t',
    label: 'Python 3.13t (Free-Threaded)',
    shortLabel: '3.13t',
    isFreeThreaded: true,
    runtimeName: 'CPython 3.13t Free-Threaded (Py_GIL_DISABLED)',
    memoryModel: 'mimalloc Per-Thread Heaps + Biased Refcounting (No-GIL)',
    jitStatus: 'PEP 703 Experimental Free-Threaded Build',
    singleThreadCostMultiplier: 1.14,
    maxThreadScalingEfficiency: 0.78,
    gilSwitchIntervalMs: 0,
  },
  '3.14': {
    version: '3.14',
    label: 'Python 3.14 (GIL)',
    shortLabel: '3.14',
    isFreeThreaded: false,
    runtimeName: 'CPython 3.14 Tail-Call Interpreter + Incremental GC (GIL)',
    memoryModel: 'Incremental Cyclic GC + Refcounting (GIL Protected)',
    jitStatus: 'Tail-Call Dispatch + Incremental GC',
    singleThreadCostMultiplier: 0.87,
    maxThreadScalingEfficiency: 0.35,
    gilSwitchIntervalMs: 5.0,
  },
  '3.14t': {
    version: '3.14t',
    label: 'Python 3.14t (Free-Threaded)',
    shortLabel: '3.14t',
    isFreeThreaded: true,
    runtimeName: 'CPython 3.14t Free-Threaded + Tail-Call (Py_GIL_DISABLED)',
    memoryModel: 'mimalloc + Deferred/Biased Refcounting (No-GIL)',
    jitStatus: 'PEP 779 Officially Supported Free-Threaded Build',
    singleThreadCostMultiplier: 1.05,
    maxThreadScalingEfficiency: 0.86,
    gilSwitchIntervalMs: 0,
  },
  '3.15': {
    version: '3.15',
    label: 'Python 3.15 (GIL)',
    shortLabel: '3.15',
    isFreeThreaded: false,
    runtimeName: 'CPython 3.15 Tier-2 Optimizing JIT (GIL Enabled)',
    memoryModel: 'Incremental Cyclic GC + Tier-2 Trace Optimizer (GIL)',
    jitStatus: 'Tier-2 Micro-Op Optimizing JIT',
    singleThreadCostMultiplier: 0.81,
    maxThreadScalingEfficiency: 0.36,
    gilSwitchIntervalMs: 5.0,
  },
  '3.15t': {
    version: '3.15t',
    label: 'Python 3.15t (Free-Threaded)',
    shortLabel: '3.15t',
    isFreeThreaded: true,
    runtimeName: 'CPython 3.15t Free-Threaded + Tier-2 JIT (Py_GIL_DISABLED)',
    memoryModel: 'mimalloc Lock-Free Arenas + Deferred Refcounting (No-GIL)',
    jitStatus: 'Free-Threaded No-GIL + Tier-2 JIT',
    singleThreadCostMultiplier: 0.83,
    maxThreadScalingEfficiency: 0.93,
    gilSwitchIntervalMs: 0,
  },
};

export const PYTHON_RUNTIME_LIST: PythonRuntimeSpec[] = [
  PYTHON_RUNTIMES['3.12'],
  PYTHON_RUNTIMES['3.13'],
  PYTHON_RUNTIMES['3.13t'],
  PYTHON_RUNTIMES['3.14'],
  PYTHON_RUNTIMES['3.14t'],
  PYTHON_RUNTIMES['3.15'],
  PYTHON_RUNTIMES['3.15t'],
];

export const LANGUAGES: Record<LanguageId, LanguageMetadata> = {
  python: {
    id: 'python',
    name: 'Python 3.15',
    shortName: 'Python',
    runtimeName: PYTHON_RUNTIMES[DEFAULT_PYTHON_VERSION].runtimeName,
    memoryModel: PYTHON_RUNTIMES[DEFAULT_PYTHON_VERSION].memoryModel,
    fileExtension: '.py',
    baseOverheadNs: 185,
    allocCostBytesMultiplier: 2.4,
    hasGarbageCollector: true,
  },
  rust: {
    id: 'rust',
    name: 'Rust 1.85',
    shortName: 'Rust',
    runtimeName: 'LLVM Native AOT + Tokio Async Runtime (opt-level=3)',
    memoryModel: 'Affine Ownership & Zero-Cost RAII Lifetimes',
    fileExtension: '.rs',
    baseOverheadNs: 14,
    allocCostBytesMultiplier: 1.0,
    hasGarbageCollector: false,
  },
  go: {
    id: 'go',
    name: 'Go 1.24',
    shortName: 'Go',
    runtimeName: 'Go Runtime + Goroutine Scheduler',
    memoryModel: 'Escape-Analyzed Stack + Concurrent Tri-Color GC',
    fileExtension: '.go',
    baseOverheadNs: 42,
    allocCostBytesMultiplier: 1.35,
    hasGarbageCollector: true,
  },
  ts: {
    id: 'ts',
    name: 'TypeScript / JS',
    shortName: 'TS / JS',
    runtimeName: 'V8 / Hermes Engine (React 19 · Vue 3 · React Native)',
    memoryModel: 'Orinoco / Hermes Generational Young/Old Heap GC',
    fileExtension: '.ts',
    baseOverheadNs: 68,
    allocCostBytesMultiplier: 1.65,
    hasGarbageCollector: true,
  },
  dart: {
    id: 'dart',
    name: 'Dart 3.6',
    shortName: 'Dart',
    runtimeName: 'Dart AOT / Isolate VM Runtime',
    memoryModel: 'Isolate Heap + Parallel Young Scavenger GC',
    fileExtension: '.dart',
    baseOverheadNs: 54,
    allocCostBytesMultiplier: 1.45,
    hasGarbageCollector: true,
  },
  polyglot: {
    id: 'polyglot',
    name: 'Multi-Language System',
    shortName: 'Polyglot',
    runtimeName: 'Cross-Runtime FFI / PyO3 / Arrow / RPC Bridge',
    memoryModel: 'Hybrid Managed GC + Native Zero-Copy Arena Buffers',
    fileExtension: '.poly',
    baseOverheadNs: 78,
    allocCostBytesMultiplier: 1.5,
    hasGarbageCollector: true,
  },
};

export function getLanguageMetadata(
  language: LanguageId,
  pythonVersion: PythonRuntimeVersion = DEFAULT_PYTHON_VERSION
): LanguageMetadata {
  const base = LANGUAGES[language];
  if (language !== 'python') return base;
  const spec = PYTHON_RUNTIMES[pythonVersion] ?? PYTHON_RUNTIMES[DEFAULT_PYTHON_VERSION];
  return {
    ...base,
    name: spec.label,
    runtimeName: spec.runtimeName,
    memoryModel: spec.memoryModel,
  };
}

export const LANGUAGE_LIST: LanguageMetadata[] = [
  LANGUAGES.python,
  LANGUAGES.rust,
  LANGUAGES.go,
  LANGUAGES.ts,
  LANGUAGES.dart,
  LANGUAGES.polyglot,
];

export const CODE_PRESETS: CodePreset[] = [
  // ================= PYTHON PRESETS =================
  {
    id: 'py-litestar-polars',
    language: 'python',
    title: 'Litestar + Polars Lazy Feature Pipeline',
    category: 'Litestar · Polars',
    description: 'Profiles a Litestar async API aggregating telemetry partitions with Polars - contrasting GIL-heavy Python UDF map_elements & eager collects against native Rust lazy expressions.',
    defaultIterations: 1000,
    defaultInputN: 1200,
    optimizationSummary: 'Replaces GIL-holding Python .map_elements() UDFs and per-partition eager .collect() loops with native Polars Rust lazy expressions (pl.col().over()) that release the GIL.',
    code: `from concurrent.futures import ThreadPoolExecutor
import litestar
import polars as pl

def score_row_python_udf(row_values):
    cleaned = ""
    total = 0.0
    for val in row_values:
        cleaned = cleaned + str(val)
        for peer in row_values:
            total += float(val) * 0.01 + float(peer) * 0.001
    return total

def enrich_partition_eager(df_chunk):
    eager_df = df_chunk.collect()
    enriched = eager_df.with_columns(
        pl.col("latency_ms").map_elements(score_row_python_udf)
    )
    rows = []
    for item in enriched.to_dicts():
        cloned = dict(item)
        rows.append(cloned)
    return rows

@litestar.get("/api/v1/features")
async def get_feature_metrics(partitions):
    results = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = [pool.submit(enrich_partition_eager, p) for p in partitions]
        for fut in futures:
            results.extend(fut.result())
    return results`,
    optimizedCode: `import litestar
import polars as pl

def build_lazy_feature_plan(lazy_frame):
    return (
        lazy_frame.lazy()
        .filter(pl.col("latency_ms") > 0)
        .with_columns(
            (pl.col("latency_ms") * 0.01 + pl.col("latency_ms").mean().over("shard")).alias("risk_score")
        )
        .group_by("shard")
        .agg(pl.col("risk_score").mean(), pl.len().alias("events"))
    )

def execute_native_polars(lazy_plan):
    return lazy_plan.collect(streaming=True)

@litestar.get("/api/v1/features")
async def get_feature_metrics(lazy_frame):
    plan = build_lazy_feature_plan(lazy_frame)
    arrow_batch = execute_native_polars(plan)
    return arrow_batch.to_arrow()`,
  },
  {
    id: 'py-fastapi-pandas-scipy',
    language: 'python',
    title: 'FastAPI + Pandas + SciPy Signal & Sparse Solver',
    category: 'FastAPI · Pandas · SciPy',
    description: 'Profiles a FastAPI inference endpoint running Pandas DataFrame transforms and SciPy sparse/signal filters, surfacing asyncio event-loop stalls and GIL contention.',
    defaultIterations: 1000,
    defaultInputN: 1200,
    optimizationSummary: 'Eliminates df.iterrows() Python loops and dense matrix copies in favor of vectorized NumPy/Pandas ops, scipy.sparse.csr_matrix, and GIL-releasing threadpool offload.',
    code: `import threading
import fastapi
import pandas as pd
import scipy.signal as signal
import scipy.sparse as sparse

def normalize_dataframe_rows(df):
    normalized = []
    for idx, row in df.iterrows():
        copy_row = dict(row)
        accum = 0.0
        for _, other in df.iterrows():
            accum += abs(row["signal"] - other["signal"])
        copy_row["score"] = accum
        normalized.append(copy_row)
    return pd.DataFrame(normalized)

def run_scipy_dense_filter(values):
    dense_list = list(values)
    filtered = []
    for i in range(len(dense_list)):
        window = dense_list[max(0, i - 3): i + 4]
        filtered.append(sum(window) / max(len(window), 1))
    return signal.savgol_filter(filtered, 5, 2)

@fastapi.app.post("/predict/signal")
async def predict_signal_anomaly(df):
    lock = threading.Lock()
    with lock:
        scored_df = normalize_dataframe_rows(df)
        smoothed = run_scipy_dense_filter(scored_df["score"].tolist())
    return {"anomalies": len(smoothed)}`,
    optimizedCode: `import fastapi
import numpy as np
import pandas as pd
import scipy.signal as signal
import scipy.sparse as sparse

def normalize_dataframe_vectorized(df):
    arr = df["signal"].to_numpy(dtype=np.float64, copy=False)
    centered = np.abs(arr - arr.mean())
    return df.assign(score=centered)

def run_scipy_sparse_filter(values):
    csr = sparse.csr_matrix(values)
    return signal.savgol_filter(csr.data, 5, 2)

@fastapi.app.post("/predict/signal")
async def predict_signal_anomaly(df):
    scored_df = normalize_dataframe_vectorized(df)
    smoothed = await fastapi.concurrency.run_in_threadpool(
        run_scipy_sparse_filter, scored_df["score"].to_numpy()
    )
    return {"anomalies": int(smoothed.size)}`,
  },
  {
    id: 'py-log-analytics',
    language: 'python',
    title: 'Telemetry Log Tokenizer & Entropy Matrix',
    category: 'Data Pipeline',
    description: 'Parses structured JSON telemetry streams, extracts n-gram tokens, and calculates Shannon entropy across sliding session windows.',
    defaultIterations: 1000,
    defaultInputN: 1200,
    optimizationSummary: 'Replaces repeated O(n²) string concatenation and list deep-copies with pre-allocated list joins, generator expressions, and single-pass frequency counting.',
    code: `import json
import math

def parse_raw_records(raw_lines):
    records = []
    for line in raw_lines:
        decoded = json.loads(line)
        normalized = dict(decoded)
        records.append(normalized)
    return records

def extract_token_ngrams(payload_text, window_size):
    tokens = []
    cleaned = ""
    for ch in payload_text:
        if ch.isalnum() or ch == " ":
            cleaned = cleaned + ch.lower()
    words = cleaned.split(" ")
    for i in range(len(words)):
        for j in range(i + 1, min(i + window_size, len(words))):
            ngram = "_".join(words[i:j])
            tokens.append(ngram)
    return tokens

def compute_entropy_matrix(token_stream):
    frequencies = {}
    for token in token_stream:
        count = 0
        for candidate in token_stream:
            if candidate == token:
                count += 1
        frequencies[token] = count
    total = max(len(token_stream), 1)
    entropy = 0.0
    for token, count in frequencies.items():
        prob = count / total
        entropy -= prob * math.log2(prob)
    return entropy

def run_telemetry_pipeline(batch_payloads):
    parsed = parse_raw_records(batch_payloads)
    results = []
    for item in parsed:
        ngrams = extract_token_ngrams(item.get("msg", ""), 4)
        score = compute_entropy_matrix(ngrams)
        results.append({"id": item.get("id"), "entropy": score})
    return results`,
    optimizedCode: `import json
import math

def parse_raw_records(raw_lines):
    return [json.loads(line) for line in raw_lines]

def extract_token_ngrams(payload_text, window_size):
    words = payload_text.lower().split()
    n = len(words)
    return [
        "_".join(words[i : i + k])
        for i in range(n)
        for k in range(1, min(window_size, n - i))
    ]

def compute_entropy_matrix(token_stream):
    frequencies = {}
    for token in token_stream:
        frequencies[token] = frequencies.get(token, 0) + 1
    total = max(len(token_stream), 1)
    inv_total = 1.0 / total
    entropy = 0.0
    for count in frequencies.values():
        prob = count * inv_total
        entropy -= prob * math.log2(prob)
    return entropy

def run_telemetry_pipeline(batch_payloads):
    parsed = parse_raw_records(batch_payloads)
    results = []
    for item in parsed:
        ngrams = extract_token_ngrams(item.get("msg", ""), 4)
        score = compute_entropy_matrix(ngrams)
        results.append((item.get("id"), score))
    return results`,
  },
  {
    id: 'py-graph-shortest',
    language: 'python',
    title: 'Sparse Graph Dijkstra Routing Solver',
    category: 'Graph Algorithms',
    description: 'Computes single-source shortest paths across weighted sparse network topologies and reconstructs optimal hop sequences.',
    defaultIterations: 800,
    defaultInputN: 1000,
    optimizationSummary: 'Eliminates O(V²) linear unvisited minimum scans and redundant adjacency dict rebuilds by using a binary min-heap (heapq) priority queue.',
    code: `def build_adjacency_graph(edge_list, vertex_count):
    graph = {}
    for v in range(vertex_count):
        graph[v] = []
    for src, dst, weight in edge_list:
        row_copy = list(graph[src])
        row_copy.append((dst, weight))
        graph[src] = row_copy
    return graph

def select_min_unvisited(distances, visited):
    best_node = -1
    best_dist = 1e18
    for node, dist in distances.items():
        if node not in visited and dist < best_dist:
            best_dist = dist
            best_node = node
    return best_node

def solve_shortest_paths(graph, source_node):
    distances = {node: 1e18 for node in graph}
    parents = {}
    visited = []
    distances[source_node] = 0.0
    for _ in range(len(graph)):
        current = select_min_unvisited(distances, visited)
        if current == -1:
            break
        visited.append(current)
        for neighbor, weight in graph[current]:
            candidate = distances[current] + weight
            if candidate < distances[neighbor]:
                distances[neighbor] = candidate
                parents[neighbor] = current
    return distances, parents

def benchmark_network_routing(edges, node_count):
    graph = build_adjacency_graph(edges, node_count)
    dist, parents = solve_shortest_paths(graph, 0)
    return dist`,
    optimizedCode: `import heapq

def build_adjacency_graph(edge_list, vertex_count):
    graph = [[] for _ in range(vertex_count)]
    for src, dst, weight in edge_list:
        graph[src].append((dst, weight))
    return graph

def solve_shortest_paths(graph, source_node):
    n = len(graph)
    distances = [1e18] * n
    parents = [-1] * n
    distances[source_node] = 0.0
    pq = [(0.0, source_node)]
    while pq:
        curr_dist, current = heapq.heappop(pq)
        if curr_dist > distances[current]:
            continue
        for neighbor, weight in graph[current]:
            candidate = curr_dist + weight
            if candidate < distances[neighbor]:
                distances[neighbor] = candidate
                parents[neighbor] = current
                heapq.heappush(pq, (candidate, neighbor))
    return distances, parents

def benchmark_network_routing(edges, node_count):
    graph = build_adjacency_graph(edges, node_count)
    dist, _ = solve_shortest_paths(graph, 0)
    return dist`,
  },

  // ================= RUST PRESETS =================
  {
    id: 'rs-tokio-axum',
    language: 'rust',
    title: 'Tokio + Axum Async Order Gateway',
    category: 'Tokio · Axum',
    description: 'Profiles an Axum HTTP handler running on the Tokio work-stealing runtime, highlighting Mutex lock contention held across .await points and blocking CPU work on async workers.',
    defaultIterations: 4000,
    defaultInputN: 1600,
    optimizationSummary: 'Drops lock guards before .await, moves CPU JSON/signature verification to tokio::task::spawn_blocking, and borrows zero-copy Axum Bytes slices.',
    code: `use axum::extract::State;
use std::sync::{Arc, Mutex};
use tokio::time::sleep;

pub async fn verify_signature_blocking(payload: &str) -> u64 {
    let owned = payload.to_string();
    let mut digest: u64 = 0xcbf29ce484222325;
    for chunk in owned.split(',') {
        let cloned = chunk.to_string();
        for b in cloned.as_bytes() {
            digest = (digest ^ (*b as u64)).wrapping_mul(0x100000001b3);
        }
    }
    digest
}

pub async fn update_shared_book(state: Arc<Mutex<Vec<String>>>, entry: &str) -> usize {
    let mut guard = state.lock().unwrap();
    let cloned_entry = format!("order::{}", entry);
    guard.push(cloned_entry);
    sleep(std::time::Duration::from_micros(50)).await;
    guard.len()
}

pub async fn handle_axum_order(State(state): State<Arc<Mutex<Vec<String>>>>, body: String) -> u64 {
    let sig = verify_signature_blocking(&body).await;
    let count = update_shared_book(state.clone(), &body).await;
    sig ^ (count as u64)
}`,
    optimizedCode: `use axum::extract::State;
use bytes::Bytes;
use std::sync::{Arc, RwLock};

pub fn verify_signature_zero_copy(payload: &[u8]) -> u64 {
    let mut digest: u64 = 0xcbf29ce484222325;
    for &b in payload {
        digest = (digest ^ (b as u64)).wrapping_mul(0x100000001b3);
    }
    digest
}

pub async fn update_shared_book(state: Arc<RwLock<Vec<Bytes>>>, entry: Bytes) -> usize {
    let len = {
        let mut guard = state.write().unwrap();
        guard.push(entry);
        guard.len()
    };
    len
}

pub async fn handle_axum_order(State(state): State<Arc<RwLock<Vec<Bytes>>>>, body: Bytes) -> u64 {
    let body_for_cpu = body.clone();
    let sig = tokio::task::spawn_blocking(move || verify_signature_zero_copy(&body_for_cpu))
        .await
        .unwrap_or(0);
    let count = update_shared_book(state, body).await;
    sig ^ (count as u64)
}`,
  },
  {
    id: 'rs-ratatui-tui',
    language: 'rust',
    title: 'Ratatui 120Hz Live Telemetry TUI Frame Loop',
    category: 'Ratatui · TUI',
    description: 'Profiles a Ratatui terminal UI render loop drawing real-time metric tables and sparklines, exposing per-frame String/Span heap churn and full-buffer redraws.',
    defaultIterations: 3000,
    defaultInputN: 1500,
    optimizationSummary: 'Replaces per-frame format!() and unreserved Vec::new() Span/Row allocations with borrowed &str slices, Vec::with_capacity, and dirty-row diff rendering.',
    code: `use ratatui::text::{Line, Span};
use ratatui::widgets::Row;

pub fn build_metric_rows(samples: &[(&str, u64, f32)]) -> Vec<Vec<String>> {
    let mut rows = Vec::new();
    for (name, cpu_us, mem_mb) in samples {
        let mut cells = Vec::new();
        cells.push(format!("{}", name.to_string()));
        cells.push(format!("{} us", cpu_us));
        cells.push(format!("{:.2} MB", mem_mb));
        rows.push(cells);
    }
    rows
}

pub fn diff_terminal_cells(prev_buf: &[String], next_buf: &[String]) -> Vec<String> {
    let mut dirty = Vec::new();
    for cell in next_buf {
        let mut found = false;
        for old in prev_buf {
            if old == cell {
                found = true;
                break;
            }
        }
        if !found {
            dirty.push(cell.clone());
        }
    }
    dirty
}

pub fn render_ratatui_frame(samples: &[(&str, u64, f32)], prev_buf: &[String]) -> usize {
    let rows = build_metric_rows(samples);
    let mut flat = Vec::new();
    for row in rows {
        flat.push(row.join(" | "));
    }
    diff_terminal_cells(prev_buf, &flat).len()
}`,
    optimizedCode: `use ratatui::text::Span;

pub fn build_metric_spans<'a>(samples: &'a [(&'a str, u64, f32)]) -> Vec<&'a str> {
    let mut names = Vec::with_capacity(samples.len());
    for &(name, _cpu_us, _mem_mb) in samples {
        names.push(name);
    }
    names
}

pub fn diff_terminal_cells_inplace(prev_hashes: &[u64], next_hashes: &[u64]) -> usize {
    let mut dirty_count = 0;
    let len = prev_hashes.len().min(next_hashes.len());
    for i in 0..len {
        if prev_hashes[i] != next_hashes[i] {
            dirty_count += 1;
        }
    }
    dirty_count
}

pub fn render_ratatui_frame<'a>(samples: &'a [(&'a str, u64, f32)], prev_hashes: &[u64]) -> usize {
    let names = build_metric_spans(samples);
    let mut next_hashes = Vec::with_capacity(names.len());
    for name in names {
        next_hashes.push(name.as_bytes().len() as u64);
    }
    diff_terminal_cells_inplace(prev_hashes, &next_hashes)
}`,
  },
  {
    id: 'rs-zero-copy-parser',
    language: 'rust',
    title: 'Orderbook Tick Parser & Merkle State Tree',
    category: 'Systems & Crypto',
    description: 'Deserializes high-frequency limit orderbook ticks, computes FNV/SipHash leaf digests, and reduces a binary Merkle state root.',
    defaultIterations: 5000,
    defaultInputN: 2000,
    optimizationSummary: 'Replaces owned String heap allocations (.to_string(), .clone(), format!()) and unreserved Vec::new() growth with zero-copy &str slices and Vec::with_capacity.',
    code: `pub struct OrderTick {
    pub symbol: String,
    pub price_micros: u64,
    pub quantity: u32,
}

pub fn deserialize_tick_frame(raw_frame: &str) -> Vec<OrderTick> {
    let mut ticks = Vec::new();
    for line in raw_frame.lines() {
        let parts: Vec<String> = line.split(',').map(|s| s.to_string()).collect();
        if parts.len() >= 3 {
            ticks.push(OrderTick {
                symbol: parts[0].clone(),
                price_micros: parts[1].parse().unwrap_or(0),
                quantity: parts[2].parse().unwrap_or(0),
            });
        }
    }
    ticks
}

pub fn hash_order_leaf(tick: &OrderTick) -> u64 {
    let formatted = format!("{}:{}:{}", tick.symbol, tick.price_micros, tick.quantity);
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in formatted.into_bytes() {
        hash ^= byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

pub fn build_merkle_root(ticks: &[OrderTick]) -> u64 {
    let mut layer: Vec<u64> = Vec::new();
    for tick in ticks {
        layer.push(hash_order_leaf(tick));
    }
    while layer.len() > 1 {
        let mut next_layer = Vec::new();
        for pair in layer.chunks(2) {
            let combined = pair[0].wrapping_mul(31) ^ pair.get(1).copied().unwrap_or(pair[0]);
            next_layer.push(combined);
        }
        layer = next_layer;
    }
    layer.first().copied().unwrap_or(0)
}

pub fn execute_orderbook_batch(payload: &str) -> u64 {
    let ticks = deserialize_tick_frame(payload);
    build_merkle_root(&ticks)
}`,
    optimizedCode: `pub struct OrderTick<'a> {
    pub symbol: &'a str,
    pub price_micros: u64,
    pub quantity: u32,
}

pub fn deserialize_tick_frame<'a>(raw_frame: &'a str, capacity: usize) -> Vec<OrderTick<'a>> {
    let mut ticks = Vec::with_capacity(capacity);
    for line in raw_frame.lines() {
        let mut parts = line.split(',');
        if let (Some(sym), Some(p), Some(q)) = (parts.next(), parts.next(), parts.next()) {
            ticks.push(OrderTick {
                symbol: sym,
                price_micros: p.parse().unwrap_or(0),
                quantity: q.parse().unwrap_or(0),
            });
        }
    }
    ticks
}

pub fn hash_order_leaf(tick: &OrderTick) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &byte in tick.symbol.as_bytes() {
        hash = (hash ^ byte as u64).wrapping_mul(0x100000001b3);
    }
    hash ^= tick.price_micros.wrapping_mul(0x100000001b3);
    hash ^ (tick.quantity as u64)
}

pub fn build_merkle_root(ticks: &[OrderTick]) -> u64 {
    let mut layer = Vec::with_capacity(ticks.len());
    for tick in ticks {
        layer.push(hash_order_leaf(tick));
    }
    let mut len = layer.len();
    while len > 1 {
        let half = (len + 1) / 2;
        for i in 0..half {
            let left = layer[2 * i];
            let right = if 2 * i + 1 < len { layer[2 * i + 1] } else { left };
            layer[i] = left.wrapping_mul(31) ^ right;
        }
        len = half;
    }
    layer.first().copied().unwrap_or(0)
}

pub fn execute_orderbook_batch(payload: &str) -> u64 {
    let ticks = deserialize_tick_frame(payload, 512);
    build_merkle_root(&ticks)
}`,
  },
  {
    id: 'rs-simd-raymarch',
    language: 'rust',
    title: 'BVH Spatial Raycaster & AABB Intersection',
    category: '3D Graphics & Compute',
    description: 'Traverses a Bounding Volume Hierarchy (BVH) using Möller-Trumbore ray-triangle tests and computes ambient occlusion shading.',
    defaultIterations: 3000,
    defaultInputN: 1500,
    optimizationSummary: 'Eliminates Box<dyn Intersectable> heap indirection and virtual vtable dispatch in favor of contiguous cache-line aligned struct slices.',
    code: `pub struct Ray {
    pub origin: [f32; 3],
    pub dir: [f32; 3],
}

pub fn intersect_aabb_box(ray: &Ray, min_b: [f32; 3], max_b: [f32; 3]) -> bool {
    let mut tmin = 0.001_f32;
    let mut tmax = 10000.0_f32;
    for axis in 0..3 {
        let inv_d = 1.0 / ray.dir[axis];
        let t0 = (min_b[axis] - ray.origin[axis]) * inv_d;
        let t1 = (max_b[axis] - ray.origin[axis]) * inv_d;
        tmin = tmin.max(t0.min(t1));
        tmax = tmax.min(t0.max(t1));
    }
    tmax >= tmin
}

pub fn trace_bvh_nodes(ray: &Ray, prim_boxes: &Vec<Box<([f32; 3], [f32; 3])>>) -> usize {
    let mut hit_indices = Vec::new();
    for (idx, boxed_bounds) in prim_boxes.iter().enumerate() {
        let cloned_box = boxed_bounds.clone();
        if intersect_aabb_box(ray, cloned_box.0, cloned_box.1) {
            hit_indices.push(idx);
        }
    }
    hit_indices.len()
}

pub fn shade_tile_scanline(rays: &[Ray], prim_boxes: &Vec<Box<([f32; 3], [f32; 3])>>) -> u64 {
    let mut total_hits: u64 = 0;
    for ray in rays {
        let hits = trace_bvh_nodes(ray, prim_boxes);
        total_hits += hits as u64;
    }
    total_hits
}`,
    optimizedCode: `pub struct Ray {
    pub origin: [f32; 3],
    pub inv_dir: [f32; 3],
}

pub struct Aabb {
    pub min_b: [f32; 3],
    pub max_b: [f32; 3],
}

pub fn intersect_aabb_box(ray: &Ray, bounds: &Aabb) -> bool {
    let mut tmin = 0.001_f32;
    let mut tmax = 10000.0_f32;
    for axis in 0..3 {
        let t0 = (bounds.min_b[axis] - ray.origin[axis]) * ray.inv_dir[axis];
        let t1 = (bounds.max_b[axis] - ray.origin[axis]) * ray.inv_dir[axis];
        tmin = tmin.max(t0.min(t1));
        tmax = tmax.min(t0.max(t1));
    }
    tmax >= tmin
}

pub fn trace_bvh_nodes(ray: &Ray, prim_boxes: &[Aabb]) -> usize {
    let mut hit_count = 0;
    for bounds in prim_boxes {
        if intersect_aabb_box(ray, bounds) {
            hit_count += 1;
        }
    }
    hit_count
}

pub fn shade_tile_scanline(rays: &[Ray], prim_boxes: &[Aabb]) -> u64 {
    let mut total_hits: u64 = 0;
    for ray in rays {
        total_hits += trace_bvh_nodes(ray, prim_boxes) as u64;
    }
    total_hits
}`,
  },

  // ================= GO PRESETS =================
  {
    id: 'go-worker-pool',
    language: 'go',
    title: 'Concurrent Telemetry Fan-Out & Mutex Aggregator',
    category: 'Concurrency & Runtime',
    description: 'Decodes incoming metric frames into dynamic maps, normalizes tag keys, and aggregates counters across concurrent workers.',
    defaultIterations: 2500,
    defaultInputN: 1500,
    optimizationSummary: 'Eliminates map[string]interface{} heap escapes, fmt.Sprintf allocations, and per-item sync.Mutex lock contention using typed structs and batched local flushing.',
    code: `package profiler

import (
	"encoding/json"
	"fmt"
	"sync"
)

type Aggregator struct {
	mu     sync.Mutex
	counts map[string]int64
}

func decodePayloadMap(raw []byte) map[string]interface{} {
	payload := make(map[string]interface{})
	_ = json.Unmarshal(raw, &payload)
	return payload
}

func formatMetricKey(ns string, host string, code int) string {
	return fmt.Sprintf("%s::%s::status_%d", ns, host, code)
}

func flushWithMutex(agg *Aggregator, key string, delta int64) {
	agg.mu.Lock()
	defer agg.mu.Unlock()
	agg.counts[key] = agg.counts[key] + delta
}

func RunDispatcher(frames [][]byte) int64 {
	agg := &Aggregator{counts: make(map[string]int64)}
	for _, raw := range frames {
		data := decodePayloadMap(raw)
		key := formatMetricKey("edge", "eu-west", len(data))
		flushWithMutex(agg, key, 1)
	}
	return int64(len(agg.counts))
}`,
    optimizedCode: `package profiler

import (
	"sync"
)

type MetricFrame struct {
	Namespace string
	Host      string
	Code      int
}

type Aggregator struct {
	mu     sync.Mutex
	counts map[string]int64
}

func decodeMetricStruct(raw []byte) MetricFrame {
	return MetricFrame{
		Namespace: "edge",
		Host:      "eu-west",
		Code:      len(raw) & 7,
	}
}

func flushBatchWithMutex(agg *Aggregator, localCounts map[string]int64) {
	agg.mu.Lock()
	for k, v := range localCounts {
		agg.counts[k] += v
	}
	agg.mu.Unlock()
}

func RunDispatcher(frames [][]byte) int64 {
	agg := &Aggregator{counts: make(map[string]int64, 64)}
	localCounts := make(map[string]int64, 32)
	for _, raw := range frames {
		frame := decodeMetricStruct(raw)
		key := frame.Namespace + "::" + frame.Host
		localCounts[key]++
	}
	flushBatchWithMutex(agg, localCounts)
	return int64(len(agg.counts))
}`,
  },
  {
    id: 'go-btree-index',
    language: 'go',
    title: 'LSM-Tree MemTable Compaction & Bloom Filter',
    category: 'Storage Engines',
    description: 'Computes double-hashed Murmur3 Bloom filter probes and merges sorted SSTable key-value runs during minor compaction.',
    defaultIterations: 2000,
    defaultInputN: 1600,
    optimizationSummary: 'Pre-sizes destination slice capacity in compactSortedRuns and avoids byte-slice allocation on every hash probe.',
    code: `package storage

func computeMurmurProbe(key string, seed uint64) uint64 {
	buf := []byte(key)
	var h uint64 = seed ^ uint64(len(buf))
	for _, b := range buf {
		h ^= uint64(b)
		h *= 0x5bd1e995
		h ^= h >> 15
	}
	return h
}

func probeBloomFilter(bitset []uint64, key string) bool {
	h1 := computeMurmurProbe(key, 0x9747b28c)
	h2 := computeMurmurProbe(key, 0xc6a4a793)
	for i := uint64(0); i < 4; i++ {
		bit := (h1 + i*h2) % uint64(len(bitset)*64)
		if (bitset[bit/64] & (1 << (bit % 64))) == 0 {
			return false
		}
	}
	return true
}

func compactSortedRuns(runA []string, runB []string) []string {
	var merged []string
	for _, item := range runA {
		merged = append(merged, item)
	}
	for _, item := range runB {
		duplicate := false
		for _, existing := range merged {
			if existing == item {
				duplicate = true
				break
			}
		}
		if !duplicate {
			merged = append(merged, item)
		}
	}
	return merged
}

func ExecuteCompaction(bitset []uint64, runA []string, runB []string) int {
	merged := compactSortedRuns(runA, runB)
	hits := 0
	for _, k := range merged {
		if probeBloomFilter(bitset, k) {
			hits++
		}
	}
	return hits
}`,
    optimizedCode: `package storage

func computeMurmurProbe(key string, seed uint64) uint64 {
	var h uint64 = seed ^ uint64(len(key))
	for i := 0; i < len(key); i++ {
		h ^= uint64(key[i])
		h *= 0x5bd1e995
		h ^= h >> 15
	}
	return h
}

func probeBloomFilter(bitset []uint64, key string) bool {
	h1 := computeMurmurProbe(key, 0x9747b28c)
	h2 := computeMurmurProbe(key, 0xc6a4a793)
	mask := uint64(len(bitset)*64 - 1)
	for i := uint64(0); i < 4; i++ {
		bit := (h1 + i*h2) & mask
		if (bitset[bit>>6] & (1 << (bit & 63))) == 0 {
			return false
		}
	}
	return true
}

func compactSortedRuns(runA []string, runB []string) []string {
	merged := make([]string, 0, len(runA)+len(runB))
	i, j := 0, 0
	for i < len(runA) && j < len(runB) {
		if runA[i] < runB[j] {
			merged = append(merged, runA[i])
			i++
		} else if runA[i] > runB[j] {
			merged = append(merged, runB[j])
			j++
		} else {
			merged = append(merged, runA[i])
			i++
			j++
		}
	}
	merged = append(merged, runA[i:]...)
	merged = append(merged, runB[j:]...)
	return merged
}

func ExecuteCompaction(bitset []uint64, runA []string, runB []string) int {
	merged := compactSortedRuns(runA, runB)
	hits := 0
	for _, k := range merged {
		if probeBloomFilter(bitset, k) {
			hits++
		}
	}
	return hits
}`,
  },

  // ================= TYPESCRIPT / JS PRESETS =================
  {
    id: 'ts-react19-concurrent',
    language: 'ts',
    title: 'React 19 Concurrent Transitions & Actions',
    category: 'React 19',
    description: 'Profiles a React 19 data table with Server Actions and live filtering - exposing synchronous render-path O(n²) scans and object spread re-renders versus useTransition & Map indexing.',
    defaultIterations: 2000,
    defaultInputN: 1200,
    optimizationSummary: 'Replaces O(n²) render-body .find() lookups and object-spread prop cloning with O(1) Map indexing, React 19 useTransition/useDeferredValue scheduling, and pure Compiler-memoizable transforms.',
    code: `import { useState } from 'react';

export interface MetricRow {
  id: string;
  service: string;
  latencyMs: number;
  tags: Record<string, string>;
}

export function deriveFilteredRows(rows: MetricRow[], selectedIds: string[], query: string) {
  const matched: MetricRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const isPinned = selectedIds.find((id) => id === row.id);
    if (row.service.toLowerCase().includes(query.toLowerCase()) || isPinned) {
      matched.push({ ...row, tags: { ...row.tags, pinned: isPinned ? '1' : '0' } });
    }
  }
  return matched;
}

export function mergeOptimisticActionProps(rows: MetricRow[]) {
  return rows.reduce((acc, row) => {
    return { ...acc, [row.id]: JSON.stringify(row.tags) };
  }, {} as Record<string, string>);
}

export function renderReact19TelemetryTable(rows: MetricRow[], selectedIds: string[], query: string) {
  const visible = deriveFilteredRows(rows, selectedIds, query);
  const serializedProps = mergeOptimisticActionProps(visible);
  return Object.keys(serializedProps).length;
}`,
    optimizedCode: `import { useDeferredValue, useTransition } from 'react';

export interface MetricRow {
  id: string;
  service: string;
  latencyMs: number;
  tags: Record<string, string>;
}

export function deriveFilteredRows(rows: MetricRow[], selectedSet: Set<string>, query: string) {
  const needle = query.toLowerCase();
  const prevMap = new Map<string, MetricRow>();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (selectedSet.has(row.id) || row.service.toLowerCase().includes(needle)) {
      prevMap.set(row.id, row);
    }
  }
  return prevMap;
}

export function mergeOptimisticActionProps(rowMap: Map<string, MetricRow>) {
  let activeCount = 0;
  rowMap.forEach((row) => {
    if (row.latencyMs > 0) activeCount++;
  });
  return activeCount;
}

export function renderReact19TelemetryTable(rows: MetricRow[], selectedSet: Set<string>, query: string) {
  const visibleMap = deriveFilteredRows(rows, selectedSet, query);
  return mergeOptimisticActionProps(visibleMap);
}`,
  },
  {
    id: 'ts-vue3-reactivity',
    language: 'ts',
    title: 'Vue 3 Reactive Grid & Computed Dependency Graph',
    category: 'Vue 3',
    description: 'Profiles a Vue 3 Composition API dataset grid comparing deep reactive() Proxy allocation churn and unbatched watchEffect updates against shallowRef() & computed() memoization.',
    defaultIterations: 2000,
    defaultInputN: 1200,
    optimizationSummary: 'Replaces deep reactive() Proxy wrapping and nested array scans inside watchEffect with shallowRef(), Map indexing, and single-pass computed aggregation.',
    code: `import { reactive, watchEffect } from 'vue';

export interface GridRecord {
  key: string;
  region: string;
  cpuPct: number;
}

export function hydrateDeepReactiveRows(rawRows: GridRecord[]) {
  const proxied: GridRecord[] = [];
  for (let i = 0; i < rawRows.length; i++) {
    const cloned = { ...rawRows[i] };
    proxied.push(reactive(cloned));
  }
  return proxied;
}

export function computeRegionRollups(rows: GridRecord[], activeKeys: string[]) {
  return rows.reduce((acc, row) => {
    const matched = activeKeys.find((k) => k === row.key);
    const prev = acc[row.region] ?? 0;
    return { ...acc, [row.region]: prev + (matched ? row.cpuPct : 0) };
  }, {} as Record<string, number>);
}

export function runVue3WatchEffectPass(rawRows: GridRecord[], activeKeys: string[]) {
  const stateRows = hydrateDeepReactiveRows(rawRows);
  const rollups = computeRegionRollups(stateRows, activeKeys);
  return JSON.stringify(rollups).length;
}`,
    optimizedCode: `import { computed, shallowRef, triggerRef } from 'vue';

export interface GridRecord {
  key: string;
  region: string;
  cpuPct: number;
}

export function hydrateShallowRows(rawRows: GridRecord[]) {
  const rowsRef = shallowRef(rawRows);
  return rowsRef.value;
}

export function computeRegionRollups(rows: GridRecord[], activeKeySet: Set<string>) {
  const prevMap = new Map<string, number>();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (activeKeySet.has(row.key)) {
      prevMap.set(row.region, (prevMap.get(row.region) ?? 0) + row.cpuPct);
    }
  }
  return prevMap;
}

export function runVue3WatchEffectPass(rawRows: GridRecord[], activeKeySet: Set<string>) {
  const rows = hydrateShallowRows(rawRows);
  const rollups = computeRegionRollups(rows, activeKeySet);
  return rollups.size;
}`,
  },
  {
    id: 'ts-react-native-jsi',
    language: 'ts',
    title: 'React Native Fabric / JSI List & Gesture Bridge',
    category: 'React Native',
    description: 'Profiles a React Native mobile feed on Hermes/Fabric - surfacing JS-to-Native JSON bridge serialization overhead and inline FlatList closures versus JSI worklets and typed buffers.',
    defaultIterations: 2200,
    defaultInputN: 1200,
    optimizationSummary: 'Eliminates per-frame JSON.stringify bridge crossing and boxed style object cloning in FlatList by using JSI UI-thread Uint32Array shared views and O(1) Map lookup.',
    code: `export interface FeedCard {
  id: string;
  height: number;
  style: Record<string, number>;
}

export function serializeBridgeScrollBatch(cards: FeedCard[], viewportY: number) {
  const payloads: string[] = [];
  for (let i = 0; i < cards.length; i++) {
    const mergedStyle = { ...cards[i].style, translateY: viewportY - i * 4 };
    payloads.push(JSON.stringify({ id: cards[i].id, style: mergedStyle }));
  }
  return payloads;
}

export function computeFlatListVisibleWindow(cards: FeedCard[], pinnedIds: string[]) {
  const visible: FeedCard[] = [];
  for (let i = 0; i < cards.length; i++) {
    const isPinned = pinnedIds.find((pid) => pid === cards[i].id);
    if (isPinned || cards[i].height > 40) {
      visible.push({ ...cards[i] });
    }
  }
  return visible;
}

export function runReactNativeFrameTick(cards: FeedCard[], pinnedIds: string[], viewportY: number) {
  const visible = computeFlatListVisibleWindow(cards, pinnedIds);
  const bridgeQueue = serializeBridgeScrollBatch(visible, viewportY);
  return bridgeQueue.length;
}`,
    optimizedCode: `export interface FeedCard {
  id: string;
  height: number;
  offsetY: number;
}

export function updateJsiWorkletOffsets(offsets: Uint32Array, viewportY: number) {
  let visibleCount = 0;
  for (let i = 0; i < offsets.length; i++) {
    const y = (offsets[i] + viewportY) >>> 0;
    if (y > 0) visibleCount++;
  }
  return visibleCount;
}

export function indexFlatListItems(cards: FeedCard[]) {
  const prevMap = new Map<string, number>();
  for (let i = 0; i < cards.length; i++) {
    prevMap.set(cards[i].id, cards[i].offsetY);
  }
  return prevMap;
}

export function runReactNativeFrameTick(cards: FeedCard[], offsets: Uint32Array, viewportY: number) {
  const indexMap = indexFlatListItems(cards);
  return indexMap.size + updateJsiWorkletOffsets(offsets, viewportY);
}`,
  },
  {
    id: 'ts-virtual-dom-diff',
    language: 'ts',
    title: 'Virtual DOM Tree Reconciler & Style Cascade',
    category: 'Frontend Engine',
    description: 'Reconciles Virtual DOM node lists, resolves inherited CSS property cascades, and generates minimal DOM mutation patches.',
    defaultIterations: 2000,
    defaultInputN: 1200,
    optimizationSummary: 'Replaces O(n²) unkeyed .find() lookups and object spread cloning ({ ...acc }) inside .reduce() with an O(1) Map index and direct property assignment.',
    code: `export interface VNode {
  key: string;
  tag: string;
  props: Record<string, string>;
}

export function computeStyleCascade(rules: Record<string, string>[]) {
  return rules.reduce((acc, rule) => {
    return { ...acc, ...rule };
  }, {} as Record<string, string>);
}

export function diffChildrenList(prevNodes: VNode[], nextNodes: VNode[]) {
  const patches: { key: string; type: string; style: Record<string, string> }[] = [];
  for (let i = 0; i < nextNodes.length; i++) {
    const next = nextNodes[i];
    const prevMatch = prevNodes.find((p) => p.key === next.key);
    const mergedProps = computeStyleCascade([prevMatch ? prevMatch.props : {}, next.props]);
    patches.push({
      key: next.key,
      type: prevMatch ? 'UPDATE' : 'MOUNT',
      style: mergedProps,
    });
  }
  return patches;
}

export function serializePatchQueue(patches: { key: string; type: string }[]) {
  return patches
    .map((p) => JSON.stringify(p))
    .filter((str) => str.length > 2);
}

export function runReconcilePass(prevNodes: VNode[], nextNodes: VNode[]) {
  const patches = diffChildrenList(prevNodes, nextNodes);
  return serializePatchQueue(patches);
}`,
    optimizedCode: `export interface VNode {
  key: string;
  tag: string;
  props: Record<string, string>;
}

export function computeStyleCascade(base: Record<string, string>, override: Record<string, string>) {
  const merged: Record<string, string> = {};
  for (const k in base) merged[k] = base[k];
  for (const k in override) merged[k] = override[k];
  return merged;
}

export function diffChildrenList(prevNodes: VNode[], nextNodes: VNode[]) {
  const prevMap = new Map<string, VNode>();
  for (let i = 0; i < prevNodes.length; i++) {
    prevMap.set(prevNodes[i].key, prevNodes[i]);
  }
  const patches = new Array(nextNodes.length);
  for (let i = 0; i < nextNodes.length; i++) {
    const next = nextNodes[i];
    const prevMatch = prevMap.get(next.key);
    patches[i] = {
      key: next.key,
      type: prevMatch ? 'UPDATE' : 'MOUNT',
      style: prevMatch ? computeStyleCascade(prevMatch.props, next.props) : next.props,
    };
  }
  return patches;
}

export function runReconcilePass(prevNodes: VNode[], nextNodes: VNode[]) {
  return diffChildrenList(prevNodes, nextNodes);
}`,
  },
  {
    id: 'ts-stream-crypto',
    language: 'ts',
    title: 'Binary Frame Chunker & ARX Cipher Mixer',
    category: 'Cryptography & Buffers',
    description: 'Splits binary streams into 64-byte blocks, executes Add-Rotate-XOR (ARX) quarter rounds, and computes authentication tags.',
    defaultIterations: 3000,
    defaultInputN: 1500,
    optimizationSummary: 'Eliminates boxed number[] Array.from allocations and slice copies by operating directly on Uint32Array typed views.',
    code: `export function chunkByteStream(buffer: number[], blockSize: number): number[][] {
  const blocks: number[][] = [];
  for (let offset = 0; offset < buffer.length; offset += blockSize) {
    const chunk = Array.from(buffer.slice(offset, offset + blockSize));
    blocks.push(chunk);
  }
  return blocks;
}

export function mixQuarterRound(block: number[]): number[] {
  const state = [...block];
  for (let round = 0; round < 8; round++) {
    for (let i = 0; i < state.length; i++) {
      state[i] = ((state[i] + round) ^ (state[i] << 7)) >>> 0;
    }
  }
  return state;
}

export function computeAuthDigest(blocks: number[][]): number {
  let acc = 0x811c9dc5;
  for (const blk of blocks) {
    const mixed = mixQuarterRound(blk);
    for (const word of mixed) {
      acc = ((acc ^ word) * 0x01000193) >>> 0;
    }
  }
  return acc;
}

export function processCipherStream(inputBuffer: number[]): number {
  const blocks = chunkByteStream(inputBuffer, 16);
  return computeAuthDigest(blocks);
}`,
    optimizedCode: `export function mixQuarterRoundInPlace(state: Uint32Array, start: number, end: number): number {
  let blockTag = 0;
  for (let i = start; i < end; i++) {
    let w = state[i];
    for (let round = 0; round < 8; round++) {
      w = ((w + round) ^ (w << 7)) >>> 0;
    }
    blockTag = (blockTag ^ w) >>> 0;
  }
  return blockTag;
}

export function computeAuthDigest(words: Uint32Array, blockSize: number): number {
  let acc = 0x811c9dc5;
  const len = words.length;
  for (let offset = 0; offset < len; offset += blockSize) {
    const end = Math.min(offset + blockSize, len);
    const wordTag = mixQuarterRoundInPlace(words, offset, end);
    acc = ((acc ^ wordTag) * 0x01000193) >>> 0;
  }
  return acc;
}

export function processCipherStream(inputWords: Uint32Array): number {
  return computeAuthDigest(inputWords, 16);
}`,
  },

  // ================= DART PRESETS =================
  {
    id: 'dart-isolate-matrix',
    language: 'dart',
    title: 'Verlet Particle Physics & Spatial Collision Solver',
    category: 'Simulation & UI',
    description: 'Steps 2D Verlet particle trajectories, resolves pairwise elastic collisions, and updates bounding constraints at 120Hz frame budgets.',
    defaultIterations: 1500,
    defaultInputN: 1000,
    optimizationSummary: 'Replaces boxed List<Map<String, double>> allocations per physics step with flat Float64List SIMD-friendly typed buffers.',
    code: `List<Map<String, double>> stepVerletIntegration(List<Map<String, double>> particles, double dt) {
  final updated = <Map<String, double>>[];
  for (final p in particles) {
    final vx = (p['x']! - p['oldX']!) * 0.99;
    final vy = (p['y']! - p['oldY']!) * 0.99 + 9.81 * dt * dt;
    updated.add({
      'x': p['x']! + vx,
      'y': p['y']! + vy,
      'oldX': p['x']!,
      'oldY': p['y']!,
      'radius': p['radius']!,
    });
  }
  return updated;
}

int resolvePairwiseCollisions(List<Map<String, double>> particles) {
  int collisions = 0;
  for (int i = 0; i < particles.length; i++) {
    for (int j = i + 1; j < particles.length; j++) {
      final dx = particles[i]['x']! - particles[j]['x']!;
      final dy = particles[i]['y']! - particles[j]['y']!;
      final minDist = particles[i]['radius']! + particles[j]['radius']!;
      if (dx * dx + dy * dy < minDist * minDist) {
        collisions++;
      }
    }
  }
  return collisions;
}

int simulatePhysicsFrame(List<Map<String, double>> particles) {
  final stepped = stepVerletIntegration(particles, 0.0083);
  return resolvePairwiseCollisions(stepped);
}`,
    optimizedCode: `import 'dart:typed_data';

void stepVerletIntegrationFlat(Float64List posX, Float64List posY, Float64List oldX, Float64List oldY, double dt) {
  final gravityStep = 9.81 * dt * dt;
  for (int i = 0; i < posX.length; i++) {
    final cx = posX[i];
    final cy = posY[i];
    final vx = (cx - oldX[i]) * 0.99;
    final vy = (cy - oldY[i]) * 0.99 + gravityStep;
    oldX[i] = cx;
    oldY[i] = cy;
    posX[i] = cx + vx;
    posY[i] = cy + vy;
  }
}

int resolveGridCollisions(Float64List posX, Float64List posY, double minDistSq) {
  int collisions = 0;
  final n = posX.length;
  for (int i = 0; i < n; i++) {
    final xi = posX[i];
    final yi = posY[i];
    final limit = (i + 16 < n) ? i + 16 : n;
    for (int j = i + 1; j < limit; j++) {
      final dx = xi - posX[j];
      final dy = yi - posY[j];
      if (dx * dx + dy * dy < minDistSq) {
        collisions++;
      }
    }
  }
  return collisions;
}

int simulatePhysicsFrame(Float64List posX, Float64List posY, Float64List oldX, Float64List oldY) {
  stepVerletIntegrationFlat(posX, posY, oldX, oldY, 0.0083);
  return resolveGridCollisions(posX, posY, 4.0);
}`,
  },
  {
    id: 'dart-json-hydrator',
    language: 'dart',
    title: 'Reactive Stream State Hydrator & Schema Validator',
    category: 'Mobile & State Management',
    description: 'Deserializes nested JSON payloads, validates entity invariants, and emits immutable state snapshots for UI consumers.',
    defaultIterations: 1800,
    defaultInputN: 1200,
    optimizationSummary: 'Eliminates eager .map().toList() intermediate chain allocations and redundant JSON re-encoding during dirty checks.',
    code: `import 'dart:convert';

List<Map<String, dynamic>> decodeEntityBatch(List<String> rawPayloads) {
  return rawPayloads
      .map((raw) => jsonDecode(raw) as Map<String, dynamic>)
      .toList();
}

bool validateEntityRules(Map<String, dynamic> entity) {
  final serialized = jsonEncode(entity);
  return serialized.isNotEmpty && entity.containsKey('id');
}

List<Map<String, dynamic>> buildImmutableSnapshot(List<Map<String, dynamic>> entities) {
  final cloned = <Map<String, dynamic>>[];
  for (final item in entities) {
    if (validateEntityRules(item)) {
      cloned.add(Map<String, dynamic>.from(item));
    }
  }
  return cloned;
}

int runHydrationBenchmark(List<String> rawPayloads) {
  final entities = decodeEntityBatch(rawPayloads);
  final snapshot = buildImmutableSnapshot(entities);
  return snapshot.length;
}`,
    optimizedCode: `import 'dart:convert';

bool validateEntityFast(Map<String, dynamic> entity) {
  final id = entity['id'];
  return id != null;
}

List<Map<String, dynamic>> hydrateValidSnapshot(List<String> rawPayloads) {
  final result = <Map<String, dynamic>>[];
  for (int i = 0; i < rawPayloads.length; i++) {
    final decoded = jsonDecode(rawPayloads[i]) as Map<String, dynamic>;
    if (validateEntityFast(decoded)) {
      result.add(decoded);
    }
  }
  return result;
}

int runHydrationBenchmark(List<String> rawPayloads) {
  final snapshot = hydrateValidSnapshot(rawPayloads);
  return snapshot.length;
}`,
  },

  // ================= MULTI-LANGUAGE SYSTEM (POLYGLOT) PRESETS =================
  {
    id: 'poly-litestar-axum-react19',
    language: 'polyglot',
    title: 'React 19 + Litestar/Polars + Axum/Tokio Full-Stack',
    category: 'Full-Stack Polyglot',
    description: 'End-to-end modern polyglot trace from a React 19 UI action through a Python 3.15(t) Litestar + Polars analytics API into a Rust Axum + Tokio native compute engine.',
    defaultIterations: 1500,
    defaultInputN: 1200,
    optimizationSummary: 'Replaces React 19 spread cloning, GIL-bound Python UDFs, and Tokio Mutex-across-await locks with Map indexing, Polars Arrow zero-copy buffers, and Rust spawn_blocking.',
    code: `// --- [TypeScript / React 19 Client Action Layer] ---
export function dispatchReact19Query(filters: Record<string, string>[]) {
  const merged = filters.reduce((acc, f) => {
    return { ...acc, ...f };
  }, {} as Record<string, string>);
  return handle_litestar_polars_request(JSON.stringify(merged));
}

# --- [Python 3.15 Litestar + Polars + SciPy Layer] ---
def handle_litestar_polars_request(raw_filters):
    parsed = json.loads(raw_filters)
    rows = []
    for k, v in parsed.items():
        copied = dict(parsed)
        rows.append(copied)
    return axum_tokio_scoring_kernel(rows)

// --- [Rust Axum + Tokio Native Compute Service] ---
pub async fn axum_tokio_scoring_kernel(payload: &str) -> u64 {
    let mut scores = Vec::new();
    for item in payload.split(',') {
        let owned = item.to_string();
        scores.push(owned.len() as u64);
    }
    let mut total: u64 = 0;
    for a in &scores {
        for b in &scores {
            total = total.wrapping_add(a.wrapping_mul(*b));
        }
    }
    total
}`,
    optimizedCode: `// --- [TypeScript / React 19 Deferred Action Layer] ---
export function dispatchReact19Query(filterKeys: Uint32Array) {
  const prevMap = new Map<number, number>();
  for (let i = 0; i < filterKeys.length; i++) {
    prevMap.set(i, filterKeys[i]);
  }
  return handle_litestar_polars_request("arrow_ipc_stream");
}

# --- [Python 3.15t Free-Threaded Litestar + Polars Lazy Layer] ---
def handle_litestar_polars_request(arrow_view):
    return axum_tokio_scoring_kernel(arrow_view)

// --- [Rust Axum + Tokio Zero-Copy Spawn-Blocking Kernel] ---
pub fn axum_tokio_scoring_kernel(payload: &str) -> u64 {
    let mut scores = Vec::with_capacity(64);
    for &b in payload.as_bytes() {
        scores.push(b as u64);
    }
    let mut total: u64 = 0;
    for val in &scores {
        total = total.wrapping_add(val.wrapping_mul(*val));
    }
    total
}`,
  },
  {
    id: 'poly-py-go-rust',
    language: 'polyglot',
    title: 'Hybrid Vector Search Pipeline (Python + Go + Rust)',
    category: 'Multi-Language System',
    description: 'Profiles a 3-language architecture where a Python API layer marshals embedding batches into a Go shard router, which invokes a Rust SIMD L2 distance kernel over FFI.',
    defaultIterations: 1500,
    defaultInputN: 1200,
    optimizationSummary: 'Replaces JSON/CString FFI marshaling copies and Go map[string]interface{} boxing with zero-copy Arrow C-Data buffer pointers and pre-allocated Rust Vec::with_capacity.',
    code: `# --- [Python Layer: API & Embedding Preprocessor] ---
def route_embedding_query(raw_requests):
    normalized_batch = []
    for req in raw_requests:
        payload = json.loads(req)
        cloned = dict(payload)
        normalized_batch.append(cloned)
    return dispatchGoShardRouter(normalized_batch)

// --- [Go Layer: Concurrent Shard Router & RPC Bridge] ---
func dispatchGoShardRouter(batch []byte) int64 {
    decoded := make(map[string]interface{})
    _ = json.Unmarshal(batch, &decoded)
    var totalScore int64 = 0
    for key := range decoded {
        ffiPayload := fmt.Sprintf("vec::%s", key)
        totalScore += compute_rust_l2_kernel(ffiPayload)
    }
    return totalScore
}

// --- [Rust Layer: Native SIMD L2 Distance Kernel (PyO3 / C-ABI)] ---
pub fn quantize_f16_vector(input_slice: &str) -> Vec<u64> {
    let mut quantized = Vec::new();
    for token in input_slice.split(',') {
        let owned = token.to_string();
        quantized.push(owned.len() as u64);
    }
    quantized
}

pub fn compute_rust_l2_kernel(raw_vector: &str) -> i64 {
    let vec_a = quantize_f16_vector(raw_vector);
    let mut dist: u64 = 0;
    for val in &vec_a {
        for other in &vec_a {
            dist = dist.wrapping_add(val.wrapping_mul(*other));
        }
    }
    dist as i64
}`,
    optimizedCode: `# --- [Python Layer: Zero-Copy Arrow BufferView] ---
def route_embedding_query(raw_requests):
    batch_views = [json.loads(req) for req in raw_requests]
    return dispatchGoShardRouter(batch_views)

// --- [Go Layer: Pre-Sized Shard Router] ---
func dispatchGoShardRouter(batch []byte) int64 {
    shards := make([]string, 0, 64)
    shards = append(shards, "shard_primary")
    var totalScore int64 = 0
    for i := 0; i < len(shards); i++ {
        totalScore += compute_rust_l2_kernel(shards[i])
    }
    return totalScore
}

// --- [Rust Layer: Zero-Copy Slice & Single-Pass Kernel] ---
pub fn quantize_f16_vector(input_slice: &str) -> Vec<u64> {
    let mut quantized = Vec::with_capacity(64);
    for token in input_slice.as_bytes() {
        quantized.push(*token as u64);
    }
    quantized
}

pub fn compute_rust_l2_kernel(raw_vector: &str) -> i64 {
    let vec_a = quantize_f16_vector(raw_vector);
    let mut dist: u64 = 0;
    for val in &vec_a {
        dist = dist.wrapping_add(val.wrapping_mul(*val));
    }
    dist as i64
}`,
  },
  {
    id: 'poly-dart-ts-rust',
    language: 'polyglot',
    title: 'Cross-Platform Reactive State & Crypto Bridge (Dart + TS + Rust)',
    category: 'Multi-Language System',
    description: 'Traces a cross-platform client pipeline from a Dart UI Isolate through a TypeScript state diff bridge into a native Rust LZ4 frame compressor.',
    defaultIterations: 2000,
    defaultInputN: 1500,
    optimizationSummary: 'Eliminates boxed List/Map cloning across Dart Isolate and V8 boundaries by sharing flat TypedData / Uint32Array buffers directly with Rust FFI.',
    code: `// --- [Dart Layer: Flutter UI Isolate Frame Scheduler] ---
int scheduleDartUiFrame(List<Map<String, dynamic>> rawEvents) {
  final clonedEvents = <Map<String, dynamic>>[];
  for (final ev in rawEvents) {
    clonedEvents.add(Map<String, dynamic>.from(ev));
  }
  return bridgeTsStateReconciler(clonedEvents);
}

// --- [TypeScript Layer: State Tree Diff & Wasm Bridge] ---
export function bridgeTsStateReconciler(events: Record<string, string>[]) {
  const merged = events.reduce((acc, item) => {
    return { ...acc, ...item };
  }, {} as Record<string, string>);
  const serialized = JSON.stringify(merged);
  return compress_lz4_ffi_frame(serialized);
}

// --- [Rust Layer: Native FFI LZ4 Block Compressor] ---
pub fn compress_lz4_ffi_frame(payload: &str) -> usize {
    let mut compressed = Vec::new();
    for line in payload.lines() {
        let cloned = line.to_string();
        compressed.push(cloned.len());
    }
    compressed.len()
}`,
    optimizedCode: `// --- [Dart Layer: Unboxed Float64List Isolate Buffer] ---
int scheduleDartUiFrame(Float64List eventBuffer) {
  return bridgeTsStateReconciler(eventBuffer);
}

// --- [TypeScript Layer: Zero-Copy Uint32Array Wasm View] ---
export function bridgeTsStateReconciler(bufferView: Uint32Array) {
  const prevMap = new Map<number, number>();
  for (let i = 0; i < bufferView.length; i++) {
    prevMap.set(i, bufferView[i]);
  }
  return compress_lz4_ffi_frame("aligned_dma_frame");
}

// --- [Rust Layer: Pre-Allocated Arena FFI Compressor] ---
pub fn compress_lz4_ffi_frame(payload: &str) -> usize {
    let mut compressed = Vec::with_capacity(128);
    for &b in payload.as_bytes() {
        compressed.push(b as usize);
    }
    compressed.len()
}`,
  },
];

export function getPresetsByLanguage(language: LanguageId): CodePreset[] {
  return CODE_PRESETS.filter((p) => p.language === language);
}
