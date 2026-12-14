import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Moon, PanelLeftOpen, Settings, Sun, Upload, X } from 'lucide-react';
import { CodeBenchSidebar } from './components/CodeBenchSidebar';
import { CompareScalingView } from './components/CompareScalingView';
import { FlameGraphView } from './components/FlameGraphView';
import { FunctionMetricsView } from './components/FunctionMetricsView';
import { KpiSummaryStrip } from './components/KpiSummaryStrip';
import { PythonDebuggerView } from './components/PythonDebuggerView';
import { TimelineTelemetryView } from './components/TimelineTelemetryView';
import { TopBar, WORKSPACE_PROJECTS, WorkspaceTab } from './components/TopBar';
import { TraceWaterfallView } from './components/TraceWaterfallView';
import {
  OnboardingBanner,
  SettingsModal,
  TraceImportModal,
} from './components/WorkspaceModals';
import {
  ExportReportMenu,
  KeyboardShortcutsModal,
  ToastMessage,
  ToastNotification,
} from './components/WorkspaceUtilities';
import {
  EnterpriseTrace,
  SAMPLE_ENTERPRISE_TRACES,
  serializeTraceToCsv,
  serializeTraceToMarkdown,
} from './engine/otelTraceEngine';
import {
  CODE_PRESETS,
  DEFAULT_PYTHON_VERSION,
  PYTHON_RUNTIMES,
  getLanguageMetadata,
  getPresetsByLanguage,
} from './engine/presets';
import {
  detectAndParseArtifact,
  exportToCollapsedStacks,
  exportToPprofJson,
  parseCollapsedStacks,
  parseImportedProfileJson,
} from './engine/profileCodec';
import {
  compareProfiles,
  formatBytes,
  formatDurationUs,
  runCodeProfiler,
} from './engine/profilerEngine';
import {
  AiBottleneckExplanation,
  serializeProfileToCsv,
  serializeProfileToJson,
  serializeProfileToPdf,
  triggerFileDownload,
} from './engine/reportExporter';
import { ResourceThresholdConfig } from './engine/resourceThresholds';
import {
  CodePreset,
  LanguageId,
  ProfileReport,
  PythonRuntimeVersion,
} from './engine/types';

export type ThemeMode = 'dark' | 'light';
export type DensityMode = 'comfortable' | 'compact';

const SESSION_STORAGE_KEY = 'chronotrace_session_v2';

interface PersistedSession {
  theme: ThemeMode;
  density: DensityMode;
  workspaceId: string;
  activeTab: WorkspaceTab;
  activeTraceId: string;
  ollamaEndpoint: string;
  ollamaModel: string;
  onboardingDismissed: boolean;
}

const DEFAULT_SESSION: PersistedSession = {
  theme: 'dark',
  density: 'comfortable',
  workspaceId: WORKSPACE_PROJECTS[0].id,
  activeTab: 'waterfall',
  activeTraceId: SAMPLE_ENTERPRISE_TRACES[0].id,
  ollamaEndpoint: 'http://127.0.0.1:11434',
  ollamaModel: 'qwen2.5-coder:7b',
  onboardingDismissed: false,
};

function loadPersistedSession(): PersistedSession {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return DEFAULT_SESSION;
    const parsed = JSON.parse(raw) as Partial<PersistedSession>;
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      density: parsed.density === 'compact' ? 'compact' : 'comfortable',
      workspaceId:
        typeof parsed.workspaceId === 'string' &&
        WORKSPACE_PROJECTS.some((p) => p.id === parsed.workspaceId)
          ? parsed.workspaceId
          : DEFAULT_SESSION.workspaceId,
      activeTab:
        parsed.activeTab &&
        ['waterfall', 'metrics', 'flamegraph', 'timeline', 'compare', 'debugger'].includes(
          parsed.activeTab
        )
          ? parsed.activeTab
          : DEFAULT_SESSION.activeTab,
      activeTraceId:
        typeof parsed.activeTraceId === 'string'
          ? parsed.activeTraceId
          : DEFAULT_SESSION.activeTraceId,
      ollamaEndpoint:
        typeof parsed.ollamaEndpoint === 'string' && parsed.ollamaEndpoint.trim()
          ? parsed.ollamaEndpoint
          : DEFAULT_SESSION.ollamaEndpoint,
      ollamaModel:
        typeof parsed.ollamaModel === 'string' && parsed.ollamaModel.trim()
          ? parsed.ollamaModel
          : DEFAULT_SESSION.ollamaModel,
      onboardingDismissed: Boolean(parsed.onboardingDismissed),
    };
  } catch {
    return DEFAULT_SESSION;
  }
}

