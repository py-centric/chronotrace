import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  CheckCircle2,
  Cpu,
  Flame,
  HardDrive,
  Layers,
  Lock,
  Search,
  Zap,
} from 'lucide-react';
import { formatBytes, formatDurationUs } from '../engine/profilerEngine';
import { LANGUAGES, getLanguageMetadata } from '../engine/presets';
import { AiBottleneckExplanation } from '../engine/reportExporter';
import {
  FunctionMetric,
  LanguageId,
  LanguageRuntimeShare,
  ProfileReport,
  PythonRuntimeVersion,
} from '../engine/types';
import { AnalysisSummaryPanel } from './AnalysisSummaryPanel';
import { GcTraceInspector } from './GcTraceInspector';
import { PythonGilMonitor } from './PythonGilMonitor';

interface FunctionMetricsViewProps {
  report: ProfileReport;
  functions: FunctionMetric[];
  language: LanguageId;
  languageBreakdown: LanguageRuntimeShare[];
  totalFfiOverheadUs: number;
  crossLanguageCallsCount: number;
  sourceLines: string[];
  selectedFunctionId: string | null;
  onSelectFunction: (fnId: string) => void;
  onApplyPresetOptimization: () => void;
  isOptimizedApplied: boolean;
  cachedAiAnalyses: Record<string, AiBottleneckExplanation>;
  onSaveAiAnalysis: (fnId: string, explanation: AiBottleneckExplanation) => void;
  onOpenFlameGraph?: () => void;
  onChangePythonVersion?: (version: PythonRuntimeVersion) => void;
}

type SortField =
  | 'selfTimeUs'
  | 'totalTimeUs'
  | 'calls'
  | 'selfHeapBytes'
  | 'allocsPerOp'
  | 'latencyP99Us';

type FilterMode = 'all' | 'hotspots' | 'memory';

