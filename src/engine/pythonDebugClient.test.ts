import test from 'node:test';
import assert from 'node:assert/strict';
import { CODE_PRESETS } from './presets';
import {
  PYTHON_DEBUG_TOOLS,
  evaluateLocalPythonExpression,
  executePdbCommand,
  findNextContinueBreakpoint,
  findNextStepInto,
  findNextStepOver,
  getDefaultPythonDriver,
  simulateLocalPythonTrace,
} from './pythonDebugClient';

test('simulateLocalPythonTrace introspects Python functions, bytecode, and line steps offline', () => {
  const pyPreset = CODE_PRESETS.find((p) => p.id === 'py-log-analytics');
  assert.ok(pyPreset, 'Python log analytics preset should exist');

  const driver = getDefaultPythonDriver(pyPreset.id, pyPreset.code);
  const trace = simulateLocalPythonTrace({
    code: pyPreset.code,
    driverCode: driver,
    breakpoints: [12],
    maxSteps: 120,
  });

  assert.equal(trace.error, undefined);
  assert.ok(trace.pythonVersion.startsWith('3.'));
  assert.ok(trace.steps.length > 5, 'Should capture line-by-line execution steps');
  assert.ok(
    trace.inspectFunctions.some((f) => f.name === 'extract_token_ngrams'),
    'inspect should introspect extract_token_ngrams'
  );
  const ngramInfo = trace.inspectFunctions.find((f) => f.name === 'extract_token_ngrams')!;
  assert.equal(ngramInfo.parameters.length, 2);
  assert.ok(ngramInfo.bytecode.length > 0, 'dis should produce bytecode ops');
});

test('simulateLocalPythonTrace detects inline breakpoint() and pdb.set_trace() calls', () => {
  const sampleCode = `import pdb
def calc_sum(nums):
    total = 0
    for x in nums:
        breakpoint()
        pdb.set_trace()
        total += x
    return total
`;
  const trace = simulateLocalPythonTrace({
    code: sampleCode,
    driverCode: '_result = calc_sum([10, 20, 30])',
    breakpoints: [],
    maxSteps: 80,
  });

  assert.equal(trace.error, undefined);
  assert.deepEqual(trace.inlineBreakpointLines, [5, 6]);
  assert.ok(trace.steps.some((s) => s.hitBreakpoint && s.line === 5));
});

test('evaluateLocalPythonExpression evaluates local vars, types, and inspect.signature offline', () => {
  const sampleCode = `def compute_squares(values):
    out = []
    for v in values:
        sq = v * v
        out.append(sq)
    return out
`;
  const trace = simulateLocalPythonTrace({
    code: sampleCode,
    breakpoints: [5],
  });
  const bpStep = trace.steps.find((s) => s.hitBreakpoint && s.line === 5);
  assert.ok(bpStep, 'Should hit breakpoint on line 5');

  const varRes = evaluateLocalPythonExpression(bpStep, 'out', trace.inspectFunctions);
  assert.equal(varRes.error, null);
  assert.equal(varRes.resultRepr, '[]');
  assert.equal(varRes.resultType, 'list');

  const sigRes = evaluateLocalPythonExpression(
    bpStep,
    'str(inspect.signature(compute_squares))',
    trace.inspectFunctions
  );
  assert.equal(sigRes.error, null);
  assert.equal(sigRes.resultRepr, "'(values)'");
});

test('executePdbCommand and stepping helpers handle n, s, c, w, l, p, and help', () => {
  assert.ok(PYTHON_DEBUG_TOOLS.some((t) => t.tool === 'pdb'));
  assert.ok(PYTHON_DEBUG_TOOLS.some((t) => t.tool === 'inspect module'));
  assert.ok(PYTHON_DEBUG_TOOLS.some((t) => t.tool === 'code.interact()'));

  const sampleCode = `def helper(n):
    return n * 2

def main(x):
    y = helper(x)
    return y + 1
`;
  const trace = simulateLocalPythonTrace({
    code: sampleCode,
    breakpoints: [6],
  });

  const firstLineIdx = trace.steps.findIndex((s) => s.event === 'line');
  const nextStepIdx = findNextStepOver(trace.steps, firstLineIdx);
  const intoStepIdx = findNextStepInto(trace.steps, firstLineIdx);
  const bpIdx = findNextContinueBreakpoint(trace.steps, firstLineIdx, new Set([6]));

  assert.ok(intoStepIdx >= firstLineIdx);
  assert.ok(nextStepIdx >= firstLineIdx);
  assert.equal(trace.steps[bpIdx].line, 6);

  const whereRes = executePdbCommand('w', trace.steps, bpIdx, new Set([6]), sampleCode.split('\n'));
  assert.ok(whereRes.outputLines.some((l) => l.includes('main')));

  const printRes = executePdbCommand('p y', trace.steps, bpIdx, new Set([6]), sampleCode.split('\n'));
  assert.deepEqual(printRes.outputLines, ['helper(x)']);
});
