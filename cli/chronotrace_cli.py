#!/usr/bin/env python3
"""ChronoTrace Local Polyglot Benchmark & Profiler CLI (AGPL-3.0-only).

Executes real local micro-benchmarks across Python, Rust, Go, TypeScript/Bun,
and Dart (gracefully detecting installed runtimes), captures wall time, CPU
user/sys time, and peak RSS memory via POSIX wait4(2), and outputs both
ChronoTrace JSON and Brendan Gregg collapsed-stack (.folded) format.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable

SUPPORTED_LANGUAGES = ("python", "rust", "go", "ts", "dart")
SUPPORTED_WORKLOADS = ("compute", "alloc", "sort")

# Profile mode flags (used by chronotrace_cli.py profile …)
PROFILE_MODES = ("auto", "python", "node", "bun", "exec")


@dataclass(frozen=True)
class RuntimeInfo:
    language: str
    available: bool
    binary: str | None
    version: str | None


@dataclass(frozen=True)
class BenchmarkResult:
    language: str
    runtime_version: str
    workload: str
    scale: int
    iterations: int
    compile_us: int
    wall_us: int
    cpu_user_us: int
    cpu_sys_us: int
    cpu_total_us: int
    peak_rss_kb: int
    throughput_ops_per_sec: float
    checksum: str
    status: str
    error: str | None = None


def _probe_version(cmd: list[str]) -> str | None:
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        out = (proc.stdout or proc.stderr or "").strip().splitlines()
        return out[0].strip() if out else None
    except (OSError, subprocess.SubprocessError):
        return None


def detect_runtimes() -> dict[str, RuntimeInfo]:
    """Detect installed local language runtimes gracefully."""
    runtimes: dict[str, RuntimeInfo] = {}

    py_bin = shutil.which("python3") or sys.executable
    runtimes["python"] = RuntimeInfo(
        language="python",
        available=bool(py_bin),
        binary=py_bin,
        version=_probe_version([py_bin, "--version"]) if py_bin else None,
    )

    rustc_bin = shutil.which("rustc")
    runtimes["rust"] = RuntimeInfo(
        language="rust",
        available=bool(rustc_bin),
        binary=rustc_bin,
        version=_probe_version([rustc_bin, "--version"]) if rustc_bin else None,
    )

    go_bin = shutil.which("go")
    runtimes["go"] = RuntimeInfo(
        language="go",
        available=bool(go_bin),
        binary=go_bin,
        version=_probe_version([go_bin, "version"]) if go_bin else None,
    )

    bun_bin = shutil.which("bun")
    node_bin = shutil.which("node")
    ts_bin = bun_bin or node_bin
    runtimes["ts"] = RuntimeInfo(
        language="ts",
        available=bool(ts_bin),
        binary=ts_bin,
        version=_probe_version([ts_bin, "--version"]) if ts_bin else None,
    )

    dart_bin = shutil.which("dart")
    runtimes["dart"] = RuntimeInfo(
        language="dart",
        available=bool(dart_bin),
        binary=dart_bin,
        version=_probe_version([dart_bin, "--version"]) if dart_bin else None,
    )

    return runtimes


def _run_with_rusage(cmd: list[str], cwd: Path, timeout_s: int = 30) -> tuple[int, str, str, int, int, int, int]:
    """Execute a subprocess and capture wall_us, user_us, sys_us, and peak_rss_kb via wait4."""
    start_ns = time.perf_counter_ns()
    proc = subprocess.Popen(
        cmd,
        cwd=str(cwd),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    try:
        stdout_data = proc.stdout.read() if proc.stdout else ""
        stderr_data = proc.stderr.read() if proc.stderr else ""
        _, status, rusage = os.wait4(proc.pid, 0)
    except Exception:
        proc.kill()
        proc.wait()
        raise
    finally:
        if proc.stdout:
            proc.stdout.close()
        if proc.stderr:
            proc.stderr.close()

    wall_us = max(1, (time.perf_counter_ns() - start_ns) // 1000)
    returncode = os.waitstatus_to_exitcode(status)
    user_us = int(rusage.ru_utime * 1_000_000)
    sys_us = int(rusage.ru_stime * 1_000_000)
    # On Linux ru_maxrss is in KiB; on macOS it is in bytes.
    raw_rss = int(rusage.ru_maxrss)
    peak_rss_kb = raw_rss // 1024 if sys.platform == "darwin" else raw_rss
    return returncode, stdout_data.strip(), stderr_data.strip(), wall_us, user_us, sys_us, peak_rss_kb


def _python_source(workload: str, scale: int, iterations: int) -> str:
    return f"""
