export interface PythonLocalVar {
  name: string;
  typeName: string;
  repr: string;
  sizeBytes: number;
}

export interface PythonStackFrame {
  functionName: string;
  line: number;
  fileName: string;
  argsSummary: string;
}

export interface PythonDebugStep {
  stepIndex: number;
  event: 'call' | 'line' | 'return' | 'exception';
  functionName: string;
  line: number;
  depth: number;
  elapsedUs: number;
  tracemallocCurrentKb: number;
  tracemallocPeakKb: number;
  hitBreakpoint: boolean;
  locals: PythonLocalVar[];
  stackFrames: PythonStackFrame[];
  returnValue?: string;
  returnValueRepr?: string;
}

export interface PythonInspectParam {
  name: string;
  kind: string;
  defaultValue: string | null;
}

export interface PythonBytecodeOp {
  line: number | null;
  offset: number;
  opname: string;
  argrepr: string;
}

export interface PythonInspectFunctionInfo {
  name: string;
  signature: string;
  startLine: number;
  lineCount: number;
  isGenerator: boolean;
  parameters: PythonInspectParam[];
  bytecode: PythonBytecodeOp[];
}

export interface PythonDebugTraceResponse {
  pythonVersion: string;
  totalElapsedMs: number;
  peakTracemallocKb: number;
  truncated: boolean;
  steps: PythonDebugStep[];
  inspectFunctions: PythonInspectFunctionInfo[];
  inlineBreakpointLines: number[];
  stdout: string;
  returnValueRepr: string | null;
  exceptionTraceback: string | null;
  error?: string;
}

export interface PythonInteractResponse {
  stdout: string;
  resultRepr: string | null;
  resultType: string | null;
  updatedLocals?: PythonLocalVar[];
  error: string | null;
}

export interface PythonDebugToolEntry {
  id: 'pdb' | 'inspect' | 'code_interact' | 'breakpoint' | 'tracemalloc' | 'dis';
  tool: string;
  typicalUse: string;
  sampleSnippet: string;
  targetPane: 'pdb' | 'inspect' | 'repl';
}

export const PYTHON_DEBUG_TOOLS: PythonDebugToolEntry[] = [
  {
    id: 'pdb',
    tool: 'pdb',
    typicalUse:
      'Interactive step-through debugger: set line breakpoints, step over/into frames (n/s/c/r), inspect call stack (w), and evaluate variables (p).',
    sampleSnippet: 'import pdb; pdb.set_trace()',
    targetPane: 'pdb',
  },
  {
    id: 'inspect',
    tool: 'inspect module',
    typicalUse:
      'Live runtime introspection of function signatures, argument bindings, source slices, closure vars, and active call frames (inspect.stack()).',
    sampleSnippet: 'inspect.signature(extract_token_ngrams)',
    targetPane: 'inspect',
  },
  {
    id: 'code_interact',
    tool: 'code.interact()',
    typicalUse:
      'Drop into an interactive Python REPL bound to the paused frame’s live locals() and globals() to probe state and test fixes on the fly.',
    sampleSnippet: 'code.interact(local=locals())',
    targetPane: 'repl',
  },
  {
    id: 'breakpoint',
    tool: 'breakpoint()',
    typicalUse:
      'PEP 553 built-in pause hook that triggers the debugger directly at a specific line inside loops or branches.',
    sampleSnippet: 'breakpoint()',
    targetPane: 'pdb',
  },
  {
    id: 'tracemalloc',
    tool: 'tracemalloc',
    typicalUse:
      'Tracks live CPython heap allocation bytes and peak memory residency at every traced line step.',
    sampleSnippet: 'tracemalloc.get_traced_memory()',
    targetPane: 'pdb',
  },
  {
    id: 'dis',
    tool: 'dis module',
    typicalUse:
      'Disassembles CPython bytecode instructions per function to reveal hidden loop, lookup, or allocation overhead.',
    sampleSnippet: 'dis.dis(extract_token_ngrams)',
    targetPane: 'inspect',
  },
];

