# ChronoTrace Polyglot Profiler

**License:** AGPL-3.0-only (100% pure FOSS, zero proprietary imports, zero cloud telemetry, zero external CDNs).

ChronoTrace is a multi-language CPU, memory, latency, and collapsed-stack profiler with:

1. **Zero-CDN Static Web SPA (`dist-afrihost/`)** - React 19 + TypeScript + Tailwind CSS v4 + Vite 8 (`base: "./"`), deployable directly to static hosting (Afrihost / Nginx / S3) or embedded in Tauri v2.
2. **100% Deterministic Local Performance Advisor (`src/engine/deterministicAdvisor.ts`)** - Offline hotspot detection, p99/p50 tail latency spike diagnosis, heap allocation pressure analysis, Big-O scaling regression warnings, and language-specific optimization checklists with zero network calls. Includes an optional, disabled-by-default local Ollama / BYOK hook (`http://127.0.0.1:11434`).
3. **Collapsed-Stack (`.folded`) & JSON/pprof Profile Import/Export (`src/engine/profileCodec.ts`)** - Load real Brendan Gregg `.folded` stacks, ChronoTrace JSON, CLI benchmark JSON, or pprof-JSON profiles directly into the interactive Flame Graph, Function Metrics, and Timeline views.
4. **Local Polyglot Benchmark Runner CLI (`cli/chronotrace_cli.py`)** - Pure Python 3 stdlib CLI that gracefully detects installed local runtimes (**Python, Rust, Go, TypeScript/Bun, Dart**), runs real local micro-benchmarks (`compute`, `alloc`, `sort`), captures wall time, CPU user/sys time, and peak RSS via POSIX `wait4(2)`, and outputs both ChronoTrace JSON (`--json`) and `.folded` collapsed stacks.
5. **Project Profiler & Live Local Collector (`cli/project_profiler.py`, `cli/collector_server.py`)** - Real-project profiling via `profile_command` (auto-detect Python/node/bun/exec modes, cProfile+tracemalloc stacks, Node `--cpu-prof` parsing, multi-iteration `wait4(2)` telemetry) and a local HTTP collector server with `/api/health`, `/api/ingest`, `/api/latest`, `/api/history` endpoints and CORS headers for live local profiling workflows.
6. **Native Tauri v2 Desktop App (`src-tauri/`)** - Compiles the zero-CDN frontend bundle (`dist-afrihost/`) into a standalone native Linux desktop binary installed to `/home/v/Applications/pc/bin/chronotrace`.

## Quick Start

### Web SPA (Development & Zero-CDN Production Build)

```bash
bun install
bun run lint       # tsc --noEmit
bun test           # engine, deterministic advisor, profile codec, offline debugger tests
bun run build      # outputs zero-CDN static bundle to dist-afrihost/
```

### Local Polyglot Benchmark CLI

```bash
# Detect installed local runtimes
python3 cli/chronotrace_cli.py --detect-only

# Run real benchmarks across all detected runtimes and export JSON + .folded
python3 cli/chronotrace_cli.py \
  --languages python,rust,go,ts,dart \
  --workload compute \
  --scale 10000 \
  --iterations 5 \
  --json \
  --folded-out /tmp/bench.folded \
  --json-out /tmp/bench.json

# Run CLI test suite
uv run --with pytest pytest -v cli/tests
```

Then click **Import Profile** in the ChronoTrace Web or Desktop UI to load `/tmp/bench.folded` or `/tmp/bench.json`.

### Tauri v2 Desktop App

```bash
bun run build
cargo build --release --manifest-path src-tauri/Cargo.toml
```

### Project Profiling & Live Local Collector

#### Start the local collector server

```bash
python3 cli/chronotrace_cli.py serve --host 127.0.0.1 --port 8199
```

The collector binds `127.0.0.1:8199` by default and accepts CORS-enabled POST at `/api/ingest`.

#### Profile a Python project and push to the live collector

```bash
python3 cli/chronotrace_cli.py profile \
  --mode python \
  --cwd /path/to/my/project \
  --title "My Python project profile" \
  --json-out /tmp/my_profile.json \
  --push \
  -- python -m my_module my_argv
```

Or profile a Node/Bun project:

```bash
python3 cli/chronotrace_cli.py profile \
  --mode node \
  --title "Node project CPU profile" \
  --json-out /tmp/node_profile.json \
  --push \
  -- node server.js
```

#### Profile an arbitrary command via exec mode (multi-run wait4 telemetry)

```bash
python3 cli/chronotrace_cli.py profile \
  --mode exec --runs 5 \
  --title "Exec mode benchmark" \
  --json-out /tmp/exec_profile.json \
  -- echo "hello world"
```

#### Collectors API (direct curl usage)

```bash
# Health check
curl -s http://127.0.0.1:8199/api/health
# => {"status":"ok","service":"chronotrace-collector","seq":1,"count":1}

# Latest profile
curl -s http://127.0.0.1:8199/api/latest
# => {"seq":1,"filename":"profile_1234.json","timestamp":"2026-...","bytes":...,"payload":"..."}

# History (last 20 entries)
curl -s http://127.0.0.1:8199/api/history
# => {"history":[{"seq":1,"filename":"profile_1234.json","timestamp":"...","bytes":...}, ...]}

# Ingest a profile (25 MB cap, CORS-enabled)
curl -s -X POST http://127.0.0.1:8199/api/ingest \
  -H "Content-Type: application/json" \
  -H "X-ChronoTrace-Filename: my_profile.json" \
  -d @my_profile.json
# => {"seq":1,"filename":"my_profile.json","bytes":...,"status":"stored"}
```

Then use `chronotrace-profile/v1` payloads with the ChronoTrace Web UI or export `.folded` stacks.

## License

Copyright (C) 2026 PyCentric FOSS Contributors.
Licensed under the GNU Affero General Public License v3.0 only (`AGPL-3.0-only`). See [LICENSE](LICENSE).
