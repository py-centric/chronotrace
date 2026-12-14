import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  FileJson,
  Moon,
  RefreshCcw,
  RotateCcw,
  Settings,
  Sparkles,
  Sun,
  Terminal,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import {
  EnterpriseTrace,
  SAMPLE_ENTERPRISE_TRACES,
  parseOtelJson,
} from '../engine/otelTraceEngine';
import {
  detectAndParseArtifact,
} from '../engine/realProfileParsers';
import { ResourceThresholdConfig } from '../engine/resourceThresholds';

interface TraceImportModalProps {
  open: boolean;
  onClose: () => void;
  onImportTrace: (trace: EnterpriseTrace) => void;
  onImportProfileFile: (file: File) => void;
  onImportArtifact?: (rawText: string, fileName: string) => void;
  collectorAutoPoll?: boolean;
  onToggleCollectorAutoPoll?: (enabled: boolean) => void;
  onFetchCollectorLatest?: () => Promise<void> | void;
  collectorStatus?: 'idle' | 'connected' | 'offline';
  collectorSeq?: number;
}

type ImportModalTab = 'upload' | 'recipes' | 'collector';

const PROFILING_RECIPES: Array<{ title: string; cmd: string; notes: string }> = [
  {
    title: 'Python Project / Script / pytest (cProfile + tracemalloc + live push)',
    cmd: 'python3 cli/chronotrace_cli.py profile --push -- python3 your_script.py',
    notes: 'Works with python3, pytest, or uv run pytest; captures real call stacks, self/total time, and peak heap.',
  },
  {
    title: 'Node.js or Bun App (.cpuprofile + V8 samples)',
    cmd: 'python3 cli/chronotrace_cli.py profile --push -- bun run your_script.ts',
    notes: 'Injects --cpu-prof automatically (or run node --cpu-prof and drop the *.cpuprofile file here).',
  },
  {
    title: 'Rust / Go / Native Binary (multi-run POSIX wait4 timing & RSS)',
    cmd: 'python3 cli/chronotrace_cli.py profile --runs 5 --push -- cargo test --release',
    notes: 'Captures real wall, user/sys CPU, p50/p95 latency, and peak RSS. Also accepts go tool pprof / Speedscope JSON.',
  },
  {
    title: 'Chrome Performance / VizTracer / PyTorch Trace Events',
    cmd: 'viztracer -o trace.json -- your_script.py',
    notes: 'Drop trace.json here or export Performance trace from Chrome DevTools; renders Flame Graph and Waterfall.',
  },
  {
    title: 'Start Live Local Collector Daemon (:8199)',
    cmd: 'python3 cli/chronotrace_cli.py serve --port 8199',
    notes: 'Receives live --push uploads from your terminal while keeping 100% of telemetry on 127.0.0.1.',
  },
];

