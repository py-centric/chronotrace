# ChronoTrace Polyglot Profiler

**License:** AGPL-3.0-only (100% pure FOSS, zero proprietary imports, zero cloud telemetry, zero external CDNs).

ChronoTrace is a multi-language CPU, memory, latency, and collapsed-stack profiler with:

1. **Zero-CDN Static Web SPA (`dist-afrihost/`)** - React 19 + TypeScript + Tailwind CSS v4 + Vite 8 (`base: "./"`), deployable directly to static hosting (Afrihost / Nginx / S3) or embedded in Tauri v2.
2. **100% Deterministic Local Performance Advisor (`src/engine/deterministicAdvisor.ts`)** - Offline hotspot detection, p99/p50 tail latency spike diagnosis, heap allocation pressure analysis, Big-O scaling regression warnings, and language-specific optimization checklists with zero network calls. Includes an optional, disabled-by-default local Ollama / BYOK hook (`http://127.0.0.1:11434`).
3. **Collapsed-Stack (`.folded`) & JSON/pprof Profile Import/Export (`src/engine/profileCodec.ts`)** - Load real Brendan Gregg `.folded` stacks, ChronoTrace JSON, CLI benchmark JSON, or pprof-JSON profiles directly into the interactive Flame Graph, Function Metrics, and Timeline views.
4. **Local Polyglot Benchmark Runner CLI (`cli/chronotrace_cli.py`)** - Pure Python 3 stdlib CLI that gracefully detects installed local runtimes (**Python, Rust, Go, TypeScript/Bun, Dart**), runs real local micro-benchmarks (`compute`, `alloc`, `sort`), captures wall time, CPU user/sys time, and peak RSS via POSIX `wait4(2)`, and outputs both ChronoTrace JSON (`--json`) and `.folded` collapsed stacks.
5. **Native Tauri v2 Desktop App (`src-tauri/`)** - Compiles the zero-CDN frontend bundle (`dist-afrihost/`) into a standalone native Linux desktop binary installed to `/home/v/Applications/pc/bin/chronotrace`.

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

## License

Copyright (C) 2026 PyCentric FOSS Contributors.
Licensed under the GNU Affero General Public License v3.0 only (`AGPL-3.0-only`). See [LICENSE](LICENSE).
