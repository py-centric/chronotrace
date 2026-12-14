"""Tests for ChronoTrace real-project profiler CLI and live collector server."""

from __future__ import annotations

import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.request

CLI_PATH = Path(__file__).resolve().parent.parent / "chronotrace_cli.py"
sys.path.insert(0, str(CLI_PATH.parent))

from collector_server import start_collector_server, stop_collector_server  # noqa: E402
from project_profiler import detect_mode, profile_command, push_to_collector  # noqa: E402


def test_profile_python_real_functions(tmp_path: Path) -> None:
    """Python mode captures real function names, call counts, and collapsed stacks."""
    script = tmp_path / "sample_workload.py"
    script.write_text(
        "def fib(n: int) -> int:\n"
        "    return 1 if n <= 1 else fib(n - 1) + fib(n - 2)\n"
        "def run_job() -> None:\n"
        "    assert fib(14) == 610\n"
        "if __name__ == '__main__':\n"
        "    run_job()\n",
        encoding="utf-8",
    )

    payload = profile_command(
        command=["python3", str(script)],
        mode="python",
        cwd=tmp_path,
        title="Sample Python Workload",
    )

    assert payload["schema"] == "chronotrace-profile/v1"
    assert payload["mode"] == "python"
    assert "[py]" in payload["collapsed_stacks"]
    assert "fib" in payload["collapsed_stacks"]
    assert len(payload["functions"]) > 0
    assert any("fib" in fn["name"] for fn in payload["functions"])
    assert payload["wall_us"] > 0


def test_profile_exec_multi_run(tmp_path: Path) -> None:
    """Exec mode captures multi-run POSIX wait4 timing and RSS metrics."""
    payload = profile_command(
        command=["echo", "chronotrace-ok"],
        mode="exec",
        cwd=tmp_path,
        runs=3,
        title="Exec Wait4 Benchmark",
    )

    assert payload["schema"] == "chronotrace-profile/v1"
    assert payload["mode"] == "exec"
    assert len(payload["runs_metrics"]) == 3
    for m in payload["runs_metrics"]:
        assert m["wall_us"] > 0
        assert "peak_rss_kb" in m
    assert "p50=" in payload["summary"]
    assert "p95=" in payload["summary"]


def test_collector_server_push_and_poll_roundtrip() -> None:
    """Collector server stores pushed payloads with CORS headers on ephemeral localhost port."""
    server = start_collector_server(host="127.0.0.1", port=0)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        port = server.server_port
        base = f"http://127.0.0.1:{port}"
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

        payload_text = json.dumps({
            "schema": "chronotrace-profile/v1",
            "title": "Roundtrip Test",
            "collapsed_stacks": "[py] main;work 125\n",
        })
        push_res = push_to_collector(base, payload_text, filename="roundtrip.json")
        assert push_res["status"] == "ok"
        assert push_res["code"] == 201
        assert push_res["body"]["seq"] == 1

        with opener.open(f"{base}/api/latest", timeout=5) as resp:
            assert resp.headers.get("Access-Control-Allow-Origin") == "*"
            latest = json.loads(resp.read().decode("utf-8"))
            assert latest["seq"] == 1
            assert latest["filename"] == "roundtrip.json"
            assert "[py] main;work 125" in latest["payload"]

        with opener.open(f"{base}/api/history", timeout=5) as resp:
            hist = json.loads(resp.read().decode("utf-8"))["history"]
            assert len(hist) == 1
            assert hist[0]["seq"] == 1
    finally:
        stop_collector_server(server)
        thread.join(timeout=2)


def test_cli_profile_and_serve_subcommands(tmp_path: Path) -> None:
    """CLI dispatches both profile and serve subcommands cleanly."""
    script = tmp_path / "mini.py"
    script.write_text("print(sum(range(1000)))\n", encoding="utf-8")
    out_json = tmp_path / "out.json"
    out_folded = tmp_path / "out.folded"

    prof_proc = subprocess.run(
        [
            sys.executable,
            str(CLI_PATH),
            "profile",
            "--json-out",
            str(out_json),
            "--folded-out",
            str(out_folded),
            "--",
            "python3",
            str(script),
        ],
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert prof_proc.returncode == 0, prof_proc.stderr
    assert out_json.exists() and out_folded.exists()
    data = json.loads(out_json.read_text(encoding="utf-8"))
    assert data["mode"] == "python"

    serve_help = subprocess.run(
        [sys.executable, str(CLI_PATH), "serve", "--help"],
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert serve_help.returncode == 0
    assert "--port" in serve_help.stdout


def test_auto_mode_detection_and_optional_bun_profile(tmp_path: Path) -> None:
    """detect_mode resolves runtimes and Bun mode handles --cpu-prof or wait4 fallback."""
    assert detect_mode(["python3", "app.py"]) == "python"
    assert detect_mode(["pytest", "-q"]) == "python"
    assert detect_mode(["uv", "run", "pytest"]) == "python"
    assert detect_mode(["node", "index.js"]) == "node"
    assert detect_mode(["bun", "server.ts"]) == "bun"
    assert detect_mode(["cargo", "test"]) == "exec"
    assert detect_mode(["go", "test", "./..."]) == "exec"

    bun_bin = shutil.which("bun")
    if bun_bin:
        js = tmp_path / "tiny.ts"
        js.write_text("let s = 0; for (let i = 0; i < 50000; i++) s += i; console.log(s);\n", encoding="utf-8")
        res = profile_command([bun_bin, str(js)], cwd=tmp_path, title="Bun test")
        assert res["schema"] == "chronotrace-profile/v1"
        assert res["mode"] == "bun"
        assert res["wall_us"] > 0
