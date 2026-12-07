import React, { useMemo, useState } from 'react';
import { GitCompare } from 'lucide-react';
import { computeLineDiff } from '../engine/codeDiff';

interface CodeDiffViewerProps {
  originalCode: string;
  optimizedCode: string;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}

export const CodeDiffViewer: React.FC<CodeDiffViewerProps> = ({
  originalCode,
  optimizedCode,
  title = 'Inline Code Diff (Original vs Optimized)',
  subtitle,
  compact = false,
}) => {
  const [changesOnly, setChangesOnly] = useState(false);

  const diff = useMemo(
    () => computeLineDiff(originalCode, optimizedCode),
    [originalCode, optimizedCode]
  );

  const displayedLines = useMemo(() => {
    if (!changesOnly) return diff.lines;
    return diff.lines.filter((line) => line.type !== 'unchanged');
  }, [diff.lines, changesOnly]);

  return (
    <section
      aria-label="Code Diff Viewer"
      className="ct-surface border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-950 overflow-hidden"
    >
      {/* Diff Header & Statistics Bar */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <GitCompare className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>{title}</span>
          </div>
          {subtitle && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
          <div className="flex items-center gap-2">
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              +{diff.addedCount} added
            </span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="text-rose-600 dark:text-rose-400 font-semibold">
              -{diff.removedCount} removed
            </span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="text-slate-500 dark:text-slate-400">
              {diff.unchangedCount} unchanged
            </span>
          </div>

          <button
            type="button"
            onClick={() => setChangesOnly((prev) => !prev)}
            className={`px-2.5 py-1 text-[11px] font-sans font-medium rounded-md border transition-colors cursor-pointer ${
              changesOnly
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {changesOnly ? 'Showing Changes Only' : 'Filter: Changes Only'}
          </button>
        </div>
      </div>

      {/* Inline Line-by-Line Diff Table */}
      <div
        className={`overflow-x-auto overflow-y-auto font-mono text-xs leading-5 ${
          compact ? 'max-h-[340px]' : 'max-h-[420px]'
        }`}
      >
        {displayedLines.length === 0 ? (
          <div className="py-8 text-center text-xs font-sans text-slate-500 dark:text-slate-400">
            No line differences detected between original and optimized source buffers.
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <tbody>
              {displayedLines.map((line, idx) => {
                const isAdded = line.type === 'added';
                const isRemoved = line.type === 'removed';

                const rowClass = isAdded
                  ? 'bg-emerald-500/10 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-200'
                  : isRemoved
                  ? 'bg-rose-500/10 dark:bg-rose-500/15 text-rose-900 dark:text-rose-200'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900/40';

                const gutterClass = isAdded
                  ? 'bg-emerald-500/15 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800/60'
                  : isRemoved
                  ? 'bg-rose-500/15 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800/60'
                  : 'bg-slate-50 dark:bg-slate-900/40 text-slate-400 dark:text-slate-600 border-slate-200 dark:border-slate-800/80';

                const marker = isAdded ? '+' : isRemoved ? '-' : ' ';

                return (
                  <tr key={idx} className={rowClass}>
                    <td
                      aria-label="Original line number"
                      className={`w-9 px-2 py-0.5 text-right select-none text-[11px] tabular-nums border-r ${gutterClass}`}
                    >
                      {line.originalLineNumber ?? ''}
                    </td>
                    <td
                      aria-label="Optimized line number"
                      className={`w-9 px-2 py-0.5 text-right select-none text-[11px] tabular-nums border-r ${gutterClass}`}
                    >
                      {line.optimizedLineNumber ?? ''}
                    </td>
                    <td
                      aria-hidden="true"
                      className={`w-6 px-1.5 py-0.5 text-center select-none font-bold ${
                        isAdded
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : isRemoved
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {marker}
                    </td>
                    <td className="px-3 py-0.5 whitespace-pre">
                      {line.content || ' '}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
};