export const FunctionMetricsView: React.FC<FunctionMetricsViewProps> = ({
  report,
  functions,
  language,
  languageBreakdown,
  totalFfiOverheadUs,
  crossLanguageCallsCount,
  sourceLines,
  selectedFunctionId,
  onSelectFunction,
  onApplyPresetOptimization,
  isOptimizedApplied,
  cachedAiAnalyses,
  onSaveAiAnalysis,
  onOpenFlameGraph,
  onChangePythonVersion,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [sortField, setSortField] = useState<SortField>('selfTimeUs');
  const [sortDesc, setSortDesc] = useState(true);

  const langMeta = getLanguageMetadata(language, report.pythonVersion);
  const isMultiLanguageSystem = language === 'polyglot' || languageBreakdown.length > 1;

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDesc(!sortDesc);
    } else {
      setSortField(field);
      setSortDesc(true);
    }
  };

  const filteredFunctions = functions
    .filter((fn) => {
      if (
        searchQuery.trim() &&
        !fn.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) &&
        !fn.signature.toLowerCase().includes(searchQuery.trim().toLowerCase()) &&
        !fn.language.toLowerCase().includes(searchQuery.trim().toLowerCase())
      ) {
        return false;
      }
      if (filterMode === 'hotspots') {
        return fn.cpuPercent >= 25 || fn.bottleneckType !== 'Nominal';
      }
      if (filterMode === 'memory') {
        return fn.memoryPercent >= 25 || fn.allocsPerOp >= 5;
      }
      return true;
    })
    .sort((a, b) => {
      const diff = a[sortField] - b[sortField];
      return sortDesc ? -diff : diff;
    });

  const activeFn =
    functions.find((f) => f.id === selectedFunctionId) ??
    filteredFunctions[0] ??
    functions[0];

  const renderStatusText = (type: FunctionMetric['bottleneckType']) => {
    switch (type) {
      case 'CPU Bound':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
            <Cpu className="w-3.5 h-3.5 shrink-0" />
            <span>CPU Bound</span>
          </span>
        );
      case 'Allocation Heavy':
      case 'Memory Bound':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
            <HardDrive className="w-3.5 h-3.5 shrink-0" />
            <span>{type}</span>
          </span>
        );
      case 'Sync/Lock Contention':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-600 dark:text-orange-400">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Lock Contention</span>
          </span>
        );
      case 'GIL Contention':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>GIL Contention</span>
          </span>
        );
      case 'FFI Boundary Marshaling':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-purple-600 dark:text-purple-400">
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>FFI Marshaling</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Nominal</span>
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Multi-Language System Runtime & FFI Bridge Breakdown */}
      {isMultiLanguageSystem && (
        <section
          aria-label="Multi-language runtime distribution and FFI overhead"
          className="ct-surface p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Multi-Language System Runtime Distribution</span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span className="font-normal text-slate-600 dark:text-slate-400">
                {languageBreakdown.length} active language runtimes across call graph
              </span>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
              <span>Cross-Language FFI Marshaling: </span>
              <span className="font-semibold text-purple-600 dark:text-purple-400">
                {formatDurationUs(totalFfiOverheadUs)}
              </span>
              <span> ({crossLanguageCallsCount.toLocaleString()} boundary crossings)</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs tabular-nums">
            {languageBreakdown.map((share) => {
              const runtimeInfo = LANGUAGES[share.language];
              return (
                <div
                  key={share.language}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-col justify-between gap-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-sans font-semibold text-slate-900 dark:text-slate-100">
                      {runtimeInfo.name}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {share.functionCount} {share.functionCount === 1 ? 'fn' : 'fns'}
                    </span>
                  </div>
                  <div className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                    <div className="flex items-center justify-between whitespace-nowrap">
                      <span>CPU Share:</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {share.cpuSharePct}% ({formatDurationUs(share.selfTimeUs)})
                      </span>
                    </div>
                    <div className="flex items-center justify-between whitespace-nowrap">
                      <span>Heap Share:</span>
                      <span>
                        {share.heapSharePct}% ({formatBytes(share.heapBytes)})
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 dark:bg-blue-500 rounded-full"
                      style={{ width: `${Math.min(100, share.cpuSharePct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Table Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="relative w-full sm:w-52">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Filter functions by name"
              placeholder="Filter table functions..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500 w-full"
            />
          </div>

          <div
            role="group"
            aria-label="Filter functions by bottleneck category"
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-full"
          >
            {(
              [
                { id: 'all', label: `All (${functions.length})` },
                { id: 'hotspots', label: 'Hotspots' },
                { id: 'memory', label: 'High Alloc' },
              ] as { id: FilterMode; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterMode === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="text-xs text-slate-600 dark:text-slate-400">
          <span>Memory Model: {langMeta.memoryModel}</span>
        </div>
      </div>

      {/* Per-Function Call Metrics Table */}
      <div className="ct-surface border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900/50 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/80 whitespace-nowrap">
              <th className="py-2.5 px-3">Function & Complexity</th>
              <th className="py-2.5 px-2 text-right">
                <button
                  type="button"
                  onClick={() => handleSort('calls')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                >
                  <span>Calls</span>
                  <ArrowDownUp className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-2 text-right">
                <button
                  type="button"
                  onClick={() => handleSort('selfTimeUs')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                >
                  <span>Self CPU</span>
                  <ArrowDownUp className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-2 text-right">
                <button
                  type="button"
                  onClick={() => handleSort('totalTimeUs')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                >
                  <span>Total CPU</span>
                  <ArrowDownUp className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-2 text-right">
                <button
                  type="button"
                  onClick={() => handleSort('latencyP99Us')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                >
                  <span>p50 / p99</span>
                  <ArrowDownUp className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-2 text-right">
                <button
                  type="button"
                  onClick={() => handleSort('selfHeapBytes')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                >
                  <span>Heap Alloc</span>
                  <ArrowDownUp className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-2 text-right">
                <button
                  type="button"
                  onClick={() => handleSort('allocsPerOp')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                >
                  <span>Allocs/op</span>
                  <ArrowDownUp className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-3 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70 text-xs">
            {filteredFunctions.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-500 dark:text-slate-400">
                  No functions match the active filter.{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setFilterMode('all');
                    }}
                    className="text-blue-600 dark:text-blue-400 underline ml-1 cursor-pointer"
                  >
                    Reset filters
                  </button>
                </td>
              </tr>
            ) : (
              filteredFunctions.map((fn) => {
                const isSelected = activeFn?.id === fn.id;
                const fnLangMeta = LANGUAGES[fn.language] ?? langMeta;
                return (
                  <tr
                    key={fn.id}
                    onClick={() => onSelectFunction(fn.id)}
                    className={`transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/90 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {fn.name}()
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1 whitespace-nowrap">
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          {fnLangMeta.shortName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>L{fn.startLine}-{fn.endLine}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-700 dark:text-slate-300">
                          {fn.estimatedBigO}
                        </span>
                      </div>
                    </td>

                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {fn.calls.toLocaleString()}
                    </td>

                    <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="text-slate-900 dark:text-slate-100 font-semibold">
                        {formatDurationUs(fn.selfTimeUs)}
                      </div>
                      <div className="flex items-center justify-end gap-1 mt-1">
                        <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              fn.cpuPercent >= 40
                                ? 'bg-amber-500'
                                : 'bg-blue-600 dark:bg-blue-500'
                            }`}
                            style={{ width: `${Math.min(100, fn.cpuPercent)}%` }}
                          />
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 w-8">
                          {fn.cpuPercent}%
                        </span>
                      </div>
                    </td>

                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      <div>{formatDurationUs(fn.totalTimeUs)}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {fn.totalCpuPercent}% cum.
                      </div>
                    </td>

                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      <div>{formatDurationUs(fn.latencyP50Us)}</div>
                      <div className="text-[11px] text-amber-600 dark:text-amber-400/90">
                        p99: {formatDurationUs(fn.latencyP99Us)}
                      </div>
                    </td>

                    <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="text-slate-900 dark:text-slate-100 font-medium">
                        {formatBytes(fn.selfHeapBytes)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatBytes(fn.bytesPerCall)}/op · {fn.memoryPercent}%
                      </div>
                    </td>

                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      <div>{fn.allocsPerOp}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {fnLangMeta.hasGarbageCollector
                          ? `GC ${fn.gcPressureScore}`
                          : `Stack ${fn.stackBytesPerCall}B`}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {renderStatusText(fn.bottleneckType)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Deterministic Local Performance Advisor for Selected Function */}
      {activeFn && (
        <AnalysisSummaryPanel
          report={report}
          activeFn={activeFn}
          language={language}
          sourceLines={sourceLines}
          cachedAnalyses={cachedAiAnalyses}
          onSaveAnalysis={onSaveAiAnalysis}
        />
      )}

      {/* Selected Function Deep-Dive Inspector */}
      {activeFn && (
        <section
          aria-label={`Deep-dive inspector for ${activeFn.name}`}
          className="ct-surface border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900/40 p-5 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                <span>Function Call Inspector</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-blue-600 dark:text-blue-400">
                  {getLanguageMetadata(activeFn.language, report.pythonVersion)?.name ?? langMeta.name}
                </span>
                <span aria-hidden="true">·</span>
                <span>Lines {activeFn.startLine}-{activeFn.endLine}</span>
                <span aria-hidden="true">·</span>
                <span>Cyclomatic Complexity: {activeFn.cyclomaticComplexity}</span>
                {activeFn.boundaryBridge && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-purple-600 dark:text-purple-400 font-medium">
                      Bridge: {activeFn.boundaryBridge} ({formatDurationUs(activeFn.ffiOverheadUs)} FFI)
                    </span>
                  </>
                )}
              </div>
              <h3 className="text-base font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
                {activeFn.signature}
              </h3>
            </div>
            <div className="flex items-center gap-3">
              {renderStatusText(activeFn.bottleneckType)}
              {onOpenFlameGraph && (
                <button
                  type="button"
                  onClick={onOpenFlameGraph}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Flame className="w-3.5 h-3.5 text-amber-500" />
                  <span>View in Flame Graph</span>
                </button>
              )}
            </div>
          </div>

          {/* 3-Column Deep Metrics Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Column 1: Per-Call Latency Distribution */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Per-Call Latency Percentiles
              </h4>
              <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Min / p50</div>
                  <div className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
                    {activeFn.latencyMinUs} / {activeFn.latencyP50Us} μs
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Avg / p95</div>
                  <div className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
                    {activeFn.latencyAvgUs} / {activeFn.latencyP95Us} μs
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">p99 / Max</div>
                  <div className="text-amber-600 dark:text-amber-400 font-semibold mt-0.5">
                    {activeFn.latencyP99Us} / {activeFn.latencyMaxUs} μs
                  </div>
                </div>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                <span>Callers: </span>
                {activeFn.callers.length === 0 ? (
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    Benchmark Entry Root
                  </span>
                ) : (
                  activeFn.callers.map((c, idx) => (
                    <span key={c.name} className="font-mono text-slate-700 dark:text-slate-300">
                      {idx > 0 ? ', ' : ''}
                      {c.name}() ({c.callCount.toLocaleString()})
                      {c.isCrossLanguage ? ' [FFI]' : ''}
                    </span>
                  ))
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                <span>Callees: </span>
                {activeFn.callees.length === 0 ? (
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    Leaf Function (0 outgoing calls)
                  </span>
                ) : (
                  activeFn.callees.map((c, idx) => (
                    <span key={c.name} className="font-mono text-slate-700 dark:text-slate-300">
                      {idx > 0 ? ', ' : ''}
                      {c.name}() ({c.timeContributionPct}% time)
                      {c.isCrossLanguage ? ' [FFI]' : ''}
                    </span>
                  ))
                )}
              </div>
            </div>

            {/* Column 2: Memory & Hardware Telemetry Counters */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Memory Footprint & CPU Counters
              </h4>
              <dl className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80">
                  <dt className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
                    Peak Retained Heap
                  </dt>
                  <dd className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
                    {formatBytes(activeFn.peakRetainedBytes)}
                  </dd>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80">
                  <dt className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
                    Stack Frame / Call
                  </dt>
                  <dd className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
                    {activeFn.stackBytesPerCall} B
                  </dd>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80">
                  <dt className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
                    L1/L2 Cache Miss
                  </dt>
                  <dd className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
                    {activeFn.cacheMissRate}% · {activeFn.instructionsPerCycle} IPC
                  </dd>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80">
                  <dt className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
                    Branch Mispredict
                  </dt>
                  <dd className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
                    {activeFn.branchMispredictRate}%
                  </dd>
                </div>
              </dl>
            </div>

            {/* Column 3: Actionable Runtime Optimization Recommendation */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5" />
                    <span>Profiler Recommendation</span>
                  </span>
                  <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                    {activeFn.optimizationHint.impactEstimate}
                  </span>
                </div>
                <h5 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-1.5">
                  {activeFn.optimizationHint.title}
                </h5>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  {activeFn.optimizationHint.explanation}
                </p>
              </div>

              {!isOptimizedApplied && (
                <button
                  type="button"
                  onClick={onApplyPresetOptimization}
                  className="w-full py-1.5 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors cursor-pointer"
                >
                  Apply Optimization & Re-Run Profiler
                </button>
              )}
            </div>
          </div>

          {/* Line-by-Line Statement Hotspot Breakdown */}
          {activeFn.hotLines.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
                Hottest Source Statements Inside {activeFn.name}()
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {activeFn.hotLines.map((hl) => (
                  <div
                    key={`${activeFn.id}-line-${hl.line}`}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-slate-800 dark:text-slate-200 truncate">
                        <span className="text-slate-400 dark:text-slate-500 mr-2">L{hl.line}</span>
                        {hl.code}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {hl.note}
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs tabular-nums shrink-0">
                      <div className="text-amber-600 dark:text-amber-400 font-semibold">
                        {hl.cpuSharePct}% CPU
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {hl.allocBytes > 0 ? `${formatBytes(hl.allocBytes)}/op` : '0 B alloc'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Python Threading & GIL Bottleneck Monitor */}
      {report.gilTelemetry && (
        <PythonGilMonitor
          report={report}
          onChangePythonVersion={onChangePythonVersion}
          onSelectFunctionName={(fnName) => {
            const match = functions.find((f) => f.name === fnName);
            if (match) {
              onSelectFunction(match.id);
            }
          }}
        />
      )}

      {/* Garbage Collection Trace & Generational Heap Inspector */}
      <GcTraceInspector
        report={report}
        onSelectFunctionName={(fnName) => {
          const match = functions.find((f) => f.name === fnName);
          if (match) {
            onSelectFunction(match.id);
          }
        }}
      />
    </div>
  );
};