import sys

WORKLOAD = {workload!r}
SCALE = {scale}
ITERS = {iterations}

def bench_compute(n: int) -> int:
    sieve = bytearray(b"\\x01") * (n + 1)
    if n >= 0:
        sieve[0] = 0
    if n >= 1:
        sieve[1] = 0
    p = 2
    while p * p <= n:
        if sieve[p]:
            sieve[p * p : n + 1 : p] = b"\\x00" * len(range(p * p, n + 1, p))
        p += 1
    return sum(sieve)

def bench_alloc(n: int) -> int:
    acc = 0
    items = [f"evt-{{i}}-{{i % 17}}" for i in range(n)]
    for s in items:
        acc = (acc * 31 + len(s)) & 0xFFFFFFFF
    return acc

def bench_sort(n: int) -> int:
    x = 123456789
    arr = []
    for _ in range(n):
        x = (1103515245 * x + 12345) & 0x7FFFFFFF
        arr.append(x)
    arr.sort()
    return arr[0] ^ arr[-1]

fn = {{"compute": bench_compute, "alloc": bench_alloc, "sort": bench_sort}}[WORKLOAD]
total = 0
for _ in range(ITERS):
    total ^= fn(SCALE)
print(total)
"""


def _rust_source(workload: str, scale: int, iterations: int) -> str:
    return f"""
fn bench_compute(n: usize) -> u64 {{
    let mut sieve = vec![1u8; n + 1];
    if n >= 1 {{ sieve[0] = 0; sieve[1] = 0; }}
    let mut p = 2usize;
    while p * p <= n {{
        if sieve[p] == 1 {{
            let mut m = p * p;
            while m <= n {{
                sieve[m] = 0;
                m += p;
            }}
        }}
        p += 1;
    }}
    sieve.iter().map(|&b| b as u64).sum()
}}

fn bench_alloc(n: usize) -> u64 {{
    let mut acc: u64 = 0;
    let mut items: Vec<String> = Vec::with_capacity(n);
    for i in 0..n {{
        items.push(format!("evt-{{}}-{{}}", i, i % 17));
    }}
    for s in &items {{
        acc = (acc.wrapping_mul(31).wrapping_add(s.len() as u64)) & 0xFFFFFFFF;
    }}
    acc
}}

fn bench_sort(n: usize) -> u64 {{
    let mut x: u64 = 123456789;
    let mut arr: Vec<u64> = Vec::with_capacity(n);
    for _ in 0..n {{
        x = (1103515245u64.wrapping_mul(x).wrapping_add(12345)) & 0x7FFFFFFF;
        arr.push(x);
    }}
    arr.sort_unstable();
    if arr.is_empty() {{ 0 }} else {{ arr[0] ^ arr[arr.len() - 1] }}
}}

fn main() {{
    let mut total: u64 = 0;
    for _ in 0..{iterations} {{
        let v = match "{workload}" {{
            "compute" => bench_compute({scale}),
            "alloc" => bench_alloc({scale}),
            _ => bench_sort({scale}),
        }};
        total ^= v;
    }}
    println!("{{}}", total);
}}
"""


def _go_source(workload: str, scale: int, iterations: int) -> str:
    return f"""package main

import (
\t"fmt"
\t"sort"
)