export default function App() {
  const initialSession = useMemo(() => loadPersistedSession(), []);
  const initialPreset = CODE_PRESETS[0];

  const [theme, setTheme] = useState<ThemeMode>(initialSession.theme);
  const [density, setDensity] = useState<DensityMode>(initialSession.density);
  const [workspaceId, setWorkspaceId] = useState<string>(initialSession.workspaceId);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialSession.activeTab);
  const [traces, setTraces] = useState<EnterpriseTrace[]>(SAMPLE_ENTERPRISE_TRACES);
  const [activeTraceId, setActiveTraceId] = useState<string>(initialSession.activeTraceId);
  const [ollamaEndpoint, setOllamaEndpoint] = useState<string>(initialSession.ollamaEndpoint);
  const [ollamaModel, setOllamaModel] = useState<string>(initialSession.ollamaModel);
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(
    initialSession.onboardingDismissed
  );

  const [importModalOpen, setImportModalOpen] = useState<boolean>(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);

  useEffect(() => {
    const rootEl = document.documentElement;
    if (theme === 'dark') {
      rootEl.classList.add('dark');
      rootEl.classList.remove('light');
    } else {
      rootEl.classList.remove('dark');
      rootEl.classList.add('light');
    }
    rootEl.setAttribute('data-density', density);
  }, [theme, density]);

  useEffect(() => {
    try {
      const payload: PersistedSession = {
        theme,
        density,
        workspaceId,
        activeTab,
        activeTraceId,
        ollamaEndpoint,
        ollamaModel,
        onboardingDismissed,
      };
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore localStorage write errors
    }
  }, [
    theme,
    density,
    workspaceId,
    activeTab,
    activeTraceId,
    ollamaEndpoint,
    ollamaModel,
    onboardingDismissed,
  ]);

  const [language, setLanguage] = useState<LanguageId>(initialPreset.language);
  const [pythonVersion, setPythonVersion] = useState<PythonRuntimeVersion>(
    DEFAULT_PYTHON_VERSION
  );
  const [threadCount, setThreadCount] = useState<number>(4);
  const [activePreset, setActivePreset] = useState<CodePreset>(initialPreset);
  const [code, setCode] = useState<string>(initialPreset.code);
  const [iterations, setIterations] = useState<number>(initialPreset.defaultIterations);
  const [inputScaleN, setInputScaleN] = useState<number>(initialPreset.defaultInputN);
  const [isOptimizedApplied, setIsOptimizedApplied] = useState<boolean>(false);
  const [baselineReport, setBaselineReport] = useState<ProfileReport | null>(null);
  const [selectedFunctionId, setSelectedFunctionId] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [runCounter, setRunCounter] = useState<number>(0);
  const [cachedAiAnalyses, setCachedAiAnalyses] = useState<
    Record<string, AiBottleneckExplanation>
  >({});
  const [lastExportedFormat, setLastExportedFormat] = useState<
    'pdf' | 'json' | 'csv' | 'folded' | 'pprof' | 'markdown' | null
  >(null);
  const [importedReport, setImportedReport] = useState<ProfileReport | null>(null);
  const [importedFileName, setImportedFileName] = useState<string | null>(null);
  const [collectorAutoPoll, setCollectorAutoPoll] = useState<boolean>(false);
  const [collectorSeq, setCollectorSeq] = useState<number>(0);
  const [collectorStatus, setCollectorStatus] = useState<'idle' | 'connected' | 'offline'>('idle');
  const [thresholdConfig, setThresholdConfig] = useState<ResourceThresholdConfig>({
    enabled: true,
    maxCpuTimeMs: 500,
    maxPeakHeapKb: 1024,
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (title: string, detail?: string, tone: 'info' | 'success' = 'info') => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), title, detail, tone });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 3200);
    },
    []
  );

  const computedReport = useMemo(() => {
    void runCounter;
    return runCodeProfiler({
      code,
      language,
      iterations,
      inputScaleN,
      presetId: activePreset.id,
      pythonVersion,
      threadCount,
    });
  }, [code, language, iterations, inputScaleN, activePreset.id, pythonVersion, threadCount, runCounter]);

  const currentReport = importedReport ?? computedReport;

  const effectiveSelectedFnId =
    selectedFunctionId && currentReport.functions.some((f) => f.id === selectedFunctionId)
      ? selectedFunctionId
      : currentReport.functions[0]?.id ?? null;

  const baselineDelta = useMemo(() => {
    if (!baselineReport) return null;
    return compareProfiles(baselineReport, currentReport);
  }, [baselineReport, currentReport]);

  const handleRunBenchmark = useCallback(() => {
    setIsRunning(true);
    setRunCounter((c) => c + 1);
    setTimeout(() => {
      setIsRunning(false);
      showToast(
        'Benchmark completed',
        `${formatDurationUs(currentReport.totalDurationUs)} CPU | ${formatBytes(
          currentReport.peakHeapBytes
        )} peak heap`,
        'success'
      );
    }, 140);
  }, [currentReport.peakHeapBytes, currentReport.totalDurationUs, showToast]);

  const handleChangeWorkspace = (nextWorkspaceId: string) => {
    setWorkspaceId(nextWorkspaceId);
    const proj = WORKSPACE_PROJECTS.find((p) => p.id === nextWorkspaceId);
    if (nextWorkspaceId === 'payments-core') {
      setActiveTraceId('checkout-payment-pipeline');
    } else if (nextWorkspaceId === 'ai-inference') {
      setActiveTraceId('rag-vector-inference');
    } else if (nextWorkspaceId === 'platform-edge') {
      setActiveTraceId('checkout-payment-optimized');
    }
    if (proj) {
      showToast(`Switched workspace: ${proj.name}`, `Profile: ${proj.profile}`, 'info');
    }
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditingField =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        handleRunBenchmark();
        return;
      }

      if (isEditingField) return;

      if (event.key === '?' || (event.shiftKey && event.key === '/')) {
        event.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (event.key === 'i') {
        event.preventDefault();
        setImportModalOpen(true);
      } else if (event.key === ',') {
        event.preventDefault();
        setSettingsModalOpen(true);
      } else if (event.key === '[') {
        event.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      } else if (event.key === '1') {
        setActiveTab('waterfall');
      } else if (event.key === '2') {
        setActiveTab('metrics');
      } else if (event.key === '3') {
        setActiveTab('flamegraph');
      } else if (event.key === '4') {
        setActiveTab('timeline');
      } else if (event.key === '5') {
        setActiveTab('compare');
      } else if (event.key === '6') {
        setActiveTab('debugger');
      } else if (
        (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
        currentReport.functions.length > 1
      ) {
        event.preventDefault();
        const idx = currentReport.functions.findIndex(
          (f) => f.id === effectiveSelectedFnId
        );
        const safeIdx = idx === -1 ? 0 : idx;
        const nextIdx =
          event.key === 'ArrowDown'
            ? (safeIdx + 1) % currentReport.functions.length
            : (safeIdx - 1 + currentReport.functions.length) %
              currentReport.functions.length;
        setSelectedFunctionId(currentReport.functions[nextIdx].id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentReport.functions, effectiveSelectedFnId, handleRunBenchmark]);

  const handleSelectLanguage = (newLang: LanguageId) => {
    const presets = getPresetsByLanguage(newLang);
    const nextPreset = presets[0];
    setLanguage(newLang);
    setActivePreset(nextPreset);
    setCode(nextPreset.code);
    setIterations(nextPreset.defaultIterations);
    setInputScaleN(nextPreset.defaultInputN);
    setIsOptimizedApplied(false);
    setBaselineReport(null);
    setSelectedFunctionId(null);
  };

  const handleSelectPreset = (preset: CodePreset) => {
    setActivePreset(preset);
    setCode(preset.code);
    setIterations(preset.defaultIterations);
    setInputScaleN(preset.defaultInputN);
    setIsOptimizedApplied(false);
    setBaselineReport(null);
    setSelectedFunctionId(null);
  };

  const handleChangePythonVersion = (nextVersion: PythonRuntimeVersion) => {
    const spec = PYTHON_RUNTIMES[nextVersion];
    setPythonVersion(nextVersion);
    showToast(
      `Switched to ${spec.label}`,
      spec.isFreeThreaded
        ? 'Py_GIL_DISABLED | True multi-core Python threading'
        : `GIL enabled | switchinterval ${spec.gilSwitchIntervalMs.toFixed(1)} ms`,
      spec.isFreeThreaded ? 'success' : 'info'
    );
  };

  const handleToggleOptimization = () => {
    if (!isOptimizedApplied) {
      const prevReport = baselineReport ?? currentReport;
      if (!baselineReport) {
        setBaselineReport(currentReport);
      }
      const nextReport = runCodeProfiler({
        code: activePreset.optimizedCode,
        language,
        iterations,
        inputScaleN,
        presetId: activePreset.id,
        pythonVersion,
        threadCount,
      });
      const delta = compareProfiles(prevReport, nextReport);
      setCode(activePreset.optimizedCode);
      setIsOptimizedApplied(true);
      showToast(
        'Optimization applied',
        `${delta.totalTimeDeltaPct}% CPU | ${delta.peakHeapDeltaPct}% Peak Heap`,
        'success'
      );
    } else {
      setCode(activePreset.code);
      setIsOptimizedApplied(false);
      showToast('Restored unoptimized source', activePreset.title, 'info');
    }
  };

  const handleRunAutoABComparison = () => {
    const unoptReport = runCodeProfiler({
      code: activePreset.code,
      language,
      iterations,
      inputScaleN,
      presetId: activePreset.id,
      pythonVersion,
      threadCount,
    });
    setBaselineReport(unoptReport);
    setCode(activePreset.optimizedCode);
    setIsOptimizedApplied(true);
    setActiveTab('compare');
    showToast('A/B differential comparison ready', 'Baseline pinned vs optimized', 'success');
  };

  const handlePinBaseline = () => {
    setBaselineReport(currentReport);
    showToast(
      'Baseline profile pinned',
      `${formatDurationUs(currentReport.totalDurationUs)} CPU | ${formatBytes(
        currentReport.peakHeapBytes
      )} Heap`,
      'info'
    );
  };

  const handleSaveAiAnalysis = (fnId: string, explanation: AiBottleneckExplanation) => {
    setCachedAiAnalyses((prev) => ({
      ...prev,
      [fnId]: explanation,
    }));
  };

  const handleImportTrace = (trace: EnterpriseTrace) => {
    setTraces((prev) => {
      const exists = prev.some((t) => t.id === trace.id);
      return exists ? prev : [trace, ...prev];
    });
    setActiveTraceId(trace.id);
    setActiveTab('waterfall');
    showToast(
      `Loaded OTel Trace: ${trace.name}`,
      `${trace.spans.length} spans | ${trace.totalDurationMs.toFixed(1)} ms`,
      'success'
    );
  };

  const handleImportArtifact = useCallback(
    (rawText: string, fileName: string) => {
      try {
        const parsed = detectAndParseArtifact(rawText, fileName);
        if (parsed.kind === 'trace') {
          setTraces((prev) => (prev.some((t) => t.id === parsed.trace.id) ? prev : [parsed.trace, ...prev]));
          setActiveTraceId(parsed.trace.id);
          setActiveTab('waterfall');
          showToast(
            `Loaded Trace: ${parsed.trace.name}`,
            `${parsed.trace.spans.length} spans | ${parsed.trace.totalDurationMs.toFixed(1)} ms`,
            'success'
          );
          return;
        }
        setImportedReport(parsed.report);
        setImportedFileName(fileName);
        setSelectedFunctionId(parsed.report.functions[0]?.id ?? null);
        if (parsed.trace) {
          setTraces((prev) => [parsed.trace!, ...prev]);
          setActiveTraceId(parsed.trace.id);
        }
        setActiveTab('metrics');
        showToast(
          `Loaded profile: ${fileName}`,
          `${parsed.report.functions.length} frames | ${formatDurationUs(parsed.report.totalDurationUs)}`,
          'success'
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to parse artifact.';
        showToast('Artifact import failed', msg, 'info');
      }
    },
    [showToast]
  );

  const handleFetchCollectorLatest = useCallback(
    async (manual = true) => {
      try {
        const res = await fetch('http://127.0.0.1:8199/api/latest', {
          signal: AbortSignal.timeout(2500),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          seq?: number;
          filename?: string | null;
          payload?: string | null;
        };
        setCollectorStatus('connected');
        const nextSeq = Number(data.seq ?? 0);
        if (nextSeq > collectorSeq && typeof data.payload === 'string' && data.payload.trim()) {
          setCollectorSeq(nextSeq);
          handleImportArtifact(data.payload, data.filename ?? `collector-${nextSeq}.json`);
        } else if (manual) {
          showToast('Collector connected', nextSeq === 0 ? 'Waiting for pushed profiles' : `Already at seq=${nextSeq}`, 'info');
        }
      } catch {
        setCollectorStatus('offline');
        if (manual) {
          showToast('Collector offline', 'Run: python3 cli/chronotrace_cli.py serve --port 8199', 'info');
        }
      }
    },
    [collectorSeq, handleImportArtifact, showToast]
  );

  useEffect(() => {
    if (!collectorAutoPoll) return;
    void handleFetchCollectorLatest(false);
    const id = window.setInterval(() => {
      void handleFetchCollectorLatest(false);
    }, 2000);
    return () => window.clearInterval(id);
  }, [collectorAutoPoll, handleFetchCollectorLatest]);

  const handleImportProfileFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      handleImportArtifact(String(reader.result ?? ''), file.name);
    };
    reader.readAsText(file);
  };

  const handleDownloadPdf = () => {
    const pdfDocument = serializeProfileToPdf(currentReport, activePreset, cachedAiAnalyses);
    triggerFileDownload(
      pdfDocument,
      `chronotrace-${currentReport.language}-${activePreset.id}.pdf`,
      'application/pdf'
    );
    setLastExportedFormat('pdf');
    showToast('Downloaded PDF report', `chronotrace-${currentReport.language}-${activePreset.id}.pdf`, 'success');
    setTimeout(() => setLastExportedFormat(null), 2500);
  };

  const handleDownloadJson = () => {
    const jsonString = serializeProfileToJson(currentReport, cachedAiAnalyses);
    triggerFileDownload(
      jsonString,
      `chronotrace-${currentReport.language}-${activePreset.id}.json`,
      'application/json'
    );
    setLastExportedFormat('json');
    showToast('Downloaded JSON report', `chronotrace-${currentReport.language}-${activePreset.id}.json`, 'success');
    setTimeout(() => setLastExportedFormat(null), 2500);
  };

  const handleDownloadCsv = () => {
    const csvString = serializeProfileToCsv(currentReport);
    triggerFileDownload(
      csvString,
      `chronotrace-${currentReport.language}-${activePreset.id}.csv`,
      'text/csv;charset=utf-8;'
    );
    setLastExportedFormat('csv');
    showToast('Downloaded CSV report', `chronotrace-${currentReport.language}-${activePreset.id}.csv`, 'success');
    setTimeout(() => setLastExportedFormat(null), 2500);
  };

  const handleDownloadFolded = () => {
    const folded = exportToCollapsedStacks(currentReport);
    triggerFileDownload(
      folded,
      `chronotrace-${currentReport.language}-${activePreset.id}.folded`,
      'text/plain;charset=utf-8;'
    );
    setLastExportedFormat('folded');
    showToast(
      'Downloaded collapsed stacks (.folded)',
      `chronotrace-${currentReport.language}-${activePreset.id}.folded`,
      'success'
    );
    setTimeout(() => setLastExportedFormat(null), 2500);
  };

  const handleDownloadPprofJson = () => {
    const pprofJson = exportToPprofJson(currentReport);
    triggerFileDownload(
      pprofJson,
      `chronotrace-${currentReport.language}-${activePreset.id}.pprof.json`,
      'application/json'
    );
    setLastExportedFormat('pprof');
    showToast(
      'Downloaded pprof-JSON profile',
      `chronotrace-${currentReport.language}-${activePreset.id}.pprof.json`,
      'success'
    );
    setTimeout(() => setLastExportedFormat(null), 2500);
  };

  const handleCopyMarkdown = () => {
    const langMetaCurrent = getLanguageMetadata(
      currentReport.language,
      currentReport.pythonVersion
    );
    const lines = [
      `# ChronoTrace Performance Benchmark Report`,
      `- Language Runtime: ${langMetaCurrent.name} (${langMetaCurrent.runtimeName})`,
      `- Workload: ${activePreset.title} (${currentReport.iterations.toLocaleString()} iterations, N=${currentReport.inputScaleN})`,
      `- Total CPU Duration: ${formatDurationUs(currentReport.totalDurationUs)}`,
      `- Peak Heap Memory: ${formatBytes(currentReport.peakHeapBytes)}`,
      `- Throughput: ${currentReport.throughputOpsPerSec.toLocaleString()} ops/sec`,
      `- Complexity: ${currentReport.overallTimeComplexity} time | ${currentReport.overallSpaceComplexity} space`,
      ``,
      `| Function | Calls | Self CPU | Total CPU | p99 Latency | Heap Alloc | Allocs/op | Big-O |`,
      `| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |`,
      ...currentReport.functions.map(
        (f) =>
          `| ${f.name}() | ${f.calls.toLocaleString()} | ${formatDurationUs(
            f.selfTimeUs
          )} (${f.cpuPercent}%) | ${formatDurationUs(f.totalTimeUs)} | ${
            f.latencyP99Us
          } us | ${formatBytes(f.selfHeapBytes)} | ${f.allocsPerOp} | ${f.estimatedBigO} |`
      ),
    ];
    if (navigator.clipboard) {
      navigator.clipboard.writeText(lines.join('\n')).catch(() => {});
    }
    setLastExportedFormat('markdown');
    showToast('Copied Markdown summary', 'Ready to paste into docs or PRs', 'success');
    setTimeout(() => setLastExportedFormat(null), 2500);
  };

  const handleExportTraceJson = (trace: EnterpriseTrace) => {
    triggerFileDownload(
      JSON.stringify(trace, null, 2),
      `chronotrace-otel-${trace.id}.json`,
      'application/json'
    );
    showToast('Exported OTel Trace JSON', `chronotrace-otel-${trace.id}.json`, 'success');
  };

  const handleExportTraceCsv = (trace: EnterpriseTrace) => {
    triggerFileDownload(
      serializeTraceToCsv(trace),
      `chronotrace-otel-${trace.id}.csv`,
      'text/csv;charset=utf-8;'
    );
    showToast('Exported OTel Trace CSV', `chronotrace-otel-${trace.id}.csv`, 'success');
  };

  const handleExportTraceMarkdown = (trace: EnterpriseTrace) => {
    const md = serializeTraceToMarkdown(trace);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(md).catch(() => {});
    }
    triggerFileDownload(
      md,
      `chronotrace-otel-${trace.id}.md`,
      'text/markdown;charset=utf-8;'
    );
    showToast('Exported Trace Markdown Report', `chronotrace-otel-${trace.id}.md`, 'success');
  };

  const handleResetSession = () => {
    try {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }
    setTheme(DEFAULT_SESSION.theme);
    setDensity(DEFAULT_SESSION.density);
    setWorkspaceId(DEFAULT_SESSION.workspaceId);
    setActiveTab(DEFAULT_SESSION.activeTab);
    setTraces(SAMPLE_ENTERPRISE_TRACES);
    setActiveTraceId(DEFAULT_SESSION.activeTraceId);
    setOllamaEndpoint(DEFAULT_SESSION.ollamaEndpoint);
    setOllamaModel(DEFAULT_SESSION.ollamaModel);
    setOnboardingDismissed(false);
    setImportedReport(null);
    setImportedFileName(null);
    showToast('Session state reset', 'Restored default enterprise workspace settings', 'info');
  };

  const langMeta = getLanguageMetadata(language, pythonVersion);
  const activeProject =
    WORKSPACE_PROJECTS.find((p) => p.id === workspaceId) ?? WORKSPACE_PROJECTS[0];

  return (
    <div
      id="top"
      className="ct-canvas min-h-screen lg:h-screen lg:overflow-hidden overflow-x-hidden flex flex-col text-slate-900 dark:text-slate-100 transition-colors"
    >
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onRunBenchmark={handleRunBenchmark}
        isRunning={isRunning}
        workspaceId={workspaceId}
        onChangeWorkspace={handleChangeWorkspace}
        onOpenSettings={() => setSettingsModalOpen(true)}
      />

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {!sidebarCollapsed && (
          <CodeBenchSidebar
            language={language}
            onSelectLanguage={handleSelectLanguage}
            pythonVersion={pythonVersion}
            onChangePythonVersion={handleChangePythonVersion}
            threadCount={threadCount}
            onChangeThreadCount={setThreadCount}
            activePreset={activePreset}
            onSelectPreset={handleSelectPreset}
            code={code}
            onChangeCode={(updated) => setCode(updated)}
            onResetCode={() => {
              setCode(isOptimizedApplied ? activePreset.optimizedCode : activePreset.code);
              showToast('Reset source buffer', 'Restored preset code', 'info');
            }}
            iterations={iterations}
            onChangeIterations={setIterations}
            inputScaleN={inputScaleN}
            onChangeInputScaleN={setInputScaleN}
            isOptimizedApplied={isOptimizedApplied}
            onToggleOptimization={handleToggleOptimization}
            hasBaseline={Boolean(baselineReport)}
            onPinBaseline={handlePinBaseline}
            functions={currentReport.functions}
            selectedFunctionId={effectiveSelectedFnId}
            onSelectFunction={setSelectedFunctionId}
            onCollapseSidebar={() => setSidebarCollapsed(true)}
          />
        )}

        <main className="flex-1 min-w-0 p-5 md:p-6 space-y-5 lg:overflow-y-auto">
          <OnboardingBanner
            visible={!onboardingDismissed}
            onDismiss={() => setOnboardingDismissed(true)}
            onOpenWaterfall={() => {
              setActiveTab('waterfall');
              setOnboardingDismissed(true);
            }}
            onLoadSampleTrace={() => handleImportTrace(SAMPLE_ENTERPRISE_TRACES[0])}
            onOpenImport={() => setImportModalOpen(true)}
          />

          {/* Context Header & Enterprise Workspace Actions */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="min-w-0 flex-1">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                {sidebarCollapsed && (
                  <>
                    <button
                      type="button"
                      onClick={() => setSidebarCollapsed(false)}
                      aria-label="Expand source sidebar"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                    >
                      <PanelLeftOpen className="w-3.5 h-3.5" />
                      <span>Show Source</span>
                    </button>
                    <span aria-hidden="true">|</span>
                  </>
                )}
                <span className="font-semibold text-violet-700 dark:text-violet-400">
                  {activeProject.name}
                </span>
                <span aria-hidden="true">|</span>
                <span className="font-mono">{activeProject.profile}</span>
                <span aria-hidden="true">|</span>
                <span>{langMeta.name}</span>
                <span aria-hidden="true">|</span>
                <span className="font-mono tabular-nums">
                  {iterations.toLocaleString()} iters @ N={inputScaleN.toLocaleString()}
                </span>
              </div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-1">
                {activeTab === 'waterfall'
                  ? 'Distributed Trace Waterfall & Root-Cause Inspector'
                  : activePreset.title}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
                {activeTab === 'waterfall'
                  ? 'End-to-end OpenTelemetry span waterfall, critical-path analysis, p99 latency histograms, trace diffing, and local AI root-cause synthesis.'
                  : activePreset.description}
              </p>
            </div>

            <div className="flex flex-col items-end gap-2 shrink-0">
              <div
                role="group"
                aria-label="Workspace actions and Export Report"
                className="flex flex-wrap items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => setShortcutsOpen(true)}
                  aria-label="Keyboard shortcuts"
                  title="Keyboard shortcuts (?)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#111626] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Keyboard className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Shortcuts</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSettingsModalOpen(true)}
                  aria-label="Settings"
                  title="Workspace settings (,)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#111626] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Settings</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                  aria-label={`Switch to ${theme === 'dark' ? 'Daylight Ivory' : 'Obsidian Dark'} theme`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-100 bg-white dark:bg-[#111626] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun className="w-3.5 h-3.5 text-amber-400" />
                      <span>Daylight</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-3.5 h-3.5 text-violet-700" />
                      <span>Obsidian</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  title="Import OpenTelemetry JSON, .folded stacks, or pprof JSON (i)"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-100 bg-white dark:bg-[#111626] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                  <span>Import Trace</span>
                </button>

                <ExportReportMenu
                  onDownloadPdf={handleDownloadPdf}
                  onDownloadJson={handleDownloadJson}
                  onDownloadCsv={handleDownloadCsv}
                  onDownloadFolded={handleDownloadFolded}
                  onDownloadPprofJson={handleDownloadPprofJson}
                  onCopyMarkdown={handleCopyMarkdown}
                  lastExportedFormat={lastExportedFormat}
                />
              </div>

              {importedReport && importedFileName && (
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-700 dark:text-emerald-300">
                  <span className="font-mono font-semibold">
                    Imported: {importedFileName}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setImportedReport(null);
                      setImportedFileName(null);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold hover:underline cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                </div>
              )}

              {baselineReport && baselineDelta && (
                <div className="text-xs font-mono tabular-nums text-right">
                  <span className="text-slate-500 dark:text-slate-400 mr-2">Baseline Delta:</span>
                  <span
                    className={
                      baselineDelta.totalTimeDeltaPct <= 0
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'text-rose-600 dark:text-rose-400 font-semibold'
                    }
                  >
                    {baselineDelta.totalTimeDeltaPct > 0 ? '+' : ''}
                    {baselineDelta.totalTimeDeltaPct}% CPU
                  </span>
                  <span className="text-slate-400 dark:text-slate-600 mx-1.5">|</span>
                  <span
                    className={
                      baselineDelta.peakHeapDeltaPct <= 0
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'text-rose-600 dark:text-rose-400 font-semibold'
                    }
                  >
                    {baselineDelta.peakHeapDeltaPct > 0 ? '+' : ''}
                    {baselineDelta.peakHeapDeltaPct}% Heap
                  </span>
                </div>
              )}
            </div>
          </div>

          <KpiSummaryStrip
            report={currentReport}
            iterations={iterations}
            thresholdConfig={thresholdConfig}
            onChangeThresholdConfig={setThresholdConfig}
            isOptimizedApplied={isOptimizedApplied}
            onApplyOptimization={handleToggleOptimization}
          />

          {activeTab === 'waterfall' && (
            <TraceWaterfallView
              traces={traces}
              activeTraceId={activeTraceId}
              onSelectTrace={setActiveTraceId}
              onOpenImportModal={() => setImportModalOpen(true)}
              ollamaEndpoint={ollamaEndpoint}
              ollamaModel={ollamaModel}
              onExportTraceJson={handleExportTraceJson}
              onExportTraceCsv={handleExportTraceCsv}
              onExportTraceMarkdown={handleExportTraceMarkdown}
            />
          )}

          {activeTab === 'metrics' && (
            <FunctionMetricsView
              report={currentReport}
              functions={currentReport.functions}
              language={language}
              languageBreakdown={currentReport.languageBreakdown}
              totalFfiOverheadUs={currentReport.totalFfiOverheadUs}
              crossLanguageCallsCount={currentReport.crossLanguageCallsCount}
              sourceLines={currentReport.sourceLines}
              selectedFunctionId={effectiveSelectedFnId}
              onSelectFunction={setSelectedFunctionId}
              onApplyPresetOptimization={handleToggleOptimization}
              isOptimizedApplied={isOptimizedApplied}
              cachedAiAnalyses={cachedAiAnalyses}
              onSaveAiAnalysis={handleSaveAiAnalysis}
              onOpenFlameGraph={() => setActiveTab('flamegraph')}
              onChangePythonVersion={handleChangePythonVersion}
            />
          )}

          {activeTab === 'flamegraph' && (
            <FlameGraphView
              flameGraph={currentReport.flameGraph}
              functions={currentReport.functions}
              selectedFunctionId={effectiveSelectedFnId}
              onSelectFunction={setSelectedFunctionId}
            />
          )}

          {activeTab === 'timeline' && (
            <TimelineTelemetryView
              report={currentReport}
              onChangePythonVersion={handleChangePythonVersion}
            />
          )}

          {activeTab === 'compare' && (
            <CompareScalingView
              currentReport={currentReport}
              baselineReport={baselineReport}
              activePreset={activePreset}
              onRunAutoABComparison={handleRunAutoABComparison}
              onDownloadPdf={handleDownloadPdf}
              onDownloadJson={handleDownloadJson}
              onDownloadCsv={handleDownloadCsv}
              onSelectScaleAndIterations={(nextN, nextIters) => {
                setInputScaleN(nextN);
                setIterations(nextIters);
                showToast(
                  'Loaded heatmap coordinate',
                  `N = ${nextN.toLocaleString()} | ${nextIters.toLocaleString()} iterations`,
                  'success'
                );
              }}
            />
          )}

          {activeTab === 'debugger' && (
            <PythonDebuggerView
              language={language}
              code={code}
              activePreset={activePreset}
              onSwitchToPython={() => handleSelectLanguage('python')}
              onChangeCode={(updated) => setCode(updated)}
            />
          )}
        </main>
      </div>

      <TraceImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImportTrace={handleImportTrace}
        onImportProfileFile={handleImportProfileFile}
        onImportArtifact={handleImportArtifact}
        collectorAutoPoll={collectorAutoPoll}
        onToggleCollectorAutoPoll={setCollectorAutoPoll}
        onFetchCollectorLatest={() => handleFetchCollectorLatest(true)}
        collectorStatus={collectorStatus}
        collectorSeq={collectorSeq}
      />

      <SettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        theme={theme}
        onChangeTheme={setTheme}
        density={density}
        onChangeDensity={setDensity}
        ollamaEndpoint={ollamaEndpoint}
        ollamaModel={ollamaModel}
        onChangeOllamaEndpoint={setOllamaEndpoint}
        onChangeOllamaModel={setOllamaModel}
        thresholdConfig={thresholdConfig}
        onChangeThresholdConfig={setThresholdConfig}
        onResetSession={handleResetSession}
      />

      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <ToastNotification toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