export function getDefaultPythonDriver(presetId: string, code: string): string {
  if (presetId === 'py-litestar-polars') {
    if (code.includes('build_lazy_feature_plan')) {
      return [
        'sample_frame = pl.DataFrame([',
        '    {"shard": "us-east", "latency_ms": 14.2},',
        '    {"shard": "us-east", "latency_ms": 22.8},',
        '    {"shard": "eu-west", "latency_ms": 11.6},',
        '])',
        'plan = build_lazy_feature_plan(sample_frame)',
        '_result = execute_native_polars(plan).to_arrow()',
      ].join('\n');
    }
    return [
      'sample_chunk = pl.LazyFrame([',
      '    {"shard": "us-east", "latency_ms": [12.4, 18.2, 25.0]},',
      '    {"shard": "eu-west", "latency_ms": [9.5, 14.1, 21.3]},',
      '])',
      '_result = enrich_partition_eager(sample_chunk)',
    ].join('\n');
  }

  if (presetId === 'py-fastapi-pandas-scipy') {
    if (code.includes('normalize_dataframe_vectorized')) {
      return [
        'sample_df = pd.DataFrame([',
        '    {"signal": 1.2}, {"signal": 2.8}, {"signal": 1.9}, {"signal": 3.4}, {"signal": 2.1}',
        '])',
        'scored = normalize_dataframe_vectorized(sample_df)',
        '_result = run_scipy_sparse_filter(scored["score"].to_numpy())',
      ].join('\n');
    }
    return [
      'sample_df = pd.DataFrame([',
      '    {"signal": 1.2}, {"signal": 2.8}, {"signal": 1.9}, {"signal": 3.4}',
      '])',
      'scored = normalize_dataframe_rows(sample_df)',
      '_result = run_scipy_dense_filter(scored["score"].tolist())',
    ].join('\n');
  }

  if (presetId === 'py-log-analytics') {
    return [
      'sample_logs = [',
      '    \'{"id": "evt-01", "msg": "cache miss shard alpha retry timeout"}\',',
      '    \'{"id": "evt-02", "msg": "worker pool flush shard alpha ok"}\',',
      ']',
      '_result = run_telemetry_pipeline(sample_logs)',
    ].join('\n');
  }

  if (presetId === 'py-graph-shortest') {
    return [
      'sample_edges = [(0, 1, 4.0), (0, 2, 1.5), (2, 1, 2.0), (1, 3, 1.0), (2, 3, 5.0)]',
      '_result = benchmark_network_routing(sample_edges, 4)',
    ].join('\n');
  }

  // Fallback: inspect last defined function in custom Python buffer
  const fnMatches = Array.from(code.matchAll(/^def\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\)/gm));
  const lastFn = fnMatches[fnMatches.length - 1];
  if (lastFn) {
    const fnName = lastFn[1];
    const params = lastFn[2]
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    const args = params.map((_, idx) => (idx === 0 ? '[1, 2, 3, 4]' : '2')).join(', ');
    return `_result = ${fnName}(${args})`;
  }

  return '_result = None';
}

export function findNextStepInto(steps: PythonDebugStep[], currentIndex: number): number {
  if (steps.length === 0) return 0;
  for (let i = currentIndex + 1; i < steps.length; i++) {
    if (steps[i].event === 'line' || steps[i].event === 'exception') {
      return i;
    }
  }
  return Math.min(steps.length - 1, currentIndex + 1);
}

export function findNextStepOver(steps: PythonDebugStep[], currentIndex: number): number {
  if (steps.length === 0) return 0;
  const current = steps[currentIndex];
  if (!current) return 0;
  const targetDepth = current.depth;
  for (let i = currentIndex + 1; i < steps.length; i++) {
    const s = steps[i];
    if (s.hitBreakpoint) return i;
    if (s.depth <= targetDepth && (s.event === 'line' || s.event === 'return' || s.event === 'exception')) {
      return i;
    }
  }
  return steps.length - 1;
}

export function findNextStepOut(steps: PythonDebugStep[], currentIndex: number): number {
  if (steps.length === 0) return 0;
  const current = steps[currentIndex];
  if (!current) return 0;
  const targetDepth = Math.max(0, current.depth - 1);
  for (let i = currentIndex + 1; i < steps.length; i++) {
    const s = steps[i];
    if (s.hitBreakpoint) return i;
    if (s.depth <= targetDepth && (s.event === 'line' || s.event === 'return' || s.event === 'exception')) {
      return i;
    }
  }
  return steps.length - 1;
}

