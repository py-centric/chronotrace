import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  DEFAULT_OLLAMA_CONFIG,
  LocalOllamaConfig,
  generateDeterministicAdvice,
  queryLocalOllamaAdvisor,
} from '../engine/deterministicAdvisor';
import { LANGUAGES } from '../engine/presets';
import { formatBytes, formatDurationUs } from '../engine/profilerEngine';
import { AiBottleneckExplanation } from '../engine/reportExporter';
import { FunctionMetric, LanguageId, ProfileReport } from '../engine/types';

interface AnalysisSummaryPanelProps {
  report: ProfileReport;
  activeFn: FunctionMetric;
  language: LanguageId;
  sourceLines: string[];
  cachedAnalyses: Record<string, AiBottleneckExplanation>;
  onSaveAnalysis: (fnId: string, explanation: AiBottleneckExplanation) => void;
}

export const AnalysisSummaryPanel: React.FC<AnalysisSummaryPanelProps> = ({
  report,
  activeFn,
  language,
  sourceLines,
  cachedAnalyses,
  onSaveAnalysis,
}) => {
  const [ollamaConfig, setOllamaConfig] = useState<LocalOllamaConfig>(DEFAULT_OLLAMA_CONFIG);
  const [showOllamaPanel, setShowOllamaPanel] = useState<boolean>(false);
  const [loadingFnId, setLoadingFnId] = useState<string | null>(null);
  const [errorByFnId, setErrorByFnId] = useState<Record<string, string>>({});

  const langMeta = LANGUAGES[activeFn.language] ?? LANGUAGES[language];
  const deterministicAdvice = useMemo(
    () => generateDeterministicAdvice(activeFn, report, sourceLines),
    [activeFn, report, sourceLines]
  );

  const activeExplanation = cachedAnalyses[activeFn.id] ?? deterministicAdvice;
  const isOllamaOverride = Boolean(cachedAnalyses[activeFn.id]);
  const isLoading = loadingFnId === activeFn.id;
  const currentError = errorByFnId[activeFn.id] ?? null;

  const handleRunLocalOllama = async () => {
    if (!ollamaConfig.enabled) return;
    setLoadingFnId(activeFn.id);
    setErrorByFnId((prev) => {
      const next = { ...prev };
      delete next[activeFn.id];
      return next;
    });

    try {
      const advice = await queryLocalOllamaAdvisor(
        ollamaConfig,
        activeFn,
        report,
        sourceLines
      );
      onSaveAnalysis(activeFn.id, {
        executiveSummary: advice.executiveSummary,
        cpuAndAlgorithmicDiagnosis: advice.cpuAndAlgorithmicDiagnosis,
        memoryAndAllocatorDiagnosis: advice.memoryAndAllocatorDiagnosis,
        refactoringSteps: advice.refactoringSteps,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to reach local Ollama endpoint.';
      setErrorByFnId((prev) => ({ ...prev, [activeFn.id]: msg }));
    } finally {
      setLoadingFnId(null);
    }
  };

  return (
    <section
      aria-label="Deterministic Performance Advisor"
      className="ct-surface border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900/50 p-5 space-y-4 transition-colors"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3.5">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              {isOllamaOverride ? 'Local Ollama Enhanced' : 'Deterministic Local Advisor'}
            </span>
            <span aria-hidden="true">|</span>
            <span className="font-mono text-slate-700 dark:text-slate-300">
              {activeFn.name}()
            </span>
            <span aria-hidden="true">|</span>
            <span>{langMeta.name}</span>
            <span aria-hidden="true">|</span>
            <span>{activeFn.bottleneckType}</span>
            <span aria-hidden="true">|</span>
            <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
              Risk {deterministicAdvice.severityScore}/100
            </span>
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            Performance &amp; Hotspot Diagnostics (Offline, Zero Telemetry)
          </h3>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowOllamaPanel((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>
              {ollamaConfig.enabled ? 'Ollama Hook: ON' : 'Local Ollama (Optional)'}
            </span>
          </button>

          {ollamaConfig.enabled && (
            <button
              type="button"
              onClick={handleRunLocalOllama}
              disabled={isLoading}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Querying Ollama...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Enhance via Local Ollama</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Optional Local Ollama / BYOK Configuration Drawer (Disabled by Default) */}
      {showOllamaPanel && (
        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={ollamaConfig.enabled}
                onChange={(e) =>
                  setOllamaConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                }
                className="rounded border-slate-300 dark:border-slate-700"
              />
              <span>Enable optional local Ollama / BYOK advisor (default: OFF, zero cloud telemetry)</span>
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Local Endpoint URL
              </label>
              <input
                type="text"
                value={ollamaConfig.endpoint}
                onChange={(e) =>
                  setOllamaConfig((prev) => ({ ...prev, endpoint: e.target.value }))
                }
                placeholder="http://127.0.0.1:11434"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Model Name
              </label>
              <input
                type="text"
                value={ollamaConfig.model}
                onChange={(e) =>
                  setOllamaConfig((prev) => ({ ...prev, model: e.target.value }))
                }
                placeholder="qwen2.5-coder:7b"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
              />
            </div>
          </div>
        </div>
      )}

      {/* Error State (only if optional Ollama hook failed) */}
      {!isLoading && currentError && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-500/40 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-rose-900 dark:text-rose-100">
              Local Ollama Hook Unreachable (Deterministic Findings Still Active)
            </div>
            <p className="mt-0.5 text-rose-700 dark:text-rose-200/90 leading-relaxed">
              {currentError}
            </p>
          </div>
        </div>
      )}

      {/* Deterministic Structured Findings Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {deterministicAdvice.findings.map((finding) => {
          const toneClass =
            finding.severity === 'critical'
              ? 'border-rose-300 dark:border-rose-500/40 bg-rose-50/70 dark:bg-rose-950/30'
              : finding.severity === 'warning'
              ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/25'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950';
          const badgeClass =
            finding.severity === 'critical'
              ? 'text-rose-700 dark:text-rose-300'
              : finding.severity === 'warning'
              ? 'text-amber-700 dark:text-amber-300'
              : 'text-emerald-700 dark:text-emerald-300';

          return (
            <div key={finding.id} className={`p-3 rounded-lg border ${toneClass} space-y-1`}>
              <div className={`text-xs font-semibold flex items-center gap-1.5 ${badgeClass}`}>
                <Cpu className="w-3.5 h-3.5 shrink-0" />
                <span>{finding.title}</span>
              </div>
              <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                {finding.detail}
              </p>
            </div>
          );
        })}
      </div>

      {/* Executive Summary & Root Cause Cards */}
      <div className="space-y-4">
        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
            <span>Executive Bottleneck Summary</span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {formatDurationUs(activeFn.selfTimeUs)} self | {formatBytes(activeFn.selfHeapBytes)} heap | p99/p50 {deterministicAdvice.tailRatio}x
            </span>
          </div>
          <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
            {activeExplanation.executiveSummary}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="text-xs font-semibold text-amber-600 dark:text-amber-400">
              CPU &amp; Algorithmic Root Cause
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {activeExplanation.cpuAndAlgorithmicDiagnosis}
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Memory &amp; Runtime Allocator Impact
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {activeExplanation.memoryAndAllocatorDiagnosis}
            </p>
          </div>
        </div>

        {activeExplanation.refactoringSteps?.length > 0 && (
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-xs font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Optimization Checklist for {langMeta.name}</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              {activeExplanation.refactoringSteps.map((step, idx) => (
                <li key={idx} className="leading-relaxed">
                  {step}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
};
