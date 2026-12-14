import React, { useState } from 'react';
import { RotateCcw, ZoomIn } from 'lucide-react';
import { formatBytes, formatDurationUs } from '../engine/profilerEngine';
import { FlameNode, FunctionMetric } from '../engine/types';

interface FlameGraphViewProps {
  flameGraph: FlameNode;
  functions: FunctionMetric[];
  selectedFunctionId: string | null;
  onSelectFunction: (fnId: string) => void;
}

type FlameMetricMode = 'cpu' | 'memory';

export const FlameGraphView: React.FC<FlameGraphViewProps> = ({
  flameGraph,
  functions,
  selectedFunctionId,
  onSelectFunction,
}) => {
  const [mode, setMode] = useState<FlameMetricMode>('cpu');
  const [zoomedNodeId, setZoomedNodeId] = useState<string>(flameGraph.id);

  // Locate zoomed node inside flameGraph tree
  const findNodeById = (node: FlameNode, targetId: string): FlameNode | null => {
    if (node.id === targetId) return node;
    for (const child of node.children) {
      const found = findNodeById(child, targetId);
      if (found) return found;
    }
    return null;
  };

  const activeRoot = findNodeById(flameGraph, zoomedNodeId) ?? flameGraph;
  const baseTotalDuration = Math.max(1, activeRoot.durationUs);

  // Flatten tree into levels for icicle/flame rendering
  const levels: FlameNode[][] = [];
  const collectLevels = (node: FlameNode, relativeLevel: number) => {
    if (!levels[relativeLevel]) {
      levels[relativeLevel] = [];
    }
    levels[relativeLevel].push(node);
    for (const child of node.children) {
      collectLevels(child, relativeLevel + 1);
    }
  };
  collectLevels(activeRoot, 0);

  const getFrameColor = (node: FlameNode, isSelected: boolean) => {
    if (node.depth === 0) {
      return 'bg-slate-800 border-slate-700 text-slate-100';
    }
    if (isSelected) {
      return 'bg-blue-600 border-blue-400 text-white ring-1 ring-blue-400';
    }
    switch (node.bottleneckType) {
      case 'CPU Bound':
        return 'bg-amber-600/85 hover:bg-amber-500/95 border-amber-500/60 text-amber-50';
      case 'Allocation Heavy':
      case 'Memory Bound':
        return 'bg-rose-600/85 hover:bg-rose-500/95 border-rose-500/60 text-rose-50';
      case 'Sync/Lock Contention':
      case 'GIL Contention':
        return 'bg-orange-600/85 hover:bg-orange-500/95 border-orange-500/60 text-orange-50';
      case 'FFI Boundary Marshaling':
        return 'bg-purple-600/85 hover:bg-purple-500/95 border-purple-500/60 text-purple-50';
      default:
        return 'bg-sky-700/80 hover:bg-sky-600/90 border-sky-500/50 text-sky-50';
    }
  };

  const selectedFn =
    functions.find((f) => f.id === selectedFunctionId) ?? functions[0];

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Interactive Call-Stack Flame Graph
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Click any stack frame to zoom into its call subtree and inspect function telemetry.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {zoomedNodeId !== flameGraph.id && (
            <button
              type="button"
              onClick={() => setZoomedNodeId(flameGraph.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Flame Zoom</span>
            </button>
          )}

          <div
            role="group"
            aria-label="Flame graph metric dimension"
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            <button
              type="button"
              onClick={() => setMode('cpu')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'cpu'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              CPU Time Width
            </button>
            <button
              type="button"
              onClick={() => setMode('memory')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'memory'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Heap Allocation Width
            </button>
          </div>
        </div>
      </div>

      {/* Flame Graph Stack Rows */}
      <div
        data-testid="flamegraph-canvas"
        className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-1.5 overflow-x-auto"
      >
        {levels.map((levelNodes, levelIdx) => (
          <div
            key={`level-${levelIdx}`}
            className="relative h-9 w-full flex items-stretch gap-1.5"
          >
            {levelNodes.map((node) => {
              const rawMetricWeight =
                mode === 'cpu'
                  ? node.durationUs / baseTotalDuration
                  : node.heapBytes / Math.max(1, activeRoot.heapBytes);
              const widthPct =
                levelIdx === 0
                  ? 100
                  : Math.max(22, Math.min(100, rawMetricWeight * 100));
              const isSelected = node.functionId === selectedFunctionId;

              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => {
                    setZoomedNodeId(node.id);
                    onSelectFunction(node.functionId);
                  }}
                  style={{ width: `${widthPct}%` }}
                  className={`min-w-[175px] px-3 rounded border text-left transition-colors flex items-center justify-between gap-2 overflow-hidden cursor-pointer ${getFrameColor(
                    node,
                    isSelected
                  )}`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <ZoomIn className="w-3.5 h-3.5 opacity-80 shrink-0" />
                    <span className="font-mono text-xs font-semibold truncate">
                      {node.depth === 0 ? node.name : `${node.name}()`}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums opacity-95 shrink-0">
                    {mode === 'cpu'
                      ? formatDurationUs(node.durationUs)
                      : formatBytes(node.heapBytes)}
                  </span>
                </button>
              );
            })}
          </div>
        ))}

        {/* Legend */}
        <div className="pt-3 mt-2 border-t border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-4 text-[11px] text-slate-600 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-5">
            <span>Frame Classification:</span>
            <span className="text-amber-600 dark:text-amber-400 font-medium">
              Amber = CPU Hotspot
            </span>
            <span className="text-rose-600 dark:text-rose-400 font-medium">
              Rose = Heap Allocation Heavy
            </span>
            <span className="text-orange-600 dark:text-orange-400 font-medium">
              Orange = GIL / Lock Contention
            </span>
            <span className="text-purple-600 dark:text-purple-400 font-medium">
              Purple = FFI Marshaling
            </span>
            <span className="text-sky-600 dark:text-sky-400 font-medium">
              Sky = Nominal Frame
            </span>
          </div>
          <div className="font-mono">
            Active Subtree Root: {activeRoot.name} ({formatDurationUs(activeRoot.durationUs)})
          </div>
        </div>
      </div>

      {/* Selected Frame Quick Summary */}
      {selectedFn && (
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 grid grid-cols-1 md:grid-cols-4 gap-4 font-mono text-xs tabular-nums">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
              Selected Frame
            </div>
            <div className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
              {selectedFn.name}() · {selectedFn.calls.toLocaleString()} calls
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
              Self vs Cumulative CPU
            </div>
            <div className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
              {formatDurationUs(selectedFn.selfTimeUs)} ({selectedFn.cpuPercent}%) /{' '}
              {formatDurationUs(selectedFn.totalTimeUs)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
              Frame Heap & Allocs
            </div>
            <div className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
              {formatBytes(selectedFn.selfHeapBytes)} · {selectedFn.allocsPerOp} allocs/op
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
              Asymptotic & Cache
            </div>
            <div className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
              {selectedFn.estimatedBigO} · {selectedFn.cacheMissRate}% L1 miss
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