export function findNextContinueBreakpoint(
  steps: PythonDebugStep[],
  currentIndex: number,
  breakpoints: Set<number>
): number {
  if (steps.length === 0) return 0;
  for (let i = currentIndex + 1; i < steps.length; i++) {
    const s = steps[i];
    if (
      s.event === 'exception' ||
      s.hitBreakpoint ||
      (s.event === 'line' && breakpoints.has(s.line))
    ) {
      return i;
    }
  }
  return steps.length - 1;
}

export interface PdbCommandResult {
  outputLines: string[];
  nextStepIndex?: number;
  toggleBreakpointLine?: { line: number; action: 'add' | 'remove' };
  needsRemoteEvalExpression?: string;
}

export function executePdbCommand(
  rawCommand: string,
  steps: PythonDebugStep[],
  currentStepIndex: number,
  breakpoints: Set<number>,
  sourceLines: string[]
): PdbCommandResult {
  const trimmed = rawCommand.trim();
  if (!trimmed) {
    return { outputLines: [] };
  }

  const [cmdRaw, ...rest] = trimmed.split(/\s+/);
  const cmd = cmdRaw.toLowerCase();
  const argStr = rest.join(' ').trim();
  const currentStep = steps[currentStepIndex];

  if (cmd === 'h' || cmd === 'help') {
    return {
      outputLines: [
        'Documented (Pdb) commands:',
        '  n / next       Step over to the next line in the current frame',
        '  s / step       Step into function calls line by line',
        '  c / continue   Continue execution until the next breakpoint or end',
        '  r / return     Step out until the current function returns',
        '  l / list       Show source code context around the current line',
        '  w / where / bt Print active call stack (inspect.stack())',
        '  a / args       Print arguments and local variables of current frame',
        '  b <line>       Add a breakpoint at <line>',
        '  cl <line>      Clear breakpoint at <line>',
        '  p <expr>       Evaluate and print expression in the paused frame',
        '  whatis <expr>  Show runtime Python type of <expr>',
      ],
    };
  }

  if (cmd === 'n' || cmd === 'next') {
    const nextIdx = findNextStepOver(steps, currentStepIndex);
    const target = steps[nextIdx];
    return {
      nextStepIndex: nextIdx,
      outputLines: target
        ? [`> <user_code>(${target.line})${target.functionName}()`, `-> ${(sourceLines[target.line - 1] ?? '').trim()}`]
        : ['Program finished.'],
    };
  }

  if (cmd === 's' || cmd === 'step') {
    const nextIdx = findNextStepInto(steps, currentStepIndex);
    const target = steps[nextIdx];
    return {
      nextStepIndex: nextIdx,
      outputLines: target
        ? [`> <user_code>(${target.line})${target.functionName}()`, `-> ${(sourceLines[target.line - 1] ?? '').trim()}`]
        : ['Program finished.'],
    };
  }

  if (cmd === 'r' || cmd === 'return') {
    const nextIdx = findNextStepOut(steps, currentStepIndex);
    const target = steps[nextIdx];
    return {
      nextStepIndex: nextIdx,
      outputLines: target
        ? [
            `--Return-- <user_code>(${target.line})${target.functionName}()${
              target.returnValue ? ` -> ${target.returnValue}` : ''
            }`,
          ]
        : ['Program finished.'],
    };
  }

  if (cmd === 'c' || cmd === 'cont' || cmd === 'continue') {
    const nextIdx = findNextContinueBreakpoint(steps, currentStepIndex, breakpoints);
    const target = steps[nextIdx];
    const hitBp = target && (target.hitBreakpoint || breakpoints.has(target.line));
    return {
      nextStepIndex: nextIdx,
      outputLines: target
        ? [
            hitBp
              ? `Breakpoint hit at <user_code>(${target.line})${target.functionName}()`
              : `Stopped at step #${nextIdx + 1}: <user_code>(${target.line})${target.functionName}()`,
            `-> ${(sourceLines[target.line - 1] ?? '').trim()}`,
          ]
        : ['Program finished.'],
    };
  }

  if (cmd === 'w' || cmd === 'where' || cmd === 'bt') {
    if (!currentStep) return { outputLines: ['No active frame.'] };
    const lines = currentStep.stackFrames.map((f, idx) => {
      const marker = idx === currentStep.stackFrames.length - 1 ? '> ' : '  ';
      return `${marker}${f.fileName}(${f.line})${f.functionName}(${f.argsSummary})`;
    });
    return { outputLines: lines.length > 0 ? lines : ['(empty call stack)'] };
  }

  if (cmd === 'a' || cmd === 'args') {
    if (!currentStep || currentStep.locals.length === 0) {
      return { outputLines: ['(no local variables bound in this frame)'] };
    }
    return {
      outputLines: currentStep.locals.map(
        (v) => `${v.name}: ${v.typeName} = ${v.repr}`
      ),
    };
  }

  if (cmd === 'l' || cmd === 'list' || cmd === 'll') {
    const curLine = currentStep?.line ?? 1;
    const start = Math.max(1, curLine - 3);
    const end = Math.min(sourceLines.length, curLine + 3);
    const out: string[] = [];
    for (let ln = start; ln <= end; ln++) {
      const bpMark = breakpoints.has(ln) ? 'B' : ' ';
      const curMark = ln === curLine ? '->' : '  ';
      out.push(`${String(ln).padStart(3, ' ')} ${bpMark}${curMark} ${sourceLines[ln - 1] ?? ''}`);
    }
    return { outputLines: out };
  }

  if (cmd === 'b' || cmd === 'break') {
    const lineNum = Number(argStr);
    if (!Number.isInteger(lineNum) || lineNum < 1 || lineNum > sourceLines.length) {
      return {
        outputLines: [
          breakpoints.size > 0
            ? `Active breakpoints: lines ${Array.from(breakpoints).sort((a, b) => a - b).join(', ')}`
            : 'No breakpoints set. Usage: b <line_number>',
        ],
      };
    }
    return {
      toggleBreakpointLine: { line: lineNum, action: 'add' },
      outputLines: [`Breakpoint set at <user_code>:${lineNum}`],
    };
  }

  if (cmd === 'cl' || cmd === 'clear') {
    const lineNum = Number(argStr);
    if (!Number.isInteger(lineNum)) {
      return { outputLines: ['Usage: cl <line_number>'] };
    }
    return {
      toggleBreakpointLine: { line: lineNum, action: 'remove' },
      outputLines: [`Cleared breakpoint at <user_code>:${lineNum}`],
    };
  }

  if (cmd === 'p' || cmd === 'pp') {
    if (!argStr) return { outputLines: ['Usage: p <python_expression>'] };
    const localMatch = currentStep?.locals.find((v) => v.name === argStr);
    if (localMatch) {
      return { outputLines: [localMatch.repr] };
    }
    return { outputLines: [], needsRemoteEvalExpression: argStr };
  }

  if (cmd === 'whatis') {
    if (!argStr) return { outputLines: ['Usage: whatis <expression>'] };
    const localMatch = currentStep?.locals.find((v) => v.name === argStr);
    if (localMatch) {
      return { outputLines: [`<class '${localMatch.typeName}'>`] };
    }
    return { outputLines: [], needsRemoteEvalExpression: `type(${argStr})` };
  }

  // Fallback: evaluate arbitrary Python expression directly in the paused frame
  return { outputLines: [], needsRemoteEvalExpression: trimmed };
}