func benchCompute(n int) uint64 {{
\tsieve := make([]byte, n+1)
\tfor i := 2; i <= n; i++ {{
\t\tsieve[i] = 1
\t}}
\tfor p := 2; p*p <= n; p++ {{
\t\tif sieve[p] == 1 {{
\t\t\tfor m := p * p; m <= n; m += p {{
\t\t\t\tsieve[m] = 0
\t\t\t}}
\t\t}}
\t}}
\tvar count uint64
\tfor _, b := range sieve {{
\t\tcount += uint64(b)
\t}}
\treturn count
}}

func benchAlloc(n int) uint64 {{
\titems := make([]string, n)
\tfor i := 0; i < n; i++ {{
\t\titems[i] = fmt.Sprintf("evt-%d-%d", i, i%17)
\t}}
\tvar acc uint64
\tfor _, s := range items {{
\t\tacc = (acc*31 + uint64(len(s))) & 0xFFFFFFFF
\t}}
\treturn acc
}}

func benchSort(n int) uint64 {{
\tvar x uint64 = 123456789
\tarr := make([]int, n)
\tfor i := 0; i < n; i++ {{
\t\tx = (1103515245*x + 12345) & 0x7FFFFFFF
\t\tarr[i] = int(x)
\t}}
\tsort.Ints(arr)
\tif len(arr) == 0 {{
\t\treturn 0
\t}}
\treturn uint64(arr[0] ^ arr[len(arr)-1])
}}

func main() {{
\tvar total uint64
\tfor i := 0; i < {iterations}; i++ {{
\t\tswitch "{workload}" {{
\t\tcase "compute":
\t\t\ttotal ^= benchCompute({scale})
\t\tcase "alloc":
\t\t\ttotal ^= benchAlloc({scale})
\t\tdefault:
\t\t\ttotal ^= benchSort({scale})
\t\t}}
\t}}
\tfmt.Println(total)
}}
"""


def _ts_source(workload: str, scale: int, iterations: int) -> str:
    return f"""
const WORKLOAD = {workload!r};
const SCALE = {scale};
const ITERS = {iterations};

function benchCompute(n) {{
  const sieve = new Uint8Array(n + 1);
  sieve.fill(1);
  if (n >= 0) sieve[0] = 0;
  if (n >= 1) sieve[1] = 0;
  for (let p = 2; p * p <= n; p++) {{
    if (sieve[p] === 1) {{
      for (let m = p * p; m <= n; m += p) {{
        sieve[m] = 0;
      }}
    }}
  }}
  let count = 0;
  for (let i = 0; i <= n; i++) count += sieve[i];
  return count;
}}

function benchAlloc(n) {{
  const items = new Array(n);
  for (let i = 0; i < n; i++) {{
    items[i] = `evt-${{i}}-${{i % 17}}`;
  }}
  let acc = 0;
  for (let i = 0; i < n; i++) {{
    acc = (Math.imul(acc, 31) + items[i].length) >>> 0;
  }}
  return acc;
}}

function benchSort(n) {{
  let x = 123456789;
  const arr = new Array(n);
  for (let i = 0; i < n; i++) {{
    x = (Math.imul(1103515245, x) + 12345) & 0x7fffffff;
    arr[i] = x;
  }}
  arr.sort((a, b) => a - b);
  return arr.length === 0 ? 0 : (arr[0] ^ arr[arr.length - 1]) >>> 0;
}}

let total = 0;
for (let i = 0; i < ITERS; i++) {{
  const v =
    WORKLOAD === "compute"
      ? benchCompute(SCALE)
      : WORKLOAD === "alloc"
      ? benchAlloc(SCALE)
      : benchSort(SCALE);
  total = (total ^ v) >>> 0;
}}
console.log(total);
"""


def _dart_source(workload: str, scale: int, iterations: int) -> str:
    return f"""import 'dart:typed_data';

int benchCompute(int n) {{
  final sieve = Uint8List(n + 1);
  for (var i = 2; i <= n; i++) {{
    sieve[i] = 1;
  }}
  for (var p = 2; p * p <= n; p++) {{
    if (sieve[p] == 1) {{
      for (var m = p * p; m <= n; m += p) {{
        sieve[m] = 0;
      }}
    }}
  }}
  var count = 0;
  for (var i = 0; i <= n; i++) {{
    count += sieve[i];
  }}
  return count;
}}

