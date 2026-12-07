import React from 'react';
import { Play } from 'lucide-react';

export type WorkspaceTab = 'metrics' | 'flamegraph' | 'timeline' | 'compare' | 'debugger';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onRunBenchmark: () => void;
  isRunning: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onRunBenchmark,
  isRunning,
}) => {
  const navItems: { id: WorkspaceTab; label: string }[] = [
    { id: 'metrics', label: 'Function Metrics' },
    { id: 'flamegraph', label: 'Flame Graph' },
    { id: 'timeline', label: 'CPU & Heap Timeline' },
    { id: 'compare', label: 'Compare & Scaling' },
    { id: 'debugger', label: 'Python Debugger' },
  ];

  return (
    <header className="ct-topbar flex flex-wrap md:flex-nowrap items-center justify-between gap-3 md:gap-8 px-4 md:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 transition-colors">
      {/* Zone 1: Single text element wordmark */}
      <a
        href="#top"
        onClick={(e) => {
          e.preventDefault();
          onSelectTab('metrics');
        }}
        className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
      >
        ChronoTrace
      </a>

      {/* Zone 2: 5 concise single-line navigation links */}
      <nav
        aria-label="Profiler views"
        className="order-3 md:order-2 w-full md:w-auto flex items-center gap-4 md:gap-6 text-xs md:text-sm font-medium overflow-x-auto"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                isActive
                  ? 'border-blue-600 dark:border-blue-500 text-slate-900 dark:text-slate-100 font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: 1 primary action */}
      <div className="order-2 md:order-3 flex items-center shrink-0">
        <button
          type="button"
          onClick={onRunBenchmark}
          disabled={isRunning}
          className="ct-primary-btn inline-flex items-center gap-2 px-3.5 md:px-4 py-1.5 md:py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 active:bg-blue-700 disabled:opacity-60 transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>{isRunning ? 'Profiling...' : 'Run Benchmark'}</span>
        </button>
      </div>
    </header>
  );
};