/**
 * Deterministic zero-backend Python trace & static introspection engine for static SPA / Tauri mode.
 * Parses def statements, executable lines, inline breakpoint()/pdb.set_trace() calls, and
 * emits a navigable trace with inspect.signature() + dis.Bytecode approximations.
 */
export function simulateLocalPythonTrace(params: {
  code: string;
  driverCode?: string;
  breakpoints?: number[];
  maxSteps?: number;
}): PythonDebugTraceResponse {
  const lines = params.code.split(/\r?\n/);
  const bpSet = new Set(params.breakpoints ?? []);
  const inlineBreakpointLines: number[] = [];
  const inspectFunctions: PythonInspectFunctionInfo[] = [];
  const steps: PythonDebugStep[] = [];

  interface FnSpan {
    name: string;
    startLine: number;
    endLine: number;
    params: string[];
  }
  const fnSpans: FnSpan[] = [];

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const trimmed = lines[i].trim();
    if (/\b(breakpoint|pdb\.set_trace)\s*\(/.test(trimmed)) {
      inlineBreakpointLines.push(lineNum);
      bpSet.add(lineNum);
    }
    const defMatch = /^def\s+([a-zA-Z_]\w*)\s*\(([^)]*)\)/.exec(trimmed);
    if (defMatch) {
      const fnName = defMatch[1];
      const rawParams = defMatch[2]
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const paramList = rawParams.map((p) => {
        const [lhs, defVal] = p.split('=').map((s) => s.trim());
        const nameOnly = lhs.split(':')[0].trim();
        return {
          name: nameOnly,
          kind: nameOnly.startsWith('**')
            ? 'VAR_KEYWORD'
            : nameOnly.startsWith('*')
            ? 'VAR_POSITIONAL'
            : 'POSITIONAL_OR_KEYWORD',
          defaultValue: defVal ?? null,
        };
      });

      let endLine = lineNum;
      const baseIndent = lines[i].search(/\S|$/);
      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j];
        if (!nextLine.trim()) continue;
        const indent = nextLine.search(/\S|$/);
        if (indent <= baseIndent) break;
        endLine = j + 1;
      }

      const bodySlice = lines.slice(i, endLine).join('\n');
      const bytecode: PythonBytecodeOp[] = [
        { line: lineNum, offset: 0, opname: 'RESUME', argrepr: '0' },
        ...lines.slice(i + 1, Math.min(endLine, i + 14)).map((ln, idx) => {
          const t = ln.trim();
          const opname = t.startsWith('return')
            ? 'RETURN_VALUE'
            : t.startsWith('for ')
            ? 'FOR_ITER'
            : t.startsWith('if ')
            ? 'POP_JUMP_IF_FALSE'
            : t.includes('=')
            ? 'STORE_FAST'
            : 'CALL';
          return {
            line: lineNum + idx + 1,
            offset: (idx + 1) * 2,
            opname,
            argrepr: t.slice(0, 40),
          };
        }),
      ];

      inspectFunctions.push({
        name: fnName,
        signature: `(${rawParams.join(', ')})`,
        startLine: lineNum,
        lineCount: Math.max(1, endLine - lineNum + 1),
        isGenerator: /\byield\b/.test(bodySlice),
        parameters: paramList,
        bytecode,
      });

      fnSpans.push({
        name: fnName,
        startLine: lineNum,
        endLine,
        params: paramList.map((p) => p.name),
      });
    }
  }

  let stepIdx = 0;
  let elapsedUs = 0;
  let currentKb = 18.4;
  let peakKb = 18.4;
  const maxSteps = params.maxSteps ?? 180;

  for (const span of fnSpans) {
    if (stepIdx >= maxSteps) break;
    const activeLocals: PythonLocalVar[] = span.params.map((p, idx) => ({
      name: p,
      typeName: idx === 0 ? 'list' : 'int',
      repr: idx === 0 ? `[sample_0, sample_1, ...]` : String((idx + 1) * 3),
      sizeBytes: idx === 0 ? 128 : 28,
    }));

    const callFrame: PythonStackFrame = {
      functionName: span.name,
      line: span.startLine,
      fileName: '<user_code>',
      argsSummary: span.params.join(', '),
    };

    steps.push({
      stepIndex: stepIdx++,
      event: 'call',
      functionName: span.name,
      line: span.startLine,
      depth: 1,
      elapsedUs,
      tracemallocCurrentKb: Number(currentKb.toFixed(1)),
      tracemallocPeakKb: Number(peakKb.toFixed(1)),
      hitBreakpoint: bpSet.has(span.startLine),
      locals: [...activeLocals],
      stackFrames: [
        { functionName: '<module>', line: 1, fileName: '<driver>', argsSummary: '' },
        callFrame,
      ],
    });

    for (let ln = span.startLine + 1; ln <= span.endLine && stepIdx < maxSteps; ln++) {
      const text = (lines[ln - 1] ?? '').trim();
      if (!text || text.startsWith('#')) continue;

      elapsedUs += 14;
      currentKb += text.includes('[') || text.includes('{') || text.includes('append') ? 2.4 : 0.4;
      peakKb = Math.max(peakKb, currentKb);

      const assignMatch = /^([a-zA-Z_]\w*)\s*=\s*(.+)$/.exec(text);
      if (assignMatch && !text.startsWith('for ') && !text.startsWith('if ')) {
        const varName = assignMatch[1];
        const rhs = assignMatch[2].trim();
        const existingIdx = activeLocals.findIndex((v) => v.name === varName);
        const varEntry: PythonLocalVar = {
          name: varName,
          typeName: rhs.startsWith('[') ? 'list' : rhs.startsWith('{') ? 'dict' : /^\d+$/.test(rhs) ? 'int' : 'object',
          repr: rhs.slice(0, 48),
          sizeBytes: 64,
        };
        if (existingIdx >= 0) activeLocals[existingIdx] = varEntry;
        else activeLocals.push(varEntry);
      }

      const isReturn = text.startsWith('return');
      const retRepr = isReturn ? text.replace(/^return\s*/, '') || 'None' : undefined;
      steps.push({
        stepIndex: stepIdx++,
        event: isReturn ? 'return' : 'line',
        functionName: span.name,
        line: ln,
        depth: 1,
        elapsedUs,
        tracemallocCurrentKb: Number(currentKb.toFixed(1)),
        tracemallocPeakKb: Number(peakKb.toFixed(1)),
        hitBreakpoint: bpSet.has(ln),
        locals: [...activeLocals],
        stackFrames: [
          { functionName: '<module>', line: 1, fileName: '<driver>', argsSummary: '' },
          { ...callFrame, line: ln },
        ],
        returnValue: retRepr,
        returnValueRepr: retRepr,
      });
    }
  }

  return {
    pythonVersion: '3.15 (offline local trace simulator)',
    totalElapsedMs: Number((elapsedUs / 1000).toFixed(2)),
    peakTracemallocKb: Number(peakKb.toFixed(1)),
    truncated: stepIdx >= maxSteps,
    steps,
    inspectFunctions,
    inlineBreakpointLines,
    stdout: 'Offline static trace ready. Use `chronotrace_cli.py` for live CPython execution.',
    returnValueRepr: steps[steps.length - 1]?.returnValueRepr ?? 'None',
    exceptionTraceback: null,
  };
}

