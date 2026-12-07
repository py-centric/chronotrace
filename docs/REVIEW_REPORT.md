# ChronoTrace AGPL-3.0-only Promotion Review Report

- **Reviewer Tool:** `opencode run` (`DO_NOT_TRACK=1`)
- **Primary Model Attempted:** `opencode/deepseek-v4.1-flash-free` (free usage limit reached)
- **Fallback Model Used:** `nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`
- **License Posture:** `AGPL-3.0-only` (100% pure FOSS, zero proprietary `pc_*` imports)
- **Remediation Status:** All findings below have been remediated in this repository:
  1. Stripped `@google/genai`, `express`, `server.ts`, `server/`, `.aistudio/`, `metadata.json`, `.env.example`, and AI Studio references.
  2. Removed Google Fonts external CDN links from `index.html`; configured `vite.config.ts` with `base: "./"` and `outDir: "dist-afrihost"`.
  3. Replaced `/api/analyze-bottleneck` with 100% deterministic local advisor (`src/engine/deterministicAdvisor.ts`) plus optional disabled-by-default local Ollama hook.
  4. Replaced `/api/python-debug/*` remote calls with offline trace simulator (`simulateLocalPythonTrace` / `evaluateLocalPythonExpression`).
  5. Wired Brendan Gregg collapsed-stack (`.folded`) and JSON/pprof import/export (`src/engine/profileCodec.ts`) into the UI.
  6. Added real local polyglot benchmark runner CLI (`cli/chronotrace_cli.py`) across Python, Rust, Go, TypeScript/Bun, and Dart with `pytest` coverage.
  7. Scaffolded and compiled Tauri v2 desktop app (`src-tauri/`) with validated XDG launcher.

---

# Chronotrace Production-Readiness Assessment

AGPL-3.0-only FOSS promotion review. Five categories: code stubs, CDN links, code quality, security/privacy, and recommendations.

---

## 1. AI Studio / @google/genai / Express stubs to strip

| File | Finding |
|---|---|
| `package.json` line 15 | Dependency `@google/genai: ^3.7.0`  -  Google AI Studio/GenAI client library. Must be removed for AGPL-3.0-only compliance (non-FOSS Google proprietary SDK). |
| `package.json` line 19 | Dependency `express: ^4.21.2`  -  referenced in `package.json` scripts (`tsx server.ts`, `node server.ts`) but **`server.ts` does not exist** in the repo. This is a stub that needs to be either implemented or removed. |
| `vite.config.ts` line 38 | Comment: `// HMR is disabled in AI Studio via DISABLE_HMR env var.`  -  AI Studio-specific configuration. |
| `vite.config.ts` line 39 | `watch: process.env.DISABLE_HMR === 'true' ? null : {}`  -  AI Studio file-watching guard. |
| `README.md` lines 5, 9 | Title: "Run and deploy your AI Studio app"; link to `https://ai.studio/apps/...`. |
| `README.md` line 18 | Instruction: `Set the GEMINI_API_KEY in .env.local`  -  exposes Gemini API key setup for AI Studio. |
| `.env.example` (missing) | Was expected at repo root but not found; referenced in README for `GEMINI_API_KEY`. |

**Action**: Remove `@google/genai` dependency, remove Express dependency or implement `server.ts`, remove all AI Studio references from README and config, add proper `.env.example` with only non-API-key vars.

---

## 2. External CDN links (Google Fonts etc.) to remove for zero-CDN static deployment

| File | Finding |
|---|---|
| `index.html` lines 12-13 | `<link rel="preconnect" href="https://fonts.googleapis.com" /><!-- --><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />`  -  preconnect to Google Fonts infrastructure. |
| `index.html` line 14 | `<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />`  -  external Google Fonts stylesheet. |

For zero-CDN static deployment, these must be replaced with locally bundled fonts or system fonts. The two font families (JetBrains Mono + Plus Jakarta Sans) can be self-hosted by downloading the TTF/OTF files and referencing them via `font-face` CSS rules, or swapped for system fonts (`system-ui`, `sans-serif`) to eliminate the external request entirely.

**Action**: Remove `<link rel="preconnect">` entries and the `<link href="...">` Google Fonts stylesheet. Add local font fallback or system font stack in `index.css` or `App.tsx` root styles.

---

## 3. Architecture and TypeScript/React code quality findings

