import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkCheck,
  Code2,
  GitCompare,
  PanelLeftClose,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  LANGUAGES,
  LANGUAGE_LIST,
  PYTHON_RUNTIME_LIST,
  getLanguageMetadata,
  getPresetsByLanguage,
} from '../engine/presets';
import { filterFunctionsByName } from '../engine/profilerEngine';
import {
  CodePreset,
  FunctionMetric,
  LanguageId,
  PythonRuntimeVersion,
} from '../engine/types';
import { CodeDiffViewer } from './CodeDiffViewer';

interface CodeBenchSidebarProps {
  language: LanguageId;
  onSelectLanguage: (lang: LanguageId) => void;
  pythonVersion: PythonRuntimeVersion;
  onChangePythonVersion: (version: PythonRuntimeVersion) => void;
  threadCount: number;
  onChangeThreadCount: (threads: number) => void;
  activePreset: CodePreset;
  onSelectPreset: (preset: CodePreset) => void;
  code: string;
  onChangeCode: (newCode: string) => void;
  onResetCode?: () => void;
  iterations: number;
  onChangeIterations: (iters: number) => void;
  inputScaleN: number;
  onChangeInputScaleN: (scaleN: number) => void;
  isOptimizedApplied: boolean;
  onToggleOptimization: () => void;
  hasBaseline: boolean;
  onPinBaseline: () => void;
  functions: FunctionMetric[];
  selectedFunctionId: string | null;
  onSelectFunction: (fnId: string) => void;
  onCollapseSidebar?: () => void;
}