/**
 * Deterministic offline expression evaluator for paused debugger frames.
 */
export function evaluateLocalPythonExpression(
  step: PythonDebugStep | undefined,
  expression: string,
  inspectFunctions: PythonInspectFunctionInfo[] = []
): PythonInteractResponse {
  const expr = expression.trim();
  if (!expr) {
    return { stdout: '', resultRepr: null, resultType: null, error: 'Empty expression.' };
  }

  const localVar = step?.locals.find((v) => v.name === expr);
  if (localVar) {
    return {
      stdout: '',
      resultRepr: localVar.repr,
      resultType: localVar.typeName,
      error: null,
    };
  }

  const typeMatch = /^type\(([^)]+)\)$/.exec(expr);
  if (typeMatch) {
    const target = step?.locals.find((v) => v.name === typeMatch[1].trim());
    if (target) {
      return {
        stdout: '',
        resultRepr: `<class '${target.typeName}'>`,
        resultType: 'type',
        error: null,
      };
    }
  }

  const sigMatch = /^str\(inspect\.signature\(([^)]+)\)\)$|^inspect\.signature\(([^)]+)\)$/.exec(expr);
  if (sigMatch) {
    const fnName = (sigMatch[1] ?? sigMatch[2]).trim();
    const fnInfo = inspectFunctions.find((f) => f.name === fnName);
    if (fnInfo) {
      return {
        stdout: '',
        resultRepr: `'${fnInfo.signature}'`,
        resultType: 'str',
        error: null,
      };
    }
  }

  if (expr === 'locals().keys()' || expr === 'list(locals().keys())') {
    const names = (step?.locals ?? []).map((v) => `'${v.name}'`).join(', ');
    return {
      stdout: '',
      resultRepr: `[${names}]`,
      resultType: 'list',
      error: null,
    };
  }

  return {
    stdout: '',
    resultRepr: `<offline-eval: ${expr}>`,
    resultType: 'str',
    error: null,
  };
}

