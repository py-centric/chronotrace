import React, { useEffect, useState } from 'react';
import { Activity, FolderKanban, Play, Settings } from 'lucide-react';

export type WorkspaceTab =
  | 'waterfall'
  | 'metrics'
  | 'flamegraph'
  | 'timeline'
  | 'compare'
  | 'debugger';

export interface WorkspaceProject {
  id: string;
  name: string;
  profile: string;
}

export const WORKSPACE_PROJECTS: WorkspaceProject[] = [
  { id: 'payments-core', name: 'Payments Core', profile: 'prod-af-south-1' },
  { id: 'ai-inference', name: 'AI Inference Mesh', profile: 'staging-cpu-pool' },
  { id: 'platform-edge', name: 'Platform Edge GW', profile: 'canary-v4.19' },
];

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onRunBenchmark: () => void;
  isRunning: boolean;
  workspaceId: string;
  onChangeWorkspace: (id: string) => void;
  onOpenSettings: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onRunBenchmark,
  isRunning,
  workspaceId,
  onChangeWorkspace,
  onOpenSettings,
}) => {
  const navItems: { id: WorkspaceTab; label: string }[] = [
    { id: 'waterfall', label: 'Trace Waterfall' },
    { id: 'metrics', label: 'Function Metrics' },
    { id: 'flamegraph', label: 'Flame Graph' },
    { id: 'timeline', label: 'CPU & Heap Timeline' },
    { id: 'compare', label: 'Compare & Diff' },
    { id: 'debugger', label: 'Python Debugger' },
  ];

  const [calmMode, setCalmMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('pycentric_calm_mode') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.dataset.calm = calmMode ? 'true' : 'false';
    try {
      window.localStorage.setItem('pycentric_calm_mode', String(calmMode));
    } catch {
      // Ignore storage errors
    }
  }, [calmMode]);

  const activeProject =
    WORKSPACE_PROJECTS.find((p) => p.id === workspaceId) ?? WORKSPACE_PROJECTS[0];

  return (
    <header className="ct-topbar flex flex-wrap lg:flex-nowrap items-center justify-between gap-3 px-4 md:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 transition-colors">
      {/* Zone 1: Brand + Workspace/Profile Switcher */}
      <div className="flex items-center gap-3 shrink-0">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onSelectTab('waterfall');
          }}
          className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap"
        >
          <span className="w-6 h-6 rounded-md bg-violet-700 text-white inline-flex items-center justify-center">
            <Activity className="w-3.5 h-3.5" />
          </span>
          <span>ChronoTrace</span>
        </a>

        <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">
          /
        </span>

        <div className="hidden sm:inline-flex items-center gap-1.5">
          <FolderKanban className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
          <label htmlFor="ct-workspace-select" className="sr-only">
            Workspace and Profile
          </label>
          <select
            id="ct-workspace-select"
            value={activeProject.id}
            onChange={(e) => onChangeWorkspace(e.target.value)}
            className="text-xs font-semibold bg-transparent text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-md px-2 py-1 cursor-pointer"
          >
            {WORKSPACE_PROJECTS.map((proj) => (
              <option
                key={proj.id}
                value={proj.id}
                className="bg-white dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
              >
                {proj.name} ({proj.profile})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Zone 2: Primary Views Navigation */}
      <nav
        aria-label="Profiler and trace views"
        className="order-3 lg:order-2 w-full lg:w-auto flex items-center gap-4 md:gap-5 text-xs md:text-[13px] font-medium overflow-x-auto"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`py-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                isActive
                  ? 'border-violet-600 dark:border-violet-400 text-slate-900 dark:text-white font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Settings & Primary Run Action */}
      <div className="order-2 lg:order-3 flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setCalmMode((prev) => !prev)}
          aria-pressed={calmMode}
          aria-label="Toggle Calm Mode"
          title="Calm Mode (reduce motion & saturate)"
          className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            calmMode
              ? 'border-violet-600 bg-violet-600/15 text-violet-700 dark:text-violet-300'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          {calmMode ? 'Calm: On' : 'Calm'}
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open workspace settings"
          title="Settings (,)"
          className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onRunBenchmark}
          disabled={isRunning}
          className="ct-primary-btn inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-white rounded-lg disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>{isRunning ? 'Profiling...' : 'Run Benchmark'}</span>
        </button>
      </div>
    </header>
  );
};
