#!/usr/bin/env python3
"""ChronoTrace real-project profiler (pure Python 3 stdlib).

Profiles actual commands across Python (cProfile + tracemalloc via PYTHONPATH
sitecustomize injection), Node/Bun (--cpu-prof .cpuprofile capture), and
generic native/Rust/Go commands (multi-run POSIX wait4 timing & RSS).
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import pstats
import statistics
import subprocess
import sys
import tempfile
import time
from typing import Any
import urllib.error
import urllib.request

_PYTHON_BINS = {"python", "python3", "pytest"}
_NODE_BINS = {"node", "bun"}

_SITECUSTOMIZE_SRC = """\
import atexit, cProfile, json, os, tracemalloc
_out_prof = os.environ.get("CHRONOTRACE_CPROF_OUT")
_out_mem = os.environ.get("CHRONOTRACE_MEM_OUT")
if _out_prof:
    tracemalloc.start()
    _prof = cProfile.Profile()
    _prof.enable()
    def _dump():
        try:
            _prof.disable()
            _prof.dump_stats(_out_prof)
            if _out_mem and tracemalloc.is_tracing():
                _, peak = tracemalloc.get_traced_memory()
                with open(_out_mem, "w", encoding="utf-8") as fh:
                    json.dump({"tracemalloc_peak_bytes": int(peak)}, fh)
                tracemalloc.stop()
        except Exception:
            pass
    atexit.register(_dump)
