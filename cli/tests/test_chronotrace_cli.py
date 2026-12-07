"""Tests for the ChronoTrace local polyglot benchmark CLI."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

CLI_PATH = Path(__file__).resolve().parent.parent / "chronotrace_cli.py"
sys.path.insert(0, str(CLI_PATH.parent))

import chronotrace_cli as cli  # noqa: E402


def test_detect_runtimes_includes_all_supported_languages() -> None:
    runtimes = cli.detect_runtimes()
    for lang in cli.SUPPORTED_LANGUAGES:
        assert lang in runtimes
    assert runtimes["python"].available is True
    assert runtimes["python"].version is not None


def test_run_python_benchmark_captures_wall_cpu_rss_and_folded() -> None:
    runtimes = cli.detect_runtimes()
    res = cli.run_benchmark(
        language="python",
        runtime=runtimes["python"],
        workload="compute",
        scale=2000,
        iterations=3,
    )
    assert res.status == "ok"
    assert res.wall_us > 0
    assert res.peak_rss_kb > 0
    assert res.checksum == "303"

    folded = cli.results_to_folded([res])
    assert "root;[py] main;[py] bench_compute " in folded


def test_missing_runtime_is_gracefully_skipped() -> None:
    missing = cli.RuntimeInfo(language="dart", available=False, binary=None, version=None)
    res = cli.run_benchmark("dart", missing, "compute", 500, 2)
    assert res.status == "skipped"
    assert res.wall_us == 0
    assert res.error is not None


def test_cli_json_stdout_and_file_exports(tmp_path: Path) -> None:
    folded_file = tmp_path / "out.folded"
    json_file = tmp_path / "out.json"
    proc = subprocess.run(
        [
            sys.executable,
            str(CLI_PATH),
            "--languages",
            "python",
            "--workload",
            "alloc",
            "--scale",
            "1000",
            "--iterations",
            "2",
            "--json",
            "--folded-out",
            str(folded_file),
            "--json-out",
            str(json_file),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    # stdout must be pure valid JSON
    payload = json.loads(proc.stdout)
    assert payload["tool"] == "chronotrace-cli"
    assert payload["license"] == "AGPL-3.0-only"
    assert len(payload["benchmarks"]) == 1
    assert payload["benchmarks"][0]["status"] == "ok"
    assert folded_file.exists()
    assert json_file.exists()
    assert "[py] bench_alloc" in folded_file.read_text(encoding="utf-8")
