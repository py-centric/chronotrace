import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Bug,
  ChevronDown,
  Code2,
  CornerDownLeft,
  Play,
  RefreshCw,
  RotateCcw,
  SearchCode,
  StepBack,
  StepForward,
  Terminal,
} from 'lucide-react';
import {
  PYTHON_DEBUG_TOOLS,
  PythonDebugTraceResponse,
  PythonInteractResponse,
  evaluateLocalPythonExpression,
  executePdbCommand,
  findNextContinueBreakpoint,
  findNextStepInto,
  findNextStepOut,
  findNextStepOver,
  getDefaultPythonDriver,
  simulateLocalPythonTrace,
} from '../engine/pythonDebugClient';
import { CodePreset, LanguageId } from '../engine/types';

interface PythonDebuggerViewProps {
  language: LanguageId;
  code: string;
  activePreset: CodePreset;
  onSwitchToPython: () => void;
  onChangeCode: (newCode: string) => void;
}

type DebuggerSubTab = 'pdb' | 'inspect' | 'repl';

interface ConsoleEntry {
  id: number;
  prompt: string;
  input: string;
  output: string[];
  isError?: boolean;
}

export const PythonDebuggerView: React.FC<PythonDebuggerViewProps> = ({
  language,
  code,
  activePreset,
  onSwitchToPython,
  onChangeCode,
}) => {
  const [driverCode, setDriverCode] = useState<string>(() =>
    getDefaultPythonDriver(activePreset.id, code)
  );
  const [breakpoints, setBreakpoints] = useState<number[]>([]);
  const [trace, setTrace] = useState<PythonDebugTraceResponse | null>(null);
  const [currentStepIdx, setCurrentStepIdx] = useState<number>(0);
  const [isTracing, setIsTracing] = useState<boolean>(false);
  const [traceError, setTraceError] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<DebuggerSubTab>('pdb');
  const [showToolkitTable, setShowToolkitTable] = useState<boolean>(true);
  const [selectedInspectFnName, setSelectedInspectFnName] = useState<string>('');

  // (Pdb) command console state
  const [pdbInput, setPdbInput] = useState<string>('');
  const [pdbLog, setPdbLog] = useState<ConsoleEntry[]>([]);
  const [isPdbEvaluating, setIsPdbEvaluating] = useState<boolean>(false);

  // code.interact() REPL state
  const [replInput, setReplInput] = useState<string>('');
  const [replLog, setReplLog] = useState<ConsoleEntry[]>([]);
  const [replHistory, setReplHistory] = useState<string[]>([]);
  const [isReplEvaluating, setIsReplEvaluating] = useState<boolean>(false);

  // Sync default driver when preset changes
  useEffect(() => {
    if (language === 'python') {
      const nextDriver = getDefaultPythonDriver(activePreset.id, code);
      setDriverCode(nextDriver);
      setBreakpoints([]);
      setReplLog([]);
      setReplHistory([]);
    }
  }, [activePreset.id, language]);

  const codeLines = useMemo(() => code.split(/\r?\n/), [code]);
  const breakpointSet = useMemo(() => new Set(breakpoints), [breakpoints]);
  const sourceContainerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLDivElement | null>(null);

  const activeLineNum = trace?.steps[currentStepIdx]?.line ?? null;
  useEffect(() => {
    const container = sourceContainerRef.current;
    const activeRow = activeLineRef.current;
    if (!container || !activeRow) return;
    const rowTop = activeRow.offsetTop;
    const rowHeight = activeRow.offsetHeight;
    const targetScrollTop = Math.max(
      0,
      rowTop - container.clientHeight / 2 + rowHeight / 2
    );
    container.scrollTop = targetScrollTop;
  }, [activeLineNum, currentStepIdx]);

  const runTrace = useCallback(
    async (customDriver?: string, customBreakpoints?: number[]) => {
      if (language !== 'python') return;
      const effectiveDriver = customDriver ?? driverCode;
      const effectiveBps = customBreakpoints ?? breakpoints;

      setIsTracing(true);
      setTraceError(null);
      try {
        const data = simulateLocalPythonTrace({
          code,
          driverCode: effectiveDriver,
          breakpoints: effectiveBps,
          maxSteps: 220,
        });
        if (data.error) {
          setTraceError(data.error);
          return;
        }
        setTrace(data);

        // Merge any inline breakpoint() / pdb.set_trace() lines found in source
        const mergedBps = Array.from(
          new Set([...effectiveBps, ...(data.inlineBreakpointLines ?? [])])
        ).sort((a, b) => a - b);
        if (mergedBps.length !== effectiveBps.length) {
          setBreakpoints(mergedBps);
        }

        // Start paused on the first hit breakpoint, or the first executable line step
        const firstBpIdx = data.steps.findIndex((s) => s.hitBreakpoint);
        const firstLineIdx = data.steps.findIndex((s) => s.event === 'line');
        const initialIdx =
          firstBpIdx >= 0 ? firstBpIdx : firstLineIdx >= 0 ? firstLineIdx : 0;
        setCurrentStepIdx(initialIdx);

        if (data.inspectFunctions.length > 0) {
          setSelectedInspectFnName((prev) =>
            data.inspectFunctions.some((f) => f.name === prev)
              ? prev
              : data.inspectFunctions[0].name
          );
        }

        const startStep = data.steps[initialIdx];
        setPdbLog([
          {
            id: Date.now(),
            prompt: '(Pdb)',
            input: 'start',
            output: [
              `CPython ${data.pythonVersion} runtime trace captured (${data.steps.length} steps in ${data.totalElapsedMs} ms, peak tracemalloc ${data.peakTracemallocKb} KB).`,
              ...(startStep
                ? [
                    `> <user_code>(${startStep.line})${startStep.functionName}()`,
                    `-> ${(code.split(/\r?\n/)[startStep.line - 1] ?? '').trim()}`,
                  ]
                : ['Execution completed without user-code frame steps.']),
            ],
          },
        ]);
      } catch (err: unknown) {
        setTraceError(
          err instanceof Error
            ? err.message
            : 'Unable to reach Python runtime debugger backend.'
        );
      } finally {
        setIsTracing(false);
      }
    },
    [breakpoints, code, driverCode, language]
  );

  // Automatically capture an initial trace when entering Python Debugger in Python mode
  useEffect(() => {
    if (language === 'python') {
      const nextDriver = getDefaultPythonDriver(activePreset.id, code);
      runTrace(nextDriver, []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, activePreset.id]);

  if (language !== 'python') {
    return (
      <section
        aria-label="Python Runtime Debugger"
        className="p-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 text-center space-y-4"
      >
        <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-blue-600/10 text-blue-600 dark:text-blue-400">
          <Bug className="w-5 h-5" />
        </div>
        <div className="space-y-1 max-w-lg mx-auto">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Python Runtime Debugger Requires Python Mode
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Interactive <code className="font-mono">pdb</code> stepping, live{' '}
            <code className="font-mono">inspect</code> / <code className="font-mono">dis</code>{' '}
            introspection, and <code className="font-mono">code.interact()</code> frame REPL run
            directly on CPython. Switch the active runtime to Python to start debugging.
          </p>
        </div>
        <button
          type="button"
          onClick={onSwitchToPython}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>Switch to Python & Launch Debugger</span>
        </button>
      </section>
    );
  }

  const steps = trace?.steps ?? [];
  const activeStep = steps[currentStepIdx] ?? null;

  const toggleBreakpoint = (lineNum: number) => {
    setBreakpoints((prev) =>
      prev.includes(lineNum)
        ? prev.filter((l) => l !== lineNum)
        : [...prev, lineNum].sort((a, b) => a - b)
    );
  };

  const evaluateInPausedFrame = async (
    expression: string,
    _includeReplHistory: boolean
  ): Promise<PythonInteractResponse> => {
    return evaluateLocalPythonExpression(
      activeStep,
      expression,
      trace?.inspectFunctions ?? []
    );
  };

  const handleSubmitPdb = async (rawCmd?: string) => {
    const command = (rawCmd ?? pdbInput).trim();
    if (!command) return;
    setPdbInput('');

    const result = executePdbCommand(
      command,
      steps,
      currentStepIdx,
      breakpointSet,
      codeLines
    );

    if (typeof result.nextStepIndex === 'number') {
      setCurrentStepIdx(result.nextStepIndex);
    }

    if (result.toggleBreakpointLine) {
      const { line, action } = result.toggleBreakpointLine;
      setBreakpoints((prev) =>
        action === 'add'
          ? Array.from(new Set([...prev, line])).sort((a, b) => a - b)
          : prev.filter((l) => l !== line)
      );
    }

    if (result.needsRemoteEvalExpression) {
      setIsPdbEvaluating(true);
      try {
        const evalRes = await evaluateInPausedFrame(
          result.needsRemoteEvalExpression,
          false
        );
        const lines: string[] = [];
        if (evalRes.stdout.trim()) lines.push(evalRes.stdout.trimEnd());
        if (evalRes.resultRepr !== null) lines.push(evalRes.resultRepr);
        if (evalRes.error) lines.push(`*** ${evalRes.error}`);
        if (lines.length === 0) lines.push('None');

        setPdbLog((prev) => [
          ...prev,
          {
            id: Date.now() + Math.random(),
            prompt: '(Pdb)',
            input: command,
            output: lines,
            isError: Boolean(evalRes.error),
          },
        ]);
      } catch (err: unknown) {
        setPdbLog((prev) => [
          ...prev,
          {
            id: Date.now() + Math.random(),
            prompt: '(Pdb)',
            input: command,
            output: [
              `*** ${err instanceof Error ? err.message : 'Evaluation failed'}`,
            ],
            isError: true,
          },
        ]);
      } finally {
        setIsPdbEvaluating(false);
      }
      return;
    }

    setPdbLog((prev) => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        prompt: '(Pdb)',
        input: command,
        output: result.outputLines,
      },
    ]);
  };

  const handleSubmitRepl = async (rawExpr?: string) => {
    const expr = (rawExpr ?? replInput).trim();
    if (!expr) return;
    setReplInput('');
    setIsReplEvaluating(true);

    try {
      const res = await evaluateInPausedFrame(expr, true);
      const outputLines: string[] = [];
      if (res.stdout.trim()) outputLines.push(res.stdout.trimEnd());
      if (res.resultRepr !== null) outputLines.push(res.resultRepr);
      if (res.error) outputLines.push(res.error);

      if (!res.error) {
        setReplHistory((prev) => [...prev.slice(-11), expr]);
      }

      setReplLog((prev) => [
        ...prev,
        {
          id: Date.now() + Math.random(),
          prompt: '>>>',
          input: expr,
          output: outputLines.length > 0 ? outputLines : ['(executed)'],
          isError: Boolean(res.error),
        },
      ]);
    } catch (err: unknown) {
      setReplLog((prev) => [
        ...prev,
        {
          id: Date.now() + Math.random(),
          prompt: '>>>',
          input: expr,
          output: [err instanceof Error ? err.message : 'REPL evaluation failed'],
          isError: true,
        },
      ]);
    } finally {
      setIsReplEvaluating(false);
    }
  };

  const handleInsertInlineBreakpoint = (snippet: string) => {
    const targetLine = activeStep?.line ?? Math.min(5, codeLines.length);
    const lines = code.split(/\r?\n/);
    const refLine = lines[Math.max(0, targetLine - 1)] ?? '';
    const indentMatch = refLine.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1] : '    ';
    lines.splice(Math.max(0, targetLine - 1), 0, `${indent}${snippet}`);
    const updated = lines.join('\n');
    onChangeCode(updated);
    setBreakpoints((prev) =>
      Array.from(new Set([...prev, targetLine])).sort((a, b) => a - b)
    );
  };

  const activeInspectFn =
    trace?.inspectFunctions.find((f) => f.name === selectedInspectFnName) ??
    trace?.inspectFunctions[0] ??
    null;

  return (
    <div className="space-y-5">
      {/* Compact Header Bar */}
      <div className="px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Bug className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="font-bold text-slate-900 dark:text-slate-100">
            CPython {trace?.pythonVersion ?? '3.11'} Runtime Debugger
          </span>
          <span aria-hidden="true" className="text-slate-400">
            ·
          </span>
          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
            pdb · inspect · code.interact() · tracemalloc · dis
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => runTrace()}
            disabled={isTracing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isTracing ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
            <span>{isTracing ? 'Tracing CPython...' : 'Start / Re-run Debug Trace'}</span>
          </button>

          <button
            type="button"
            aria-expanded={showToolkitTable}
            onClick={() => setShowToolkitTable((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{showToolkitTable ? 'Hide Tool Guide' : 'Show Tool Guide'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${
                showToolkitTable ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {traceError && (
        <div
          role="alert"
          className="p-3.5 rounded-lg border border-rose-500/60 bg-rose-50 dark:bg-rose-950/35 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-rose-900 dark:text-rose-100">
              Runtime Debug Trace Blocked or Failed
            </div>
            <p className="font-mono text-[11px] mt-0.5">{traceError}</p>
          </div>
        </div>
      )}

      {/* Main Split Debugging Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left 7 Columns: Step Controls, Driver Snippet, Breakpoint Source Gutter & Output */}
        <div className="xl:col-span-7 space-y-4">
          {/* Stepper Controls Bar */}
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Debugger step controls"
                className="flex flex-wrap items-center gap-1.5"
              >
                <button
                  type="button"
                  onClick={() =>
                    setCurrentStepIdx((idx) =>
                      findNextContinueBreakpoint(steps, idx, breakpointSet)
                    )
                  }
                  disabled={steps.length === 0 || currentStepIdx >= steps.length - 1}
                  title="Continue to next breakpoint (c)"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40 rounded-md transition-colors cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Continue</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setCurrentStepIdx((idx) => findNextStepOver(steps, idx))
                  }
                  disabled={steps.length === 0 || currentStepIdx >= steps.length - 1}
                  title="Step Over (n)"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 disabled:opacity-40 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer"
                >
                  <StepForward className="w-3.5 h-3.5" />
                  <span>Step Over</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setCurrentStepIdx((idx) => findNextStepInto(steps, idx))
                  }
                  disabled={steps.length === 0 || currentStepIdx >= steps.length - 1}
                  title="Step Into (s)"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 disabled:opacity-40 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer"
                >
                  <ArrowDownToLine className="w-3.5 h-3.5" />
                  <span>Step Into</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setCurrentStepIdx((idx) => findNextStepOut(steps, idx))
                  }
                  disabled={steps.length === 0 || currentStepIdx >= steps.length - 1}
                  title="Step Out (r)"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 disabled:opacity-40 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer"
                >
                  <ArrowUpFromLine className="w-3.5 h-3.5" />
                  <span>Step Out</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentStepIdx((idx) => Math.max(0, idx - 1))}
                  disabled={steps.length === 0 || currentStepIdx <= 0}
                  title="Step Back in recorded trace"
                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer"
                >
                  <StepBack className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentStepIdx(0)}
                  disabled={steps.length === 0 || currentStepIdx === 0}
                  title="Restart to step 1"
                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              {activeStep && (
                <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  Step{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {currentStepIdx + 1}/{steps.length}
                  </strong>{' '}
                  · L{activeStep.line} · {activeStep.tracemallocCurrentKb} KB
                </div>
              )}
            </div>

            {steps.length > 1 && (
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  aria-label="Scrub Python execution step"
                  min={0}
                  max={steps.length - 1}
                  value={currentStepIdx}
                  onChange={(e) => setCurrentStepIdx(Number(e.target.value))}
                  className="flex-1 accent-blue-600 cursor-pointer"
                />
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                  {activeStep?.functionName}() · {activeStep?.event}
                </span>
              </div>
            )}
          </div>

          {/* Interactive Breakpoint Source Listing */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden">
            <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                Click any line number to toggle a breakpoint
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {breakpoints.length} {breakpoints.length === 1 ? 'breakpoint' : 'breakpoints'} active
              </span>
            </div>

            <div
              ref={sourceContainerRef}
              className="relative max-h-[360px] overflow-y-auto font-mono text-xs leading-6"
            >
              {codeLines.map((lineText, idx) => {
                const lineNum = idx + 1;
                const isCurrentLine = activeStep?.line === lineNum;
                const hasBp = breakpointSet.has(lineNum);
                const inlineLocalsPreview =
                  isCurrentLine && activeStep && activeStep.locals.length > 0
                    ? activeStep.locals
                        .slice(0, 3)
                        .map((v) => `${v.name}=${v.repr}`)
                        .join(', ')
                    : null;

                return (
                  <div
                    key={lineNum}
                    ref={isCurrentLine ? activeLineRef : undefined}
                    data-active-line={isCurrentLine ? 'true' : undefined}
                    className={`flex items-start px-2 border-b border-transparent ${
                      isCurrentLine
                        ? 'bg-amber-500/15 dark:bg-amber-500/20 text-slate-950 dark:text-amber-50'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-900/60 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      aria-label={`Toggle breakpoint on line ${lineNum}`}
                      aria-pressed={hasBp}
                      onClick={() => toggleBreakpoint(lineNum)}
                      className="w-12 shrink-0 flex items-center justify-end gap-1 pr-2 select-none text-[11px] tabular-nums text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          hasBp ? 'bg-rose-500' : 'bg-transparent'
                        }`}
                      />
                      <span className={isCurrentLine ? 'font-bold text-amber-600 dark:text-amber-400' : ''}>
                        {lineNum}
                      </span>
                    </button>

                    <span className="w-4 shrink-0 text-amber-600 dark:text-amber-400 font-bold select-none">
                      {isCurrentLine ? <ArrowRight className="w-3.5 h-3.5 mt-1" /> : null}
                    </span>

                    <div className="flex-1 min-w-0 flex items-baseline justify-between gap-3 pr-2">
                      <span className="whitespace-pre overflow-x-auto">{lineText || ' '}</span>
                      {inlineLocalsPreview && (
                        <span className="text-[11px] text-amber-700 dark:text-amber-300/90 truncate max-w-[260px] shrink-0">
                          # {inlineLocalsPreview}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Debug Entry Call Driver & Runtime Stdout / Return Value */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="python-debug-driver"
                  className="text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap"
                >
                  Debug Entry Call
                </label>
                <button
                  type="button"
                  onClick={() => runTrace()}
                  className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                >
                  Run with input
                </button>
              </div>
              <textarea
                id="python-debug-driver"
                value={driverCode}
                onChange={(e) => setDriverCode(e.target.value)}
                rows={4}
                spellCheck={false}
                className="w-full p-2.5 font-mono text-[11px] leading-5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500 resize-y"
              />
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Runtime Output, Return Value & Traceback
              </div>
              <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] leading-5 max-h-28 overflow-y-auto space-y-1">
                {trace?.exceptionTraceback ? (
                  <pre className="text-rose-600 dark:text-rose-400 whitespace-pre-wrap">
                    {trace.exceptionTraceback}
                  </pre>
                ) : (
                  <>
                    {trace?.stdout && (
                      <pre className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                        {trace.stdout}
                      </pre>
                    )}
                    <div className="text-emerald-700 dark:text-emerald-400">
                      Return: {trace?.returnValueRepr ?? 'None'}
                    </div>
                    {trace?.truncated && (
                      <div className="text-slate-500 dark:text-slate-400">
                        (Trace capped at {trace.steps.length} steps for instant responsiveness)
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right 5 Columns: Tabbed pdb / inspect & dis / code.interact() REPL */}
        <div className="xl:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 overflow-hidden flex flex-col">
          {/* Sub-Tab Selector */}
          <div
            role="tablist"
            aria-label="Python debugging tools"
            className="p-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 grid grid-cols-3 gap-1"
          >
            {(
              [
                { id: 'pdb', label: 'pdb & Frames', icon: Bug },
                { id: 'inspect', label: 'inspect & dis', icon: SearchCode },
                { id: 'repl', label: 'code.interact()', icon: Terminal },
              ] as { id: DebuggerSubTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* SUB-TAB 1: pdb Command Prompt + Live Frame Locals + inspect.stack() */}
          {activeSubTab === 'pdb' && (
            <div className="p-4 space-y-4">
              {/* Live Local Variables Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Paused Frame Locals ({activeStep?.functionName ?? 'module'})
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {activeStep?.locals.length ?? 0} vars
                  </span>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto max-h-44 overflow-y-auto bg-slate-50 dark:bg-slate-950">
                  <table className="w-full text-left border-collapse font-mono text-[11px] tabular-nums">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-100/70 dark:bg-slate-900/70">
                        <th className="py-1.5 px-2.5">Name</th>
                        <th className="py-1.5 px-2">Type</th>
                        <th className="py-1.5 px-2">Value</th>
                        <th className="py-1.5 px-2.5 text-right">Size</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {!activeStep || activeStep.locals.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-3 text-center text-slate-500 dark:text-slate-400 font-sans">
                            No local variables bound at this step yet. Step forward to inspect bindings.
                          </td>
                        </tr>
                      ) : (
                        activeStep.locals.map((v) => (
                          <tr key={v.name}>
                            <td className="py-1.5 px-2.5 font-semibold text-blue-600 dark:text-blue-400">
                              {v.name}
                            </td>
                            <td className="py-1.5 px-2 text-slate-500 dark:text-slate-400">
                              {v.typeName}
                            </td>
                            <td className="py-1.5 px-2 text-slate-800 dark:text-slate-200 break-all">
                              {v.repr}
                            </td>
                            <td className="py-1.5 px-2.5 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {v.sizeBytes} B
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Active Call Stack (inspect.stack()) */}
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Call Stack (<code className="font-mono text-[11px]">inspect.stack()</code>)
                </div>
                <div className="space-y-1 font-mono text-[11px]">
                  {activeStep?.stackFrames.map((sf, idx) => (
                    <div
                      key={`${sf.functionName}-${sf.line}-${idx}`}
                      className={`px-2.5 py-1.5 rounded border flex items-center justify-between gap-2 ${
                        idx === activeStep.stackFrames.length - 1
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500/50 text-blue-900 dark:text-blue-200 font-semibold'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <span className="truncate">
                        {sf.functionName}({sf.argsSummary})
                      </span>
                      <span className="shrink-0 text-[10px]">L{sf.line}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Interactive (Pdb) Command Console */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Interactive <code className="font-mono">(Pdb)</code> Prompt
                  </span>
                  <div className="flex items-center gap-1">
                    {['n', 's', 'w', 'l', 'a', 'help'].map((quickCmd) => (
                      <button
                        key={quickCmd}
                        type="button"
                        onClick={() => handleSubmitPdb(quickCmd)}
                        className="px-1.5 py-0.5 font-mono text-[11px] bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        {quickCmd}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  aria-label="Pdb console output"
                  className="p-2.5 rounded-md bg-slate-950 text-slate-100 font-mono text-[11px] leading-5 h-40 overflow-y-auto space-y-2 border border-slate-800"
                >
                  {pdbLog.map((entry) => (
                    <div key={entry.id} className="space-y-0.5">
                      <div className="text-blue-400">
                        {entry.prompt} <span className="text-slate-100">{entry.input}</span>
                      </div>
                      {entry.output.map((line, i) => (
                        <div
                          key={i}
                          className={`whitespace-pre-wrap ${
                            entry.isError ? 'text-rose-400' : 'text-slate-300'
                          }`}
                        >
                          {line}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSubmitPdb();
                  }}
                  className="flex items-center gap-2"
                >
                  <div className="flex-1 relative flex items-center">
                    <span className="absolute left-2.5 font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 select-none">
                      (Pdb)
                    </span>
                    <input
                      type="text"
                      aria-label="Pdb command input"
                      placeholder="n, s, c, w, l, a, b 17, p tokens..."
                      value={pdbInput}
                      onChange={(e) => setPdbInput(e.target.value)}
                      className="w-full pl-14 pr-3 py-1.5 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isPdbEvaluating}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md cursor-pointer shrink-0"
                  >
                    <CornerDownLeft className="w-3.5 h-3.5" />
                    <span>Run</span>
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* SUB-TAB 2: inspect Module & dis Bytecode Introspection */}
          {activeSubTab === 'inspect' && (
            <div className="p-4 space-y-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {(trace?.inspectFunctions ?? []).map((fnInfo) => {
                  const isSelected = activeInspectFn?.name === fnInfo.name;
                  return (
                    <button
                      key={fnInfo.name}
                      type="button"
                      onClick={() => setSelectedInspectFnName(fnInfo.name)}
                      className={`px-2.5 py-1 font-mono text-[11px] rounded-md border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-blue-600/15 dark:bg-blue-600/20 border-blue-600 dark:border-blue-500 text-blue-800 dark:text-blue-200 font-semibold'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {fnInfo.name}()
                    </button>
                  );
                })}
              </div>

              {!activeInspectFn ? (
                <div className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                  Run a Python debug trace to introspect functions with <code className="font-mono">inspect</code> and <code className="font-mono">dis</code>.
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                      <Code2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>inspect.signature()</span>
                      <span aria-hidden="true">·</span>
                      <span>Line {activeInspectFn.startLine} ({activeInspectFn.lineCount} lines)</span>
                      {activeInspectFn.isGenerator && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-600 dark:text-amber-400">Generator</span>
                        </>
                      )}
                    </div>
                    <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 break-all">
                      {activeInspectFn.signature}
                    </div>
                  </div>

                  {/* inspect.signature().parameters */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Parameters{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        (<code className="font-mono text-[11px]">inspect.signature().parameters</code>)
                      </span>
                    </div>
                    <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden bg-slate-50 dark:bg-slate-950">
                      <table className="w-full text-left border-collapse font-mono text-[11px]">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-100/70 dark:bg-slate-900/70">
                            <th className="py-1.5 px-2.5">Param</th>
                            <th className="py-1.5 px-2">Kind</th>
                            <th className="py-1.5 px-2.5">Default</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                          {activeInspectFn.parameters.map((p) => (
                            <tr key={p.name}>
                              <td className="py-1.5 px-2.5 font-semibold text-blue-600 dark:text-blue-400">
                                {p.name}
                              </td>
                              <td className="py-1.5 px-2 text-slate-600 dark:text-slate-400">
                                {p.kind}
                              </td>
                              <td className="py-1.5 px-2.5 text-slate-700 dark:text-slate-300">
                                {p.defaultValue ?? ' - '}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* dis.Bytecode Disassembly */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      CPython Bytecode{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        (<code className="font-mono text-[11px]">dis.Bytecode({activeInspectFn.name})</code>)
                      </span>
                    </div>
                    <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-y-auto max-h-56 bg-slate-950 text-slate-200 font-mono text-[11px] tabular-nums">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400 bg-slate-900/90 sticky top-0">
                            <th className="py-1.5 px-2.5">Line</th>
                            <th className="py-1.5 px-2">Offset</th>
                            <th className="py-1.5 px-2">Instruction</th>
                            <th className="py-1.5 px-2.5">Arg</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {activeInspectFn.bytecode.map((op, idx) => (
                            <tr key={`${op.offset}-${idx}`}>
                              <td className="py-1 px-2.5 text-slate-500">
                                {op.line ?? ''}
                              </td>
                              <td className="py-1 px-2 text-slate-500">{op.offset}</td>
                              <td className="py-1 px-2 text-amber-400 font-semibold">
                                {op.opname}
                              </td>
                              <td className="py-1 px-2.5 text-emerald-400 truncate max-w-[140px]">
                                {op.argrepr}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB 3: code.interact() Live Frame REPL */}
          {activeSubTab === 'repl' && (
            <div className="p-4 space-y-3">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Live{' '}
                  <code className="font-mono text-blue-600 dark:text-blue-400">
                    code.interact(local=locals())
                  </code>{' '}
                  Console
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Bound to paused step #{currentStepIdx + 1} (
                  <code className="font-mono">{activeStep?.functionName ?? 'module'}()</code> at
                  line {activeStep?.line ?? 1}). Evaluate expressions or call{' '}
                  <code className="font-mono">inspect</code> / <code className="font-mono">pprint</code>{' '}
                  directly in CPython.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  'list(locals().keys())',
                  activeInspectFn ? `str(inspect.signature(${activeInspectFn.name}))` : 'dir()',
                  activeStep?.locals[0] ? `type(${activeStep.locals[0].name})` : 'sum(range(10))',
                  'pprint.pprint(locals())',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => handleSubmitRepl(sample)}
                    className="px-2 py-1 font-mono text-[11px] bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded border border-slate-200 dark:border-slate-700 cursor-pointer truncate max-w-full"
                  >
                    {sample}
                  </button>
                ))}
              </div>

              <div
                aria-label="Python interactive REPL output"
                className="p-3 rounded-md bg-slate-950 text-slate-100 font-mono text-[11px] leading-5 h-64 overflow-y-auto space-y-2 border border-slate-800"
              >
                <div className="text-slate-400">
                  Python {trace?.pythonVersion ?? '3.11'}  -  code.InteractiveInterpreter (paused in{' '}
                  {activeStep?.functionName ?? '__main__'} at L{activeStep?.line ?? 1})
                </div>
                {replLog.map((entry) => (
                  <div key={entry.id} className="space-y-0.5">
                    <div className="text-emerald-400">
                      {entry.prompt} <span className="text-slate-100">{entry.input}</span>
                    </div>
                    {entry.output.map((line, idx) => (
                      <div
                        key={idx}
                        className={`whitespace-pre-wrap ${
                          entry.isError ? 'text-rose-400' : 'text-slate-300'
                        }`}
                      >
                        {line}
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSubmitRepl();
                }}
                className="flex items-center gap-2"
              >
                <div className="flex-1 relative flex items-center">
                  <span className="absolute left-2.5 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 select-none">
                    &gt;&gt;&gt;
                  </span>
                  <input
                    type="text"
                    aria-label="Python code.interact expression input"
                    placeholder="Evaluate Python in paused frame (e.g. len(tokens) or inspect.signature(...))"
                    value={replInput}
                    onChange={(e) => setReplInput(e.target.value)}
                    className="w-full pl-11 pr-3 py-1.5 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isReplEvaluating}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 rounded-md cursor-pointer shrink-0"
                >
                  <CornerDownLeft className="w-3.5 h-3.5" />
                  <span>Eval</span>
                </button>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Python Runtime Debugging Toolkit Reference Table (Tool | Typical use) */}
      {showToolkitTable && (
        <section
          aria-label="Python Runtime Debugging Toolkit"
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 overflow-hidden"
        >
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Python Standard Library Runtime Debugging Guide
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Click any action to jump directly to the live tool or insert a breakpoint
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  <th className="py-2 px-4 w-36">Tool</th>
                  <th className="py-2 px-3">Typical use</th>
                  <th className="py-2 px-3 w-56">Snippet</th>
                  <th className="py-2 px-4 text-right w-36">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                {PYTHON_DEBUG_TOOLS.map((entry) => (
                  <tr
                    key={entry.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2 px-4 font-mono font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                      {entry.tool}
                    </td>
                    <td className="py-2 px-3 text-slate-700 dark:text-slate-300 leading-snug">
                      {entry.typicalUse}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {entry.sampleSnippet}
                    </td>
                    <td className="py-2 px-4 text-right whitespace-nowrap">
                      {entry.id === 'breakpoint' ? (
                        <button
                          type="button"
                          onClick={() => handleInsertInlineBreakpoint('breakpoint()')}
                          className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {`Insert at L${activeStep?.line ?? 1}`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setActiveSubTab(entry.targetPane)}
                          className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {`Open ${entry.targetPane === 'repl' ? 'REPL' : entry.targetPane} →`}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