"""


def detect_mode(command: list[str]) -> str:
    """Infer profiling mode from command invocation."""
    if not command:
        return "exec"
    first = Path(command[0]).name.lower()
    if first in _PYTHON_BINS or first.startswith("python3.") or first.endswith(".py"):
        return "python"
    if first == "uv" and any(tok in command[1:4] for tok in ("pytest", "python", "python3")):
        return "python"
    if first in _NODE_BINS:
        return first
    return "exec"


def _wait4_run(
    cmd: list[str], cwd: Path | None = None, env: dict[str, str] | None = None
) -> tuple[int, str, str, dict[str, int]]:
    start_ns = time.perf_counter_ns()
    proc = subprocess.Popen(
        cmd,
        cwd=str(cwd) if cwd else None,
        env=env,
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
    raw_rss = int(rusage.ru_maxrss)
    metrics = {
        "returncode": os.waitstatus_to_exitcode(status),
        "wall_us": wall_us,
        "cpu_user_us": int(rusage.ru_utime * 1_000_000),
        "cpu_sys_us": int(rusage.ru_stime * 1_000_000),
        "peak_rss_kb": raw_rss // 1024 if sys.platform == "darwin" else raw_rss,
    }
    return metrics["returncode"], stdout_data, stderr_data, metrics


def _frame_label(key: tuple[str, int, str]) -> str:
    filename, _, func = key
    if filename == "~":
        return func.strip("<>") or "builtin"
    base = Path(filename).stem or "module"
    return f"{base}:{func}"


def _pstats_to_stacks_and_functions(prof_path: Path) -> tuple[str, list[dict[str, Any]]]:
    stats = pstats.Stats(str(prof_path))
    raw_stats: dict[tuple[str, int, str], tuple[int, int, float, float, dict]] = stats.stats  # type: ignore[attr-defined]
    if not raw_stats:
        return "[py] root 1\n", []

    total_self_us = max(1.0, sum(v[2] * 1_000_000.0 for v in raw_stats.values()))
    folded_lines: list[str] = []
    functions: list[dict[str, Any]] = []

    sorted_items = sorted(raw_stats.items(), key=lambda kv: kv[1][2], reverse=True)
    for fn_key, (pcalls, ncalls, tt, ct, callers) in sorted_items[:120]:
        self_us = round(tt * 1_000_000.0, 2)
        total_us = round(ct * 1_000_000.0, 2)
        fn_name = _frame_label(fn_key)
        cpu_pct = round((self_us / total_self_us) * 100.0, 1)
        functions.append({
            "name": fn_name,
            "filename": Path(fn_key[0]).name if fn_key[0] != "~" else "<builtin>",
            "line": int(fn_key[1]),
            "calls": int(ncalls or pcalls),
            "selfTimeUs": self_us,
            "totalTimeUs": total_us,
            "cpuPercent": cpu_pct,
        })
        sample_us = max(1, int(round(self_us)))
        if callers:
            primary_caller = max(callers.items(), key=lambda item: item[1][3])[0]
            caller_label = _frame_label(primary_caller)
            if caller_label != fn_name:
                folded_lines.append(f"[py] {caller_label};[py] {fn_name} {sample_us}")
                continue
        folded_lines.append(f"[py] {fn_name} {sample_us}")

    return "\n".join(folded_lines) + "\n", functions


def _profile_python(command: list[str], cwd: Path | None, title: str | None) -> dict[str, Any]:
    with tempfile.TemporaryDirectory(prefix="chronotrace_py_") as tmp:
        tmp_dir = Path(tmp)
        (tmp_dir / "sitecustomize.py").write_text(_SITECUSTOMIZE_SRC, encoding="utf-8")
        cprof_path = tmp_dir / "trace.prof"
        mem_path = tmp_dir / "mem.json"

        env = os.environ.copy()
        prev_pp = env.get("PYTHONPATH", "")
        env["PYTHONPATH"] = f"{tmp_dir}{os.pathsep}{prev_pp}" if prev_pp else str(tmp_dir)
        env["CHRONOTRACE_CPROF_OUT"] = str(cprof_path)
        env["CHRONOTRACE_MEM_OUT"] = str(mem_path)

        actual_cmd = [sys.executable, *command] if command[0].endswith(".py") else command
        rc, _, stderr, run_m = _wait4_run(actual_cmd, cwd=cwd, env=env)

        peak_bytes = 0
        if mem_path.exists():
            try:
                peak_bytes = int(json.loads(mem_path.read_text(encoding="utf-8")).get("tracemalloc_peak_bytes", 0))
            except Exception:
                peak_bytes = 0

        if cprof_path.exists() and cprof_path.stat().st_size > 0:
            collapsed, functions = _pstats_to_stacks_and_functions(cprof_path)
        else:
            collapsed = f"[py] {Path(actual_cmd[0]).name} {run_m['wall_us']}\n"
            functions = []

    return {
        "schema": "chronotrace-profile/v1",
        "title": title or " ".join(command),
        "mode": "python",
        "command": command,
        "returncode": rc,
        "stderr_tail": "\n".join(stderr.splitlines()[-10:]) if stderr else "",
        "wall_us": run_m["wall_us"],
        "cpu_user_us": run_m["cpu_user_us"],
        "cpu_sys_us": run_m["cpu_sys_us"],
        "peak_rss_kb": run_m["peak_rss_kb"],
        "tracemalloc_peak_bytes": peak_bytes,
        "summary": (
            f"python cProfile: {len(functions)} functions, wall={run_m['wall_us']}us, "
            f"peak_rss={run_m['peak_rss_kb']}KB, tracemalloc_peak={peak_bytes}B"
        ),
        "collapsed_stacks": collapsed,
        "functions": functions,
        "runs_metrics": [run_m],
    }


def _cpuprofile_to_stacks_and_functions(raw_profile: dict[str, Any]) -> tuple[str, list[dict[str, Any]]]:
    nodes = {int(n["id"]): n for n in raw_profile.get("nodes", []) if isinstance(n, dict) and "id" in n}
    parent_of: dict[int, int] = {}
    for nid, node in nodes.items():
        for child_id in node.get("children", []) or []:
            parent_of[int(child_id)] = nid

    samples = raw_profile.get("samples", []) or []
    deltas = raw_profile.get("timeDeltas", []) or []
    stack_weights: dict[str, int] = {}
    fn_totals: dict[str, dict[str, Any]] = {}

    for idx, sample_id in enumerate(samples):
        nid = int(sample_id)
        weight = max(1, int(deltas[idx]) if idx < len(deltas) else 1000)
        chain: list[str] = []
        seen: set[int] = set()
        curr: int | None = nid
        while curr is not None and curr not in seen and len(chain) < 64:
            seen.add(curr)
            cf = (nodes.get(curr, {}).get("callFrame") or {})
            fname = str(cf.get("functionName") or "(anonymous)").strip() or "(anonymous)"
            if fname != "(root)":
                chain.append(f"[ts] {fname}")
            curr = parent_of.get(curr)
        if not chain:
            continue
        chain.reverse()
        key = ";".join(chain)
        stack_weights[key] = stack_weights.get(key, 0) + weight

        leaf_cf = (nodes.get(nid, {}).get("callFrame") or {})
        leaf_name = str(leaf_cf.get("functionName") or "(anonymous)").strip() or "(anonymous)"
        entry = fn_totals.setdefault(leaf_name, {
            "name": leaf_name,
            "filename": Path(str(leaf_cf.get("url") or "module")).name or "module",
            "line": int(leaf_cf.get("lineNumber") or 0) + 1,
            "calls": 0,
            "selfTimeUs": 0,
            "totalTimeUs": 0,
            "cpuPercent": 0.0,
        })
        entry["calls"] += 1
        entry["selfTimeUs"] += weight
        entry["totalTimeUs"] += weight

    total_us = max(1, sum(stack_weights.values()))
    functions = sorted(fn_totals.values(), key=lambda f: f["selfTimeUs"], reverse=True)[:120]
    for f in functions:
        f["cpuPercent"] = round((f["selfTimeUs"] / total_us) * 100.0, 1)
    folded = "\n".join(f"{k} {v}" for k, v in sorted(stack_weights.items(), key=lambda kv: kv[1], reverse=True))
    return (folded + "\n") if folded else "[ts] main 1\n", functions


def _profile_node_bun(command: list[str], mode: str, cwd: Path | None, title: str | None) -> dict[str, Any]:
    with tempfile.TemporaryDirectory(prefix=f"chronotrace_{mode}_") as tmp:
        tmp_dir = Path(tmp)
        injected = [command[0], "--cpu-prof", "--cpu-prof-dir", str(tmp_dir), *command[1:]]
        rc, _, stderr, run_m = _wait4_run(injected, cwd=cwd)
        profs = sorted(tmp_dir.glob("*.cpuprofile"))
        raw_cpuprofile: dict[str, Any] | None = None
        if profs:
            raw_cpuprofile = json.loads(profs[0].read_text(encoding="utf-8"))
            collapsed, functions = _cpuprofile_to_stacks_and_functions(raw_cpuprofile)
        else:
            collapsed = f"[ts] {Path(command[0]).name} {run_m['wall_us']}\n"
            functions = []

    out: dict[str, Any] = {
        "schema": "chronotrace-profile/v1",
        "title": title or " ".join(command),
        "mode": mode,
        "command": command,
        "returncode": rc,
        "stderr_tail": "\n".join(stderr.splitlines()[-10:]) if stderr else "",
        "wall_us": run_m["wall_us"],
        "cpu_user_us": run_m["cpu_user_us"],
        "cpu_sys_us": run_m["cpu_sys_us"],
        "peak_rss_kb": run_m["peak_rss_kb"],
        "summary": f"{mode} cpu-prof: {len(functions)} hot frames, wall={run_m['wall_us']}us, peak_rss={run_m['peak_rss_kb']}KB",
        "collapsed_stacks": collapsed,
        "functions": functions,
        "runs_metrics": [run_m],
    }
    if raw_cpuprofile is not None:
        out["cpuprofile"] = raw_cpuprofile
    return out


def _profile_exec(command: list[str], cwd: Path | None, runs: int, title: str | None) -> dict[str, Any]:
    runs_metrics: list[dict[str, int]] = []
    last_rc = 0
    for _ in range(max(1, runs)):
        rc, _, _, m = _wait4_run(command, cwd=cwd)
        last_rc = rc
        runs_metrics.append(m)

    walls = sorted(m["wall_us"] for m in runs_metrics)
    p50 = int(statistics.median(walls))
    p95 = walls[min(len(walls) - 1, int(0.95 * (len(walls) - 1)))]
    label = Path(command[0]).name
    collapsed = "\n".join(f"[rust] {label};run_{i + 1} {m['wall_us']}" for i, m in enumerate(runs_metrics)) + "\n"
    total_wall = sum(walls)
    return {
        "schema": "chronotrace-profile/v1",
        "title": title or " ".join(command),
        "mode": "exec",
        "command": command,
        "returncode": last_rc,
        "wall_us": walls[-1],
        "cpu_user_us": runs_metrics[-1]["cpu_user_us"],
        "cpu_sys_us": runs_metrics[-1]["cpu_sys_us"],
        "peak_rss_kb": max(m["peak_rss_kb"] for m in runs_metrics),
        "summary": (
            f"exec wait4 ({len(runs_metrics)} runs): min={walls[0]}us, p50={p50}us, "
            f"p95={p95}us, max={walls[-1]}us, peak_rss={max(m['peak_rss_kb'] for m in runs_metrics)}KB"
        ),
        "collapsed_stacks": collapsed,
        "functions": [{
            "name": f"{label} ({' '.join(command[1:3])})" if len(command) > 1 else label,
            "filename": label,
            "line": 1,
            "calls": len(runs_metrics),
            "selfTimeUs": total_wall,
            "totalTimeUs": total_wall,
            "cpuPercent": 100.0,
        }],
        "runs_metrics": runs_metrics,
    }


def profile_command(
    command: list[str],
    mode: str = "auto",
    cwd: Path | None = None,
    runs: int = 1,
    title: str | None = None,
) -> dict[str, Any]:
    """Profile any project command and emit a chronotrace-profile/v1 dict."""
    if not command:
        raise ValueError("command must not be empty")
    chosen = detect_mode(command) if mode == "auto" else mode
    if chosen == "python":
        return _profile_python(command, cwd=cwd, title=title)
    if chosen in ("node", "bun"):
        return _profile_node_bun(command, chosen, cwd=cwd, title=title)
    if chosen == "exec":
        return _profile_exec(command, cwd=cwd, runs=runs, title=title)
    raise ValueError(f"Unknown profiling mode: {chosen}")


def push_to_collector(collector_url: str, payload_text: str, filename: str = "profile.json") -> dict[str, Any]:
    """POST a profile or trace payload directly to the local ChronoTrace collector."""
    url = f"{collector_url.rstrip('/')}/api/ingest"
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    req = urllib.request.Request(url, data=payload_text.encode("utf-8"), method="POST")
    req.add_header("Content-Type", "application/json")
    req.add_header("X-ChronoTrace-Filename", filename)
    try:
        with opener.open(req, timeout=30) as resp:
            body_text = resp.read().decode("utf-8", errors="replace")
            return {"status": "ok", "code": resp.status, "body": json.loads(body_text)}
    except urllib.error.HTTPError as exc:
        return {"status": "http_error", "code": exc.code, "body": exc.read().decode("utf-8", errors="replace")}
    except urllib.error.URLError as exc:
        return {"status": "url_error", "message": str(exc)}