export const CodeBenchSidebar: React.FC<CodeBenchSidebarProps> = ({
  language,
  onSelectLanguage,
  pythonVersion,
  onChangePythonVersion,
  threadCount,
  onChangeThreadCount,
  activePreset,
  onSelectPreset,
  code,
  onChangeCode,
  onResetCode,
  iterations,
  onChangeIterations,
  inputScaleN,
  onChangeInputScaleN,
  isOptimizedApplied,
  onToggleOptimization,
  hasBaseline,
  onPinBaseline,
  functions,
  selectedFunctionId,
  onSelectFunction,
  onCollapseSidebar,
}) => {
  const [sidebarFunctionQuery, setSidebarFunctionQuery] = useState('');
  const [bufferViewMode, setBufferViewMode] = useState<'editor' | 'diff'>('editor');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const languagePresets = getPresetsByLanguage(language);
  const codeLines = code.split(/\r?\n/);

  const filteredSidebarFunctions = filterFunctionsByName(functions, sidebarFunctionQuery);
  const selectedFn = functions.find((f) => f.id === selectedFunctionId) ?? null;

  const isCodeModified =
    code !== activePreset.code && code !== activePreset.optimizedCode;

  // Auto-scroll editor & synced gutter to the selected function's start line
  useEffect(() => {
    if (bufferViewMode !== 'editor' || !selectedFn || !textareaRef.current) return;
    const lineHeightPx = 20; // leading-5
    const targetTop = Math.max(0, (selectedFn.startLine - 2) * lineHeightPx);
    textareaRef.current.scrollTo({ top: targetTop, behavior: 'smooth' });
    if (gutterRef.current) {
      gutterRef.current.scrollTop = targetTop;
    }
  }, [selectedFn?.id, selectedFn?.startLine, bufferViewMode]);

  const handleEditorScroll = () => {
    if (textareaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  // Map start lines to function metrics for quick inline gutter navigation
  const lineToFnMap = new Map<number, FunctionMetric>();
  for (const fn of functions) {
    lineToFnMap.set(fn.startLine, fn);
  }

  const iterationOptions = Array.from(
    new Set([500, 800, 1000, 1500, 1800, 2000, 2500, 3000, 5000, 10000, iterations])
  ).sort((a, b) => a - b);
  const scaleOptions = Array.from(
    new Set([500, 1000, 1200, 1500, 1600, 2000, 2500, 5000, inputScaleN])
  ).sort((a, b) => a - b);

  return (
    <aside className="ct-sidebar w-full lg:w-[368px] xl:w-[388px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-col lg:h-full lg:overflow-hidden transition-colors">
      {/* Language Selector (5 Single-Language Runtimes + Polyglot Multi-Language System) */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">
              Runtime
            </span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
              {getLanguageMetadata(language, pythonVersion).runtimeName}
            </span>
          </div>
          {onCollapseSidebar && (
            <button
              type="button"
              aria-label="Collapse source sidebar"
              title="Collapse source sidebar ([)"
              onClick={onCollapseSidebar}
              className="hidden lg:inline-flex items-center justify-center p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>
        <div
          role="group"
          aria-label="Select programming language"
          className="grid grid-cols-3 sm:grid-cols-6 gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800"
        >
          {LANGUAGE_LIST.map((lang) => {
            const active = lang.id === language;
            return (
              <button
                key={lang.id}
                type="button"
                onClick={() => onSelectLanguage(lang.id)}
                className={`py-1.5 px-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap text-center cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800/60'
                }`}
              >
                {lang.shortName}
              </button>
            );
          })}
        </div>

        {/* Python 3.12-3.15t Runtime & Thread Concurrency Selector */}
        {(language === 'python' || language === 'polyglot') && (
          <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-[1fr_auto] items-end gap-2">
            <div className="min-w-0">
              <label
                htmlFor="python-version-select"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1 whitespace-nowrap"
              >
                Python Build (GIL / No-GIL)
              </label>
              <select
                id="python-version-select"
                aria-label="Select Python runtime version"
                value={pythonVersion}
                onChange={(e) => onChangePythonVersion(e.target.value as PythonRuntimeVersion)}
                className="w-full px-2 py-1.5 text-[11px] font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
              >
                {PYTHON_RUNTIME_LIST.map((spec) => (
                  <option key={spec.version} value={spec.version}>
                    {spec.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="shrink-0">
              <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Threads
              </span>
              <div
                role="group"
                aria-label="Select worker thread count"
                className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {[1, 2, 4, 8].map((count) => {
                  const active = threadCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() => onChangeThreadCount(count)}
                      className={`px-2 py-1 text-[11px] font-mono font-semibold rounded-md transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {count}T
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Benchmark Preset & Workload Parameters */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
        <div>
          <label
            htmlFor="preset-select"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
          >
            Benchmark Workload Preset ({languagePresets.length})
          </label>
          <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
            {languagePresets.map((preset) => {
              const isSelected = preset.id === activePreset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset)}
                  className={`text-left px-2.5 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50/70 dark:bg-slate-900 border-blue-500/70 text-slate-900 dark:text-slate-100 font-medium'
                      : 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="truncate font-semibold">{preset.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {preset.category}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Iterations and Input Scale N */}
        <div className="grid grid-cols-2 gap-3 pt-1">
          <div>
            <label
              htmlFor="iterations-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Iterations (Calls)
            </label>
            <select
              id="iterations-select"
              value={iterations}
              onChange={(e) => onChangeIterations(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
            >
              {iterationOptions.map((val) => (
                <option key={val} value={val}>
                  {val.toLocaleString()} iterations
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="scale-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Payload Scale (N)
            </label>
            <select
              id="scale-select"
              value={inputScaleN}
              onChange={(e) => onChangeInputScaleN(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
            >
              {scaleOptions.map((val) => (
                <option key={val} value={val}>
                  N = {val.toLocaleString()} elements
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Baseline Pinning & One-Click Optimization Actions */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onPinBaseline}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hasBaseline
                ? 'bg-emerald-50 dark:bg-slate-900 border-emerald-500/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-slate-800'
                : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <BookmarkCheck className="w-3.5 h-3.5" />
            <span>{hasBaseline ? 'Update Baseline' : 'Pin as Baseline'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleOptimization}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isOptimizedApplied
                ? 'bg-amber-50 dark:bg-slate-900 border-amber-500/50 text-amber-700 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-slate-800'
                : 'bg-blue-50 dark:bg-blue-950/60 border-blue-500/50 text-blue-700 dark:text-blue-200 hover:bg-blue-100/70 dark:hover:bg-blue-900/50'
            }`}
          >
            {isOptimizedApplied ? (
              <>
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore Unoptimized</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Apply Optimization</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Interactive Source Code Editor & Sidebar Function Search Bar */}
      <div className="flex-1 flex flex-col min-h-[340px] lg:min-h-0">
        <div className="flex items-center justify-between px-4 py-2 bg-slate-100/80 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
              Source Buffer ({codeLines.length} lines · {functions.length} fns)
            </span>
            {isCodeModified && onResetCode && (
              <button
                type="button"
                onClick={onResetCode}
                title="Reset buffer to preset source"
                className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>

          {/* Toggle between Live Source Editor and Inline Code Diff */}
          <div
            role="group"
            aria-label="Source buffer view mode"
            className="flex items-center gap-1 p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md shrink-0"
          >
            <button
              type="button"
              onClick={() => setBufferViewMode('editor')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                bufferViewMode === 'editor'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Code2 className="w-3 h-3" />
              <span>Source Editor</span>
            </button>
            <button
              type="button"
              onClick={() => setBufferViewMode('diff')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                bufferViewMode === 'diff'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <GitCompare className="w-3 h-3" />
              <span>Code Diff</span>
            </button>
          </div>
        </div>

        {/* Sidebar Function Search Bar & Filtered Function Jump List */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 space-y-2 shrink-0">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 pointer-events-none" />
            <input
              type="search"
              aria-label="Search sidebar functions by name"
              placeholder="Search functions by name or language..."
              value={sidebarFunctionQuery}
              onChange={(e) => setSidebarFunctionQuery(e.target.value)}
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
            {sidebarFunctionQuery && (
              <button
                type="button"
                aria-label="Clear sidebar function search"
                onClick={() => setSidebarFunctionQuery('')}
                className="absolute right-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div
            role="list"
            aria-label="Detected functions list"
            className="grid grid-cols-2 gap-1.5 max-h-28 overflow-y-auto"
          >
            {filteredSidebarFunctions.length === 0 ? (
              <div className="col-span-2 text-xs text-slate-500 dark:text-slate-400 py-1">
                No functions matching &ldquo;{sidebarFunctionQuery}&rdquo;
              </div>
            ) : (
              filteredSidebarFunctions.map((fn) => {
                const isSelected = fn.id === selectedFunctionId;
                const fnLangShort = LANGUAGES[fn.language]?.shortName ?? fn.language.toUpperCase();
                return (
                  <button
                    key={fn.id}
                    type="button"
                    onClick={() => onSelectFunction(fn.id)}
                    title={`${fn.name}() · ${fn.cpuPercent}% CPU`}
                    className={`px-2 py-1 text-[11px] font-mono rounded-md border transition-colors flex items-center justify-between gap-1 min-w-0 cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600/15 dark:bg-blue-600/20 border-blue-600 dark:border-blue-500 text-blue-800 dark:text-blue-200 font-semibold'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <span className="truncate">
                      {language === 'polyglot' ? `${fnLangShort}:` : ''}
                      {fn.name}()
                    </span>
                    <span className="shrink-0 opacity-80">{fn.cpuPercent}%</span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Code Editor or Inline Code Diff Area */}
        {bufferViewMode === 'diff' ? (
          <div className="p-3 bg-slate-50/50 dark:bg-slate-950 flex-1 min-h-0 overflow-y-auto">
            <CodeDiffViewer
              originalCode={activePreset.code}
              optimizedCode={activePreset.optimizedCode}
              title="Original vs Optimized Source Diff"
              subtitle={activePreset.optimizationSummary}
              compact
            />
          </div>
        ) : (
          <div className="relative flex-1 min-h-0 flex bg-white dark:bg-slate-950 overflow-hidden">
            {/* Synced Line Numbers & Active Function Range Highlight */}
            <div
              ref={gutterRef}
              aria-hidden="true"
              className="w-12 py-3 select-none text-right pr-2.5 font-mono text-[11px] leading-5 text-slate-400 dark:text-slate-600 bg-slate-50 dark:bg-slate-900/40 border-r border-slate-200 dark:border-slate-800/80 shrink-0 overflow-hidden"
            >
              {codeLines.map((_, idx) => {
                const lineNum = idx + 1;
                const fnAtLine = lineToFnMap.get(lineNum);
                const isInSelectedFn =
                  selectedFn !== null &&
                  lineNum >= selectedFn.startLine &&
                  lineNum <= selectedFn.endLine;
                return (
                  <div
                    key={lineNum}
                    className={`pr-0.5 ${
                      isInSelectedFn
                        ? 'bg-blue-500/15 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-semibold'
                        : fnAtLine
                        ? 'text-blue-600 dark:text-blue-400 font-semibold'
                        : 'text-slate-400 dark:text-slate-600'
                    }`}
                  >
                    {lineNum}
                  </div>
                );
              })}
            </div>

            <textarea
              ref={textareaRef}
              aria-label="Benchmark source code editor"
              value={code}
              onChange={(e) => onChangeCode(e.target.value)}
              onScroll={handleEditorScroll}
              spellCheck={false}
              className="flex-1 w-full p-3 font-mono text-xs leading-5 text-slate-800 dark:text-slate-200 bg-transparent resize-none focus:outline-none overflow-y-auto whitespace-pre"
            />
          </div>
        )}
      </div>
    </aside>
  );
};
