import React from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Cpu,
  Lock,
  LockOpen,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import { formatDurationUs } from '../engine/profilerEngine';
import { ProfileReport, PythonRuntimeVersion } from '../engine/types';

interface PythonGilMonitorProps {
  report: ProfileReport;
  onChangePythonVersion?: (version: PythonRuntimeVersion) => void;
  onSelectFunctionName?: (fnName: string) => void;
}

export const PythonGilMonitor: React.FC<PythonGilMonitorProps> = ({
  report,
  onChangePythonVersion,
  onSelectFunctionName,
}) => {
  const gil = report.gilTelemetry;
  if (!gil) return null;

  const isFreeThreaded = gil.isFreeThreaded;
  const compareTargetVersion: PythonRuntimeVersion = isFreeThreaded ? '3.15' : '3.15t';
  const compareButtonLabel = isFreeThreaded
    ? 'Compare on Python 3.15 (GIL)'
    : 'Switch to Python 3.15t (Free-Threaded)';

  return (
    <section
      aria-label="Python threading and GIL bottleneck monitor"
      data-testid="python-gil-monitor"
      className="ct-surface border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900/50 p-5 space-y-5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap md:flex-nowrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              {isFreeThreaded ? (
                <LockOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <Lock className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              )}
              <span>Python Threading &amp; GIL Bottleneck Monitor</span>
            </span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span
              className={`font-mono font-semibold ${
                isFreeThreaded
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {gil.runtimeLabel}
            </span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
              {gil.threadCount} {gil.threadCount === 1 ? 'Thread' : 'Worker Threads'}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            {isFreeThreaded ? (
              <>
                Free-threaded build (<code className="font-mono text-[11px]">Py_GIL_DISABLED</code>)
                executes Python bytecode concurrently across OS cores with biased reference counting
                and per-object critical sections.
              </>
            ) : (
              <>
                Standard GIL-protected CPython serializes bytecode execution across{' '}
                {gil.threadCount} threads (
                <code className="font-mono text-[11px]">
                  sys.setswitchinterval({gil.switchIntervalMs.toFixed(1)} ms)
                </code>
                ). Native extensions (Polars, NumPy, SciPy) release the GIL around vectorized C/Rust
                kernels.
              </>
            )}
          </p>
          {gil.detectedEcosystem.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Detected Stack:
              </span>
              <span className="font-mono text-blue-600 dark:text-blue-400">
                {gil.detectedEcosystem.join(' · ')}
              </span>
            </div>
          )}
        </div>

        {onChangePythonVersion && (
          <button
            type="button"
            onClick={() => onChangePythonVersion(compareTargetVersion)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isFreeThreaded
                ? 'bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-600 text-white'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>{compareButtonLabel}</span>
          </button>
        )}
      </div>

      {/* 4-Column GIL & Concurrency Telemetry Summary */}
      <dl className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 font-mono tabular-nums">
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
            {isFreeThreaded ? 'GIL Lock Status' : 'Active GIL Hold %'}
          </dt>
          <dd
            className={`text-lg font-bold mt-0.5 ${
              isFreeThreaded
                ? 'text-emerald-600 dark:text-emerald-400'
                : gil.gilHoldPct >= 65
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {isFreeThreaded ? '0.0% (No-GIL)' : `${gil.gilHoldPct.toFixed(1)}%`}
          </dd>
          <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400 mt-0.5">
            {isFreeThreaded
              ? 'PEP 703 / 779 Py_GIL_DISABLED'
              : `Switch interval: ${gil.switchIntervalMs.toFixed(1)} ms`}
          </div>
        </div>

        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
            Total GIL Wait / Contention
          </dt>
          <dd
            className={`text-lg font-bold mt-0.5 ${
              gil.gilWaitTimeUs === 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatDurationUs(gil.gilWaitTimeUs)}
          </dd>
          <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400 mt-0.5">
            {gil.gilContentionEvents.toLocaleString()} lock handoff stalls
          </div>
        </div>

        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
            Observed Parallel Speedup
          </dt>
          <dd className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            {gil.parallelSpeedupFactor.toFixed(2)}x{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              / {gil.threadCount}T
            </span>
          </dd>
          <div className="text-[11px] font-sans text-emerald-600 dark:text-emerald-400 mt-0.5">
            {isFreeThreaded
              ? 'True multi-core Python execution'
              : `Projected on 3.15t: ${gil.projectedFreeThreadedSpeedup.toFixed(2)}x`}
          </div>
        </div>

        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
            {isFreeThreaded ? 'Critical Section Overhead' : 'C-Ext / Rust GIL Release'}
          </dt>
          <dd className="text-lg font-bold text-blue-600 dark:text-blue-400 mt-0.5">
            {isFreeThreaded
              ? `${gil.criticalSectionOverheadPct.toFixed(1)}%`
              : `${gil.cExtensionReleasePct.toFixed(1)}%`}
          </dd>
          <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400 mt-0.5">
            {isFreeThreaded
              ? 'Per-object PyMutex lock overhead'
              : 'Time spent outside GIL in native C/Rust'}
          </div>
        </div>
      </dl>

      {/* Per-Thread Execution vs GIL Wait Stacked Bars */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Per-Thread Execution vs. GIL Contention Distribution</span>
          </h4>
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 dark:bg-blue-500 inline-block" />
              <span>Executing Python</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" />
              <span>Blocked on GIL</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
              <span>C-Ext / Rust (GIL Released)</span>
            </span>
          </div>
        </div>

        <div className="space-y-2">
          {gil.threads.map((thread) => (
            <div
              key={thread.threadId}
              className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {thread.threadId}
                  </span>
                  <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 truncate">
                    {thread.role} · <code className="font-mono">{thread.activeFunction}()</code>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  <span className="text-blue-600 dark:text-blue-400">
                    Py {thread.executingPythonPct}%
                  </span>
                  <span
                    className={
                      thread.gilWaitPct > 0
                        ? 'text-rose-600 dark:text-rose-400 font-semibold'
                        : 'text-slate-400 dark:text-slate-500'
                    }
                  >
                    GIL Wait {thread.gilWaitPct}%
                  </span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Native {thread.cExtensionReleasedPct}%
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {thread.contextSwitches.toLocaleString()} ctx sw
                  </span>
                </div>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                {thread.executingPythonPct > 0 && (
                  <div
                    className="h-full bg-blue-600 dark:bg-blue-500"
                    style={{ width: `${thread.executingPythonPct}%` }}
                  />
                )}
                {thread.gilWaitPct > 0 && (
                  <div
                    className="h-full bg-rose-500"
                    style={{ width: `${thread.gilWaitPct}%` }}
                  />
                )}
                {thread.cExtensionReleasedPct > 0 && (
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${thread.cExtensionReleasedPct}%` }}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Per-Function GIL Contention Hotspots */}
      {gil.contentionHotspots.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            {isFreeThreaded ? (
              <Zap className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            )}
            <span>
              {isFreeThreaded
                ? 'Free-Threaded Function Concurrency Profile'
                : 'Per-Function GIL Contention Hotspots'}
            </span>
          </h4>
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap">
                  <th className="py-2 px-3">Function</th>
                  <th className="py-2 px-3 text-right">GIL Hold</th>
                  <th className="py-2 px-3 text-right">GIL Wait</th>
                  <th className="py-2 px-3">Native GIL Release</th>
                  <th className="py-2 px-3">Diagnosis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                {gil.contentionHotspots.map((spot) => (
                  <tr
                    key={spot.functionName}
                    onClick={() => onSelectFunctionName?.(spot.functionName)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {spot.functionName}()
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap font-semibold ${
                        spot.gilHoldPct >= 70
                          ? 'text-rose-600 dark:text-rose-400'
                          : spot.gilHoldPct > 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {spot.gilHoldPct.toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                      {formatDurationUs(spot.gilWaitUs)}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      {spot.cExtReleasesGil ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Releases GIL</span>
                        </span>
                      ) : isFreeThreaded ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <LockOpen className="w-3.5 h-3.5 shrink-0" />
                          <span>No-GIL Native</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          <span>Holds GIL</span>
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-400 min-w-[240px]">
                      {spot.diagnosis}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