int benchAlloc(int n) {{
  final items = List<String>.generate(n, (i) => 'evt-$i-${{i % 17}}', growable: false);
  var acc = 0;
  for (final s in items) {{
    acc = (acc * 31 + s.length) & 0xFFFFFFFF;
  }}
  return acc;
}}

int benchSort(int n) {{
  var x = 123456789;
  final arr = List<int>.filled(n, 0, growable: false);
  for (var i = 0; i < n; i++) {{
    x = (1103515245 * x + 12345) & 0x7FFFFFFF;
    arr[i] = x;
  }}
  arr.sort();
  return arr.isEmpty ? 0 : (arr.first ^ arr.last);
}}

void main() {{
  var total = 0;
  for (var i = 0; i < {iterations}; i++) {{
    final v = "{workload}" == "compute"
        ? benchCompute({scale})
        : "{workload}" == "alloc"
            ? benchAlloc({scale})
            : benchSort({scale});
    total ^= v;
  }}
  print(total);
}}
"""


def run_benchmark(
    language: str,
    runtime: RuntimeInfo,
    workload: str,
    scale: int,
    iterations: int,
) -> BenchmarkResult:
    """Compile (if needed) and execute a single language micro-benchmark locally."""
    if not runtime.available or not runtime.binary:
        return BenchmarkResult(
            language=language,
            runtime_version="unavailable",
            workload=workload,
            scale=scale,
            iterations=iterations,
            compile_us=0,
            wall_us=0,
            cpu_user_us=0,
            cpu_sys_us=0,
            cpu_total_us=0,
            peak_rss_kb=0,
            throughput_ops_per_sec=0.0,
            checksum="",
            status="skipped",
            error=f"Runtime binary for '{language}' is not installed on PATH.",
        )

    with tempfile.TemporaryDirectory(prefix=f"chronotrace_{language}_") as tmp_str:
        tmp = Path(tmp_str)
        compile_us = 0
        run_cmd: list[str]

        if language == "python":
            src = tmp / "bench.py"
            src.write_text(_python_source(workload, scale, iterations), encoding="utf-8")
            run_cmd = [runtime.binary, str(src)]
        elif language == "rust":
            src = tmp / "bench.rs"
            out_bin = tmp / "bench_rust"
            src.write_text(_rust_source(workload, scale, iterations), encoding="utf-8")
            c_rc, _, c_err, compile_us, _, _, _ = _run_with_rusage(
                [runtime.binary, "-O", str(src), "-o", str(out_bin)],
                cwd=tmp,
            )
            if c_rc != 0:
                return BenchmarkResult(
                    language=language,
                    runtime_version=runtime.version or "rustc",
                    workload=workload,
                    scale=scale,
                    iterations=iterations,
                    compile_us=compile_us,
                    wall_us=0,
                    cpu_user_us=0,
                    cpu_sys_us=0,
                    cpu_total_us=0,
                    peak_rss_kb=0,
                    throughput_ops_per_sec=0.0,
                    checksum="",
                    status="error",
                    error=f"rustc compile failed: {c_err}",
                )
            run_cmd = [str(out_bin)]
        elif language == "go":
            src = tmp / "main.go"
            out_bin = tmp / "bench_go"
            src.write_text(_go_source(workload, scale, iterations), encoding="utf-8")
            c_rc, _, c_err, compile_us, _, _, _ = _run_with_rusage(
                [runtime.binary, "build", "-o", str(out_bin), str(src)],
                cwd=tmp,
            )
            if c_rc != 0:
                return BenchmarkResult(
                    language=language,
                    runtime_version=runtime.version or "go",
                    workload=workload,
                    scale=scale,
                    iterations=iterations,
                    compile_us=compile_us,
                    wall_us=0,
                    cpu_user_us=0,
                    cpu_sys_us=0,
                    cpu_total_us=0,
                    peak_rss_kb=0,
                    throughput_ops_per_sec=0.0,
                    checksum="",
                    status="error",
                    error=f"go build failed: {c_err}",
                )
            run_cmd = [str(out_bin)]
        elif language == "ts":
            src = tmp / "bench.mjs"
            src.write_text(_ts_source(workload, scale, iterations), encoding="utf-8")
            run_cmd = [runtime.binary, str(src)]
        elif language == "dart":
            src = tmp / "bench.dart"
            src.write_text(_dart_source(workload, scale, iterations), encoding="utf-8")
            run_cmd = [runtime.binary, "run", str(src)]
        else:
            raise ValueError(f"Unsupported language: {language}")

        rc, out, err, wall_us, user_us, sys_us, rss_kb = _run_with_rusage(run_cmd, cwd=tmp)
        cpu_total = user_us + sys_us
        if rc != 0:
            return BenchmarkResult(
                language=language,
                runtime_version=runtime.version or language,
                workload=workload,
                scale=scale,
                iterations=iterations,
                compile_us=compile_us,
                wall_us=wall_us,
                cpu_user_us=user_us,
                cpu_sys_us=sys_us,
                cpu_total_us=cpu_total,
                peak_rss_kb=rss_kb,
                throughput_ops_per_sec=0.0,
                checksum="",
                status="error",
                error=err or f"Process exited with code {rc}",
            )

        throughput = round((iterations / max(1, wall_us)) * 1_000_000.0, 2)
        return BenchmarkResult(
            language=language,
            runtime_version=runtime.version or language,
            workload=workload,
            scale=scale,
            iterations=iterations,
            compile_us=compile_us,
            wall_us=wall_us,
            cpu_user_us=user_us,
            cpu_sys_us=sys_us,
            cpu_total_us=cpu_total,
            peak_rss_kb=rss_kb,
            throughput_ops_per_sec=throughput,
            checksum=out.splitlines()[-1].strip() if out else "",
            status="ok",
        )


def results_to_folded(results: Iterable[BenchmarkResult]) -> str:
    """Convert benchmark results into Brendan Gregg collapsed-stack (.folded) format."""
    tag_map = {
        "python": "[py]",
        "rust": "[rust]",
        "go": "[go]",
        "ts": "[ts]",
        "dart": "[dart]",
    }
    lines: list[str] = []
    for res in results:
        if res.status != "ok":
            continue
        tag = tag_map.get(res.language, f"[{res.language}]")
        if res.compile_us > 0:
            lines.append(f"root;{tag} compile;{tag} {res.workload}_build {res.compile_us}")
        exec_weight = max(1, res.wall_us)
        lines.append(f"root;{tag} main;{tag} bench_{res.workload} {exec_weight}")
    return "\n".join(lines) + ("\n" if lines else "")


def build_report_payload(
    results: list[BenchmarkResult],
    runtimes: dict[str, RuntimeInfo],
    workload: str,
    scale: int,
    iterations: int,
) -> dict[str, object]:
    """Assemble a ChronoTrace JSON report compatible with the Web/Tauri UI importer."""
    folded = results_to_folded(results)
    return {
        "schemaVersion": "1.0",
        "tool": "chronotrace-cli",
        "license": "AGPL-3.0-only",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "workload": workload,
        "scale": scale,
        "iterations": iterations,
        "runtimes": {k: asdict(v) for k, v in runtimes.items()},
        "benchmarks": [asdict(r) for r in results],
        "collapsed_stacks": folded,
    }


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="chronotrace",
        description="ChronoTrace real local polyglot benchmark & profiler CLI.",
    )
    parser.add_argument(
        "--languages",
        default=",".join(SUPPORTED_LANGUAGES),
        help="Comma-separated list of languages: python,rust,go,ts,dart",
    )
    parser.add_argument(
        "--workload",
        choices=SUPPORTED_WORKLOADS,
        default="compute",
        help="Benchmark workload to run (default: compute).",
    )
    parser.add_argument(
        "--scale",
        type=int,
        default=10000,
        help="Input scale N per iteration (default: 10000).",
    )
    parser.add_argument(
        "--iterations",
        type=int,
        default=5,
        help="Number of benchmark iterations per language (default: 5).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit machine-readable ChronoTrace JSON to stdout.",
    )
    parser.add_argument(
        "--format",
        choices=("table", "json", "folded"),
        default="table",
        help="Output format for stdout (default: table; --json overrides to json).",
    )
    parser.add_argument(
        "--folded-out",
        type=Path,
        default=None,
        help="Optional path to write Brendan Gregg collapsed-stack (.folded) output.",
    )
    parser.add_argument(
        "--json-out",
        type=Path,
        default=None,
        help="Optional path to write ChronoTrace JSON report for UI import.",
    )
    parser.add_argument(
        "--detect-only",
        action="store_true",
        help="Only detect installed local runtimes without executing benchmarks.",
    )

    # Subparsers for profile and serve subcommands
    subparsers = parser.add_subparsers(dest="subcommand", help="Available subcommands")

    # --- profile subcommand ---
    profile_parser = subparsers.add_parser(
        "profile", help="Profile a command and output ChronoTrace profile data",
    )
    profile_parser.add_argument(
        "--mode", choices=PROFILE_MODES, default="auto",
        help="Profiling mode: auto/python/node/bun/exec (default: auto)",
    )
    profile_parser.add_argument(
        "--cwd", type=Path, default=None,
        help="Working directory for the profiled command",
    )
    profile_parser.add_argument(
        "--runs", type=int, default=1,
        help="Number of repetition runs (exec mode only)",
    )
    profile_parser.add_argument(
        "--title", type=str, default=None,
        help="Human-readable title for the profile",
    )
    profile_parser.add_argument(
        "--json-out", type=Path, default=None,
        help="Path to write the profile JSON output (schema: chronotrace-profile/v1)",
    )
    profile_parser.add_argument(
        "--folded-out", type=Path, default=None,
        help="Path to write the Brendan Gregg .folded collapsed-stack output",
    )
    profile_parser.add_argument(
        "--push", nargs="?", const="http://127.0.0.1:8199", default=None,
        help="Push the profile to the local collector URL after profiling",
    )
    profile_parser.add_argument(
        "command", nargs=argparse.REMAINDER,
        help="The command to profile (all remaining args; use -- to separate options)",
    )

    # --- serve subcommand ---
    serve_parser = subparsers.add_parser(
        "serve", help="Run the chronotrace local collector server",
    )
    serve_parser.add_argument(
        "--host", default="127.0.0.1",
        help="Bind host address (default: 127.0.0.1)",
    )
    serve_parser.add_argument(
        "--port", type=int, default=8199,
        help="Bind port number (default: 8199)",
    )

    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv)

    # --- profile subcommand ---
    if args.subcommand == "profile":
        return _main_profile(args)

    # --- serve subcommand ---
    if args.subcommand == "serve":
        return _main_serve(args)

    # --- existing benchmark logic (detect-only or full run) ---
    out_format = "json" if args.json else args.format
    runtimes = detect_runtimes()

    if args.detect_only:
        payload = {"runtimes": {k: asdict(v) for k, v in runtimes.items()}}
        if out_format == "json":
            print(json.dumps(payload, indent=2))
        else:
            for lang, info in runtimes.items():
                status = f"OK ({info.version})" if info.available else "MISSING"
                print(f"{lang:8s} {status}")
        return 0

    requested = [lang.strip().lower() for lang in args.languages.split(",") if lang.strip()]
    invalid = [lang for lang in requested if lang not in SUPPORTED_LANGUAGES]
    if invalid:
        print(f"Unsupported language(s): {', '.join(invalid)}", file=sys.stderr)
        return 2

    results: list[BenchmarkResult] = []
    for lang in requested:
        print(f"[chronotrace] running {args.workload} benchmark on {lang}...", file=sys.stderr)
        res = run_benchmark(
            language=lang,
            runtime=runtimes[lang],
            workload=args.workload,
            scale=max(10, args.scale),
            iterations=max(1, args.iterations),
        )
        results.append(res)

    payload = build_report_payload(results, runtimes, args.workload, args.scale, args.iterations)
    folded = str(payload["collapsed_stacks"])

    if args.folded_out:
        args.folded_out.parent.mkdir(parents=True, exist_ok=True)
        args.folded_out.write_text(folded, encoding="utf-8")
        print(f"[chronotrace] wrote folded stacks to {args.folded_out}", file=sys.stderr)

    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        print(f"[chronotrace] wrote JSON report to {args.json_out}", file=sys.stderr)

    if out_format == "json":
        print(json.dumps(payload, indent=2))
    elif out_format == "folded":
        sys.stdout.write(folded)
    else:
        print(
            f"{'Lang':8s} {'Status':8s} {'Wall(us)':>10s} {'CPU(us)':>10s} "
            f"{'RSS(KB)':>9s} {'Ops/s':>10s} {'Checksum':>12s}"
        )
        print("-" * 74)
        for r in results:
            print(
                f"{r.language:8s} {r.status:8s} {r.wall_us:10d} {r.cpu_total_us:10d} "
                f"{r.peak_rss_kb:9d} {r.throughput_ops_per_sec:10.1f} {r.checksum:>12s}"
            )
    return 0


def _main_profile(args: argparse.Namespace) -> int:
    """Handle the ``chronotrace_cli.py profile`` subcommand."""
    try:
        from cli.project_profiler import profile_command, push_to_collector
    except ImportError:
        from project_profiler import profile_command, push_to_collector

    command: list[str] = args.command
    if not command:
        print("Error: no command specified after ``profile``", file=sys.stderr)
        return 2

    # If the first command arg is "--", remove it and use the rest
    if command[0] == "--":
        command = command[1:]

    if not command:
        print("Error: no command specified after ``profile --``", file=sys.stderr)
        return 2

    mode = args.mode
    cwd = args.cwd
    runs = args.runs
    title = args.title

    payload = profile_command(
        command=command,
        mode=mode,
        cwd=cwd,
        runs=runs,
        title=title,
    )

    if args.push:
        collector_url = str(args.push)
        result = push_to_collector(collector_url, json.dumps(payload), filename=f"profile_{os.getpid()}.json")
        if result.get("status") == "ok":
            print(f"[chronotrace] profile pushed to collector (seq={result.get('body', {}).get('seq')})", file=sys.stderr)
        else:
            print(f"[chronotrace] failed to push to collector: {result}", file=sys.stderr)

    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        print(f"[chronotrace] wrote profile JSON to {args.json_out}", file=sys.stderr)

    if args.folded_out:
        args.folded_out.parent.mkdir(parents=True, exist_ok=True)
        folded = payload.get("collapsed_stacks", "")
        if folded:
            args.folded_out.write_text(folded, encoding="utf-8")
            print(f"[chronotrace] wrote folded stacks to {args.folded_out}", file=sys.stderr)
        else:
            print("[chronotrace] no collapsed stacks to write", file=sys.stderr)

    if not args.json_out and not args.folded_out and not args.push:
        print(json.dumps(payload, indent=2))

    return int(payload.get("returncode", 0))


def _main_serve(args: argparse.Namespace) -> int:
    """Handle the ``chronotrace_cli.py serve`` subcommand."""
    try:
        from cli.collector_server import start_collector_server, stop_collector_server
    except ImportError:
        from collector_server import start_collector_server, stop_collector_server

    host = args.host
    port = args.port

    server = start_collector_server(host=host, port=port)
    print(f"[chronotrace] collector running at http://{host}:{port}", file=sys.stderr)

    try:
        # Run server in the foreground; Ctrl+C stops it
        server.serve_forever()
    except KeyboardInterrupt:
        print("[chronotrace] collector shutting down", file=sys.stderr)
    finally:
        stop_collector_server(server)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
