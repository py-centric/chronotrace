import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileJson,
  Moon,
  RotateCcw,
  Settings,
  Sparkles,
  Sun,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import {
  EnterpriseTrace,
  SAMPLE_ENTERPRISE_TRACES,
  parseOtelJson,
} from '../engine/otelTraceEngine';
import { ResourceThresholdConfig } from '../engine/resourceThresholds';

interface TraceImportModalProps {
  open: boolean;
  onClose: () => void;
  onImportTrace: (trace: EnterpriseTrace) => void;
  onImportProfileFile: (file: File) => void;
}

export const TraceImportModal: React.FC<TraceImportModalProps> = ({
  open,
  onClose,
  onImportTrace,
  onImportProfileFile,
}) => {
  const [rawJson, setRawJson] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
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

  const handleFile = (file: File) => {
    setError(null);
    const fileName = file.name.toLowerCase();
    if (fileName.endsWith('.folded')) {
      onImportProfileFile(file);
      onClose();
      return;
    }
    if (!fileName.endsWith('.json')) {
      setError('Choose a .json OpenTelemetry trace or a .folded stack file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '');
        const trace = parseOtelJson(text, file.name.replace(/\.json$/i, ''));
        onImportTrace(trace);
        setRawJson('');
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to parse uploaded trace file.');
      }
    };
    reader.onerror = () => setError(`Unable to read ${file.name}. Please try again.`);
    reader.readAsText(file);
  };

  const handlePasteImport = () => {
    setError(null);
    try {
      const trace = parseOtelJson(rawJson, 'Pasted OTel Trace');
      onImportTrace(trace);
      setRawJson('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid OpenTelemetry JSON payload.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ingest OpenTelemetry Trace or Profile"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 tabular-nums"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8F7FC] dark:bg-[#0F1422] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileJson className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Ingest OpenTelemetry Trace / Profile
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

        <div className="p-5 space-y-4 text-xs">
          {/* Drag and Drop Zone */}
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
            className={`p-6 rounded-xl border-2 border-dashed text-center space-y-2 transition-colors ${
              isDragging
                ? 'border-violet-500 bg-violet-600/10'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]'
            }`}
          >
            <Upload className="w-6 h-6 mx-auto text-violet-600 dark:text-violet-400" />
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Drag and drop OTLP JSON, flat span JSON, or .folded stacks
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Processed 100% locally in-memory. Zero data leaves your workstation.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".json,.folded"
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

          {/* Sample Enterprise Traces */}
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

          {/* Paste Raw OTel JSON */}
          <div className="space-y-1.5">
            <label
              htmlFor="ct-paste-otel"
              className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              Or Paste Raw OpenTelemetry JSON
            </label>
            <textarea
              id="ct-paste-otel"
              rows={4}
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              placeholder='{"name":"API Trace","spans":[{"spanId":"1","serviceName":"gateway","operationName":"GET /health","startTimeMs":0,"durationMs":14.2,"status":"OK"}]}'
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
              Parse &amp; Inspect Trace
            </button>
          </div>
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