### `src/engine/`

- **Strengths**: Comprehensive type system (`types.ts` ~290 lines covers 5 runtimes + polyglot), well-structured profiler engine (`profilerEngine.ts` ~1400 lines with deterministic analysis), clean separation of concerns (presets, analysis, scaling, reporting).
- **Quality concerns**:
  - `profilerEngine.ts` has inline cycle-count / alloc-estimation heuristics that are tightly coupled to specific language runtime assumptions (e.g., GIL contention models, free-threaded Python scaling). These are fine as a prototype but need version-guard logic for production.
  - `deterministicAdvisor.ts` exists as a 100% local advisor but is not wired into the UI flow beyond the `AnalysisSummaryPanel` AI bottleneck endpoint.
  - `profileCodec.ts` provides collapsed-stack (.folded) export/import and pprof-JSON support  -  powerful but underexposed in the UI.
  - `resourceThresholds.ts` has robust threshold evaluation with deterministic fingerprinting (`buildThresholdStateKey`).
  - Test files exist (`profilerEngine.test.ts`, `scalingHeatmap.test.ts`, `scalingHeatmap.test.ts`) but coverage appears focused on happy paths; edge cases (empty code, polyglot mixing) may be under-tested.

### `src/components/`

- **Strengths**: Full React 19 + Tailwind CSS v4 integration, responsive sidebar collapse, keyboard shortcuts (hotkeys `[1-5] [Esc] [?` [`ArrowDown`/`ArrowUp`]), real-time threshold notifications, PDF/CSV/JSON export pipeline.
- **Quality concerns**:
  - **lucide-react icon dependency**: 15+ icons imported across components; all are external CDN-served SVGs at runtime. For zero-CDN, these need to be locally bundled or replaced with inline SVG data-uris.
  - **AI bottleneck analysis** (`AnalysisSummaryPanel` line 44) calls `/api/analyze-bottleneck` which presumably proxies to Google GenAI  -  this endpoint and its backend stub need to be removed or replaced with the deterministic advisor.
  - **No code splitting** beyond Vite's default; the initial bundle includes all engine logic even for simple profiles.
  - **Type coverage**: `App.tsx` has `any`-prone `useMemo`/`useCallback` patterns (e.g., `void runCounter;` placeholder). `tsc --noEmit` passes currently, but runtime type safety could be tightened.
  - **Missing `server.ts`**: The `package.json` scripts reference `tsx server.ts` and `node server.ts` but the file does not exist. This breaks `npm run dev` and `npm start`.

---

## 4. Security/privacy findings

| Vector | Finding |
|---|---|
| **AI API endpoint** (`/api/analyze-bottleneck`) | `AnalysisSummaryPanel` POSTs function metric + source snippet to `/api/analyze-bottleneck`. No authentication or request validation shown. If this proxies to Google GenAI, every function diagnosis leaks code to an external service. |
| **Gemini API key** (`README.md` line 18, `.env.example` missing) | Users are told to set `GEMINI_API_KEY`. Committing this to repo violates AGPL-3.0 principles and exposes credentials. |
| **Python debugger** (`PythonDebuggerView`) | Makes remote fetch calls to `/api/python-debug/trace` and `/api/python-debug/interact`. Execures user code on a remote CPython backend  -  sandbox escape risk if not properly sandboxed. |
| **Google Fonts preconnect** (`index.html`) | Leaks browsing metadata to `fonts.googleapis.com` and `fonts.gstatic.com`  -  minor but non-trivial for a FOSS privacy-focused project. |
| **lucide-react icons** | SVGs fetched from CDN at runtime; can be replaced with local assets. |
| **Ollama local advisor** (`deterministicAdvisor.ts` line 318) | `queryLocalOllamaAdvisor` optionally calls `http://127.0.0.1:11434`  -  if enabled, requires local Ollama installation. Disabled by default; safe for AGPL distribution. |

**Recommendation**: Replace the `/api/analyze-bottleneck` AI call with the existing `generateDeterministicAdvice` from `deterministicAdvisor.ts` (zero-network, zero-privacy-loss). Remove Gemini API key references. Bundle lucide-react icons or replace with inline SVGs.

---

## 5. Recommendations

