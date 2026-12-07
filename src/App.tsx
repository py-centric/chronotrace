import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Layers2, Moon, PanelLeftOpen, Sun, Upload, X } from 'lucide-react';
import { CodeBenchSidebar } from './components/CodeBenchSidebar';
import { CompareScalingView } from './components/CompareScalingView';
import { FlameGraphView } from './components/FlameGraphView';
import { FunctionMetricsView } from './components/FunctionMetricsView';
import { KpiSummaryStrip } from './components/KpiSummaryStrip';
import { PythonDebuggerView } from './components/PythonDebuggerView';
import { TimelineTelemetryView } from './components/TimelineTelemetryView';
import { TopBar, WorkspaceTab } from './components/TopBar';
import {
  ExportReportMenu,
  KeyboardShortcutsModal,
  ToastMessage,
  ToastNotification,
} from './components/WorkspaceUtilities';
import {
  CODE_PRESETS,
  DEFAULT_PYTHON_VERSION,
  PYTHON_RUNTIMES,
  getLanguageMetadata,
  getPresetsByLanguage,
} from './engine/presets';
import {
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
export type DesignStyle = 'm3-glass-carbon' | 'classic';
const THEME_STORAGE_KEY = 'chronotrace_theme';
const DESIGN_STYLE_STORAGE_KEY = 'chronotrace_design_style';

export default function App() {
  const initialPreset = CODE_PRESETS[0];
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    } catch {
      // ignore localStorage access errors
    }
    return 'dark';
  });

  const [designStyle, setDesignStyle] = useState<DesignStyle>(() => {
    try {
      const saved = window.localStorage.getItem(DESIGN_STYLE_STORAGE_KEY);
      if (saved === 'm3-glass-carbon' || saved === 'classic') {
        return saved;
      }
    } catch {
      // ignore localStorage access errors
    }
    return 'm3-glass-carbon';
  });

  useEffect(() => {
    const rootEl = document.documentElement;
    if (theme === 'dark') {
      rootEl.classList.add('dark');
      rootEl.classList.remove('light');
    } else {
      rootEl.classList.remove('dark');
      rootEl.classList.add('light');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore localStorage write errors
    }
  }, [theme]);

  useEffect(() => {
    const rootEl = document.documentElement;
    rootEl.setAttribute('data-theme-style', designStyle);
    try {
      window.localStorage.setItem(DESIGN_STYLE_STORAGE_KEY, designStyle);
    } catch {
      // ignore localStorage write errors
    }
  }, [designStyle]);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('metrics');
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [thresholdConfig, setThresholdConfig] = useState<ResourceThresholdConfig>({
    enabled: true,
    maxCpuTimeMs: 500,
    maxPeakHeapKb: 1024,
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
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

  // Compute current profile report deterministically whenever parameters or code change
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
        `${formatDurationUs(currentReport.totalDurationUs)} CPU · ${formatBytes(
          currentReport.peakHeapBytes
        )} peak heap`,
        'success'
      );
    }, 140);
  }, [currentReport.peakHeapBytes, currentReport.totalDurationUs, showToast]);

  // Keyboard shortcuts for power-user profiling navigation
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
      } else if (event.key === '[') {
        event.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      } else if (event.key === '1') {
        setActiveTab('metrics');
      } else if (event.key === '2') {
        setActiveTab('flamegraph');
      } else if (event.key === '3') {
        setActiveTab('timeline');
      } else if (event.key === '4') {
        setActiveTab('compare');
      } else if (event.key === '5') {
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
        ? 'Py_GIL_DISABLED · True multi-core Python threading'
        : `GIL enabled · switchinterval ${spec.gilSwitchIntervalMs.toFixed(1)} ms`,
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
        `${delta.totalTimeDeltaPct}% CPU · ${delta.peakHeapDeltaPct}% Peak Heap`,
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
      `${formatDurationUs(currentReport.totalDurationUs)} CPU · ${formatBytes(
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

  const handleImportProfileFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '');
        const trimmed = text.trim();
        const loaded =
          file.name.endsWith('.json') || trimmed.startsWith('{')
            ? parseImportedProfileJson(text)
            : parseCollapsedStacks(text, { title: file.name });
        setImportedReport(loaded);
        setImportedFileName(file.name);
        setSelectedFunctionId(loaded.functions[0]?.id ?? null);
        showToast(
          `Loaded profile: ${file.name}`,
          `${loaded.functions.length} frames | ${formatDurationUs(loaded.totalDurationUs)}`,
          'success'
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to parse profile file.';
        showToast('Profile import failed', msg, 'info');
      } finally {
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    };
    reader.readAsText(file);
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
      `- Complexity: ${currentReport.overallTimeComplexity} time · ${currentReport.overallSpaceComplexity} space`,
      ``,
      `| Function | Calls | Self CPU | Total CPU | p99 Latency | Heap Alloc | Allocs/op | Big-O |`,
      `| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |`,
      ...currentReport.functions.map(
        (f) =>
          `| ${f.name}() | ${f.calls.toLocaleString()} | ${formatDurationUs(
            f.selfTimeUs
          )} (${f.cpuPercent}%) | ${formatDurationUs(f.totalTimeUs)} | ${
            f.latencyP99Us
          } μs | ${formatBytes(f.selfHeapBytes)} | ${f.allocsPerOp} | ${f.estimatedBigO} |`
      ),
    ];
    if (navigator.clipboard) {
      navigator.clipboard.writeText(lines.join('\n')).catch(() => {});
    }
    setLastExportedFormat('markdown');
    showToast('Copied Markdown summary', 'Ready to paste into docs or PRs', 'success');
    setTimeout(() => setLastExportedFormat(null), 2500);
  };

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleToggleDesignStyle = () => {
    setDesignStyle((prev) => {
      const next = prev === 'm3-glass-carbon' ? 'classic' : 'm3-glass-carbon';
      showToast(
        next === 'm3-glass-carbon'
          ? 'M3 × Liquid Glass × Carbon active'
          : 'Classic Slate theme active',
        next === 'm3-glass-carbon'
          ? 'Tonal elevation, frosted specular glass, and Carbon grid tokens enabled'
          : 'Flat minimal engineering surfaces enabled',
        'info'
      );
      return next;
    });
  };

  const langMeta = getLanguageMetadata(language, pythonVersion);

  return (
    <div
      id="top"
      className="ct-canvas min-h-screen lg:h-screen lg:overflow-hidden overflow-x-hidden flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors"
    >
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onRunBenchmark={handleRunBenchmark}
        isRunning={isRunning}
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

        {/* Main Profiler Telemetry Canvas */}
        <main className="flex-1 min-w-0 p-5 md:p-6 space-y-5 lg:overflow-y-auto">
          {/* Streamlined Context Header & Single-Row Workspace Controls */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="min-w-0 flex-1">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                {sidebarCollapsed && (
                  <>
                    <button
                      type="button"
                      onClick={() => setSidebarCollapsed(false)}
                      aria-label="Expand source sidebar"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      <PanelLeftOpen className="w-3.5 h-3.5" />
                      <span>Show Source</span>
                    </button>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>{langMeta.name}</span>
                <span aria-hidden="true">·</span>
                <span>{activePreset.category}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {iterations.toLocaleString()} iterations @ N = {inputScaleN.toLocaleString()}
                </span>
              </div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-1 text-balance">
                {activePreset.title}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
                {activePreset.description}
              </p>
            </div>

            <div className="flex flex-col items-end gap-2 shrink-0">
              <div
                role="group"
                aria-label="Workspace actions and Export Report"
                className="flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => setShortcutsOpen(true)}
                  aria-label="Keyboard shortcuts"
                  title="Keyboard shortcuts (?)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Keyboard className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Shortcuts</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleDesignStyle}
                  aria-label={`Switch visual theme style (currently ${
                    designStyle === 'm3-glass-carbon' ? 'M3 Glass Carbon' : 'Classic Slate'
                  })`}
                  title="Toggle Material 3 × Liquid Glass × Carbon theme"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    designStyle === 'm3-glass-carbon'
                      ? 'bg-blue-600/12 dark:bg-blue-500/20 border-blue-500/50 text-blue-700 dark:text-blue-200 hover:bg-blue-600/20'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Layers2 className="w-3.5 h-3.5" />
                  <span>{designStyle === 'm3-glass-carbon' ? 'M3 × Glass' : 'Classic'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleTheme}
                  aria-label={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun className="w-3.5 h-3.5 text-amber-400" />
                      <span>Light Mode</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-3.5 h-3.5 text-blue-600" />
                      <span>Dark Mode</span>
                    </>
                  )}
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".folded,.txt,.json"
                  onChange={handleImportProfileFile}
                  className="hidden"
                  aria-label="Import collapsed-stack or JSON profile"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Import real .folded collapsed-stack or ChronoTrace/pprof JSON profile"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Import Profile</span>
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
                  <span className="text-slate-400 dark:text-slate-600 mx-1.5">·</span>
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

          {/* 5-Column Benchmark Summary KPI Strip with Interactive Tooltips & Collapsible Guardrails */}
          <KpiSummaryStrip
            report={currentReport}
            iterations={iterations}
            thresholdConfig={thresholdConfig}
            onChangeThresholdConfig={setThresholdConfig}
            isOptimizedApplied={isOptimizedApplied}
            onApplyOptimization={handleToggleOptimization}
          />

          {/* Active Workspace View */}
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
                  `N = ${nextN.toLocaleString()} · ${nextIters.toLocaleString()} iterations`,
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

      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <ToastNotification toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