export const TraceImportModal: React.FC<TraceImportModalProps> = ({
  open,
  onClose,
  onImportTrace,
  onImportProfileFile,
  onImportArtifact,
  collectorAutoPoll = false,
  onToggleCollectorAutoPoll,
  onFetchCollectorLatest,
  collectorStatus = 'idle',
  collectorSeq = 0,
}) => {
  const [activeTab, setActiveTab] = useState<ImportModalTab>('upload');
  const [rawJson, setRawJson] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const routeRawText = (text: string, label: string) => {
    if (onImportArtifact) {
      onImportArtifact(text, label);
      return;
    }
    const trace = parseOtelJson(text, label);
    onImportTrace(trace);
  };

  const handleFile = (file: File) => {
    setError(null);
    const fileName = file.name.toLowerCase();
    const supported = ['.json', '.folded', '.cpuprofile', '.txt'];
    if (!supported.some((ext) => fileName.endsWith(ext))) {
      setError('Choose a .json, .cpuprofile, .folded, or .txt profile/trace file.');
      return;
    }
    if (!onImportArtifact && fileName.endsWith('.folded')) {
      onImportProfileFile(file);
      onClose();
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '');
        detectAndParseArtifact(text, file.name);
        routeRawText(text, file.name);
        setRawJson('');
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to parse uploaded artifact.');
      }
    };
    reader.onerror = () => setError(`Unable to read ${file.name}. Please try again.`);
    reader.readAsText(file);
  };

  const handlePasteImport = () => {
    setError(null);
    try {
      detectAndParseArtifact(rawJson, 'Pasted Artifact');
      routeRawText(rawJson, 'Pasted Artifact');
      setRawJson('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid profile or trace payload.');
    }
  };

  const handleCopyRecipe = (cmd: string, idx: number) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(cmd).catch(() => {});
    }
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1500);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ingest Profile or Trace"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 tabular-nums"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0F1422] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileJson className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Profile a Real Project &amp; Ingest Telemetry
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close trace import modal"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Tabs */}
        <div className="px-5 pt-2.5 border-b border-slate-200 dark:border-slate-800 flex gap-2 text-xs">
          {(
            [
              { id: 'upload', label: 'Upload / Paste' },
              { id: 'recipes', label: 'How to Profile a Project' },
              { id: 'collector', label: 'Live Collector (:8199)' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-2 font-semibold border-b-2 transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'border-violet-600 text-violet-700 dark:text-violet-300'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-4 text-xs overflow-y-auto">
          {activeTab === 'upload' && (
            <>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleFile(f);
                }}
                className={`p-5 rounded-xl border-2 border-dashed text-center space-y-2 transition-colors ${
                  isDragging
                    ? 'border-violet-500 bg-violet-600/10'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]'
                }`}
              >
                <Upload className="w-6 h-6 mx-auto text-violet-600 dark:text-violet-400" />
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Drop .cpuprofile, .folded, Speedscope, Chrome Trace, ChronoTrace JSON, or OTel spans
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Parsed 100% locally in-memory. Zero data leaves your workstation.
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,.folded,.cpuprofile,.txt"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8F7FC] dark:bg-slate-900 font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Browse Local Files
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Load Enterprise Sample Trace
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {SAMPLE_ENTERPRISE_TRACES.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => {
                        onImportTrace(sample);
                        onClose();
                      }}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] hover:border-violet-500/50 text-left flex items-center justify-between transition-colors cursor-pointer"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {sample.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {sample.serviceCount} services | {sample.spans.length} spans | {sample.environment}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs font-semibold text-violet-700 dark:text-violet-400">
                        {sample.totalDurationMs.toFixed(1)} ms
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="ct-paste-otel"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                >
                  Or Paste Raw Profile / Trace JSON / .folded Text
                </label>
                <textarea
                  id="ct-paste-otel"
                  rows={4}
                  value={rawJson}
                  onChange={(e) => setRawJson(e.target.value)}
                  placeholder='{"nodes":[...],"samples":[...]} or "[py] main;work 250"'
                  className="w-full p-2.5 font-mono text-[11px] rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/40 text-rose-700 dark:text-rose-300 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handlePasteImport}
                  disabled={!rawJson.trim()}
                  className="bg-[#5B21B6] hover:bg-[#7C3AED] transition-colors px-4 py-1.5 rounded-lg text-white font-semibold disabled:opacity-50 cursor-pointer"
                >
                  Parse &amp; Load Profile
                </button>
              </div>
            </>
          )}

          {activeTab === 'recipes' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <Terminal className="w-4 h-4 text-violet-500" />
                <span>Run these from your project directory (or push straight into Live Collector):</span>
              </div>
              {PROFILING_RECIPES.map((rec, idx) => (
                <div
                  key={rec.title}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{rec.title}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyRecipe(rec.cmd, idx)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{copiedIdx === idx ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre className="p-2 rounded bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto">
                    {rec.cmd}
                  </pre>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{rec.notes}</p>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'collector' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      Local Collector Endpoint: <span className="font-mono">http://127.0.0.1:8199</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Last synced sequence: <span className="font-mono font-semibold">seq={collectorSeq}</span>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                      collectorStatus === 'connected'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : collectorStatus === 'offline'
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {collectorStatus}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onFetchCollectorLatest?.()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#7C3AED] text-white font-semibold cursor-pointer"
                  >
                    <RefreshCcw className="w-3.5 h-3.5" />
                    <span>Fetch Latest Now</span>
                  </button>

                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={collectorAutoPoll}
                      onChange={(e) => onToggleCollectorAutoPoll?.(e.target.checked)}
                      className="rounded border-slate-400 text-violet-600"
                    />
                    <span className="inline-flex items-center gap-1 font-medium text-slate-800 dark:text-slate-200">
                      <Clock className="w-3.5 h-3.5 text-violet-500" />
                      Auto-Poll every 2s
                    </span>
                  </label>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                <div>1. Start the collector: <code className="font-mono">python3 cli/chronotrace_cli.py serve --port 8199</code></div>
                <div>2. Profile any command live: <code className="font-mono">python3 cli/chronotrace_cli.py profile --push -- python3 my_app.py</code></div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  theme: 'dark' | 'light';
  onChangeTheme: (theme: 'dark' | 'light') => void;
  density: 'comfortable' | 'compact';
  onChangeDensity: (density: 'comfortable' | 'compact') => void;
  ollamaEndpoint: string;
  ollamaModel: string;
  onChangeOllamaEndpoint: (val: string) => void;
  onChangeOllamaModel: (val: string) => void;
  thresholdConfig: ResourceThresholdConfig;
  onChangeThresholdConfig: (cfg: ResourceThresholdConfig) => void;
  onResetSession: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  theme,
  onChangeTheme,
  density,
  onChangeDensity,
  ollamaEndpoint,
  ollamaModel,
  onChangeOllamaEndpoint,
  onChangeOllamaModel,
  thresholdConfig,
  onChangeThresholdConfig,
  onResetSession,
}) => {
  const [probeState, setProbeState] = useState<'idle' | 'testing' | 'ok' | 'offline'>('idle');

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    setProbeState('idle');
  }, [ollamaEndpoint]);

  if (!open) return null;

  const handleTestOllama = async () => {
    setProbeState('testing');
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(`${ollamaEndpoint.replace(/\/+$/, '')}/api/tags`, {
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      setProbeState(res.ok ? 'ok' : 'offline');
    } catch {
      window.clearTimeout(timer);
      setProbeState('offline');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workspace Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 tabular-nums"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0F1422] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              ChronoTrace Enterprise Settings
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-xs">
          {/* Appearance */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Enterprise Surface Theme
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeTheme('dark')}
                className={`p-3 rounded-lg border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                  theme === 'dark'
                    ? 'border-violet-500 bg-violet-600/15 text-slate-900 dark:text-white'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Moon className="w-4 h-4 text-violet-400" />
                <div>
                  <div className="font-semibold">Obsidian Dark</div>
                  <div className="text-[10px] text-slate-500 font-mono">#0B0F19 / #7C3AED</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onChangeTheme('light')}
                className={`p-3 rounded-lg border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                  theme === 'light'
                    ? 'border-violet-600 bg-violet-600/10 text-slate-900 dark:text-white'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sun className="w-4 h-4 text-amber-500" />
                <div>
                  <div className="font-semibold">Daylight Ivory</div>
                  <div className="text-[10px] text-slate-500 font-mono">#F8F7FC / #5B21B6</div>
                </div>
              </button>
            </div>
          </div>

          {/* Density */}
          <div className="flex items-center justify-between">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">Table &amp; Grid Density</div>
              <div className="text-[11px] text-slate-500">Adjust spacing across telemetry views</div>
            </div>
            <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 p-0.5">
              {(['comfortable', 'compact'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChangeDensity(d)}
                  className={`px-3 py-1 rounded-md text-[11px] font-semibold capitalize cursor-pointer ${
                    density === d
                      ? 'bg-[#5B21B6] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          {/* Local Ollama Configuration */}
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Local Ollama AI Endpoint (Optional)
              </div>
              <button
                type="button"
                onClick={handleTestOllama}
                disabled={probeState === 'testing'}
                className="text-[11px] font-semibold text-[#5B21B6] dark:text-violet-400 hover:underline disabled:opacity-60 cursor-pointer"
              >
                {probeState === 'testing' ? 'Testing...' : 'Test Connection'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Endpoint URL</label>
                <input
                  type="text"
                  value={ollamaEndpoint}
                  onChange={(e) => onChangeOllamaEndpoint(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Model Tag</label>
                <input
                  type="text"
                  value={ollamaModel}
                  onChange={(e) => onChangeOllamaModel(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            {probeState === 'ok' && (
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Ollama reachable at {ollamaEndpoint}</span>
              </div>
            )}
            {probeState === 'offline' && (
              <div className="flex items-center gap-1.5 text-[11px] text-amber-600 dark:text-amber-400">
                <WifiOff className="w-3.5 h-3.5" />
                <span>Ollama offline at {ollamaEndpoint}. Deterministic offline engine remains active.</span>
              </div>
            )}
          </div>

          {/* SLA Thresholds */}
          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Max CPU SLA Budget (ms)</label>
              <input
                type="number"
                min={10}
                value={thresholdConfig.maxCpuTimeMs}
                onChange={(e) =>
                  onChangeThresholdConfig({
                    ...thresholdConfig,
                    maxCpuTimeMs: Math.max(10, Number(e.target.value) || 10),
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Max Peak Heap Budget (KB)</label>
              <input
                type="number"
                min={64}
                value={thresholdConfig.maxPeakHeapKb}
                onChange={(e) =>
                  onChangeThresholdConfig({
                    ...thresholdConfig,
                    maxPeakHeapKb: Math.max(64, Number(e.target.value) || 64),
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Session Reset */}
          <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                onResetSession();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Session State</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="bg-[#5B21B6] hover:bg-[#7C3AED] transition-colors px-4 py-1.5 rounded-lg text-white font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface OnboardingBannerProps {
  visible: boolean;
  onDismiss: () => void;
  onLoadSampleTrace: () => void;
  onOpenImport: () => void;
  onOpenWaterfall: () => void;
}

export const OnboardingBanner: React.FC<OnboardingBannerProps> = ({
  visible,
  onDismiss,
  onLoadSampleTrace,
  onOpenImport,
  onOpenWaterfall,
}) => {
  if (!visible) return null;

  return (
    <div className="ct-surface border border-violet-500/35 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-[#F8F7FC] dark:bg-[#0B0F19] tabular-nums">
      <div className="flex items-start gap-2.5 min-w-0">
        <Sparkles className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
        <div className="text-xs">
          <div className="font-bold text-slate-900 dark:text-slate-100">
            Welcome to ChronoTrace Enterprise 2.0 (Offline Distributed Trace &amp; Polyglot Profiler)
          </div>
          <p className="text-slate-600 dark:text-slate-300 mt-0.5">
            Inspect OpenTelemetry span waterfalls, highlight critical paths, diff regressions, or profile Python/Rust/Go/TS codebases with zero cloud telemetry.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onLoadSampleTrace}
          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-[#5B21B6] text-white hover:bg-[#7C3AED] transition-colors cursor-pointer"
        >
          Load Sample OTel Trace
        </button>
        <button
          type="button"
          onClick={onOpenImport}
          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0B0F19] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          Import Trace JSON
        </button>
        <button
          type="button"
          onClick={onOpenWaterfall}
          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0B0F19] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          Open Trace Waterfall
        </button>
        <button
          type="button"
          aria-label="Dismiss welcome banner"
          onClick={onDismiss}
          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