### 5.1 Deterministic performance advisor
- **Status**: `src/engine/deterministicAdvisor.ts` already implements a 100% local, zero-network performance advisor (`generateDeterministicAdvice`). It produces `DeterministicAdviceReport` with findings, checklist, tail ratio, and severity scoring.
- **Integration**: Wire it into `FunctionMetricsView` / `AnalysisSummaryPanel` as the default bottleneck explanation backend, replacing the `/api/analyze-bottleneck` AI call.
- **Action**: In `FunctionMetricsView.tsx`, import `generateDeterministicAdvice` and render its `findings` list and `checklist` alongside (or instead of) the `AiBottleneckExplanation` panel. Set `engine: 'deterministic-local'` by default.

### 5.2 Collapsed-stack (.folded) import/export
- **Status**: `src/engine/profileCodec.ts` fully implements:
  - `exportToCollapsedStacks(report)` → Brendan Gregg `.folded` format text.
  - `parseCollapsedStacks(foldedText, options)` → `ProfileReport` from collapsed-stack input (supports CLI benchmarks and pprof-JSON).
  - `exportToPprofJson(report)` → pprofv1 JSON.
  - `parseImportedProfileJson(jsonText)` → unified import from any of the above.
- **Integration**: Add UI controls in `TopBar` or `FunctionMetricsView` for "Import .folded" and "Export .folded". Expose these in the Export Report menu (`WorkspaceUtilities.tsx`).
- **Action**: Add menu items for "Export Collapsed-Stack" and "Import Collapsed-Stark" in the ExportReportMenu component. Wire `parseImportedProfileJson` into the existing profile import flow.

### 5.3 Local polyglot CLI runner
- **Status**: No CLI entry point exists. The profiler engine (`runCodeProfiler`) is designed for browser/react use. A CLI would enable `chronotrace profile --code='...' --language=python --iterations=1000`.
- **Action**: Create `bin/chronotrace` (or `package.json` `cli` entry) that:
  - Reads code from stdin or `--file` flag.
  - Accepts `--language`, `--iterations`, `--input-scale-n`, `--python-version`, `--thread-count`.
  - Calls `runCodeProfiler` via the compiled ESM entry.
  - Outputs JSON (profile report) or pretty-printed KPI summary.
  - Supports `--compare` flag for baseline-vs-current A/B profiling.
- **Bonus**: Integrate `deterministicAdvisor.generateDeterministicAdvice` into the CLI output for automatic optimization recommendations.

### 5.4 Tauri v2 desktop packaging
- **Status**: Currently a web app (Vite + React). No desktop packaging.
- **Action**: Scaffold a Tauri v2 app:
  - **Frontend**: Keep existing React + Vite setup ( Tauri 2 uses Vite internally).
  - **Backend**: Replace the missing `server.ts` / Express with a Tauri Rust binary that:
    - Serves the `/api/analyze-bottleneck` and `/api/python-debug/` endpoints locally (no external network).
    - Provides `pythonDebugClient` functionality (execute CPython in sandboxed subprocess).
    - Reads/writes profile reports to local filesystem.
  - **Permissions**: Request only `shell` (for file exports) and `fs` (for profile persistence). No `window` or `global` access needed beyond what React already uses.
  - **Distribution**: Build a `.appImage` / `.msix` / `.dmg` bundle with AGPL-3.0 license notice.
- **Migration path**: Gradually move API handlers from the missing `server.ts` into the Tauri Rust backend, then remove Express dependency entirely.

---

## Summary Checklist for AGPL-3.0-only FOSS promotion

- [ ] Remove `@google/genai` dependency from `package.json`
- [ ] Remove `express` dependency or implement `server.ts` as internal local API only
- [ ] Remove Google Fonts preconnect + stylesheet from `index.html`; self-host or system-font fallback
- [ ] Remove all AI Studio references from `README.md`
- [ ] Add proper `.env.example` (only non-sensitive vars, e.g., `DISABLE_HMR`)
- [ ] Replace `/api/analyze-bottleneck` AI call with `generateDeterministicAdvice` local advisor
- [ ] Bundle lucide-react icons or replace with inline SVGs for zero-CDN
- [ ] Add collapsed-stack (.folded) import/export UI in Export menu
- [ ] Create CLI entry point (`bin/chronotrace`) for local polyglot profiling
- [ ] Scaffold Tauri v2 desktop packaging; replace Express with Rust backend
- [ ] Ensure `tsc --noEmit` passes with no `any` leaks; tighten type coverage
