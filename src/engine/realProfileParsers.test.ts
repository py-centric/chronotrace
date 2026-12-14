import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectAndParseArtifact,
  parseChromeTraceEvents,
  parseSpeedscopeJson,
  parseV8CpuProfile,
} from './realProfileParsers';

test('parses V8 .cpuprofile from Node/Bun/Chrome into root->leaf stacks', () => {
  const cpuprofile = {
    nodes: [
      { id: 1, callFrame: { functionName: '(root)', url: '' }, children: [2] },
      { id: 2, callFrame: { functionName: 'serveRequest', url: 'file:///app/server.ts', lineNumber: 12 }, children: [3] },
      { id: 3, callFrame: { functionName: 'hashPayload', url: 'file:///app/crypto.ts', lineNumber: 44 }, children: [] },
    ],
    samples: [3, 3, 2],
    timeDeltas: [4000, 3000, 1000],
  };

  const parsed = detectAndParseArtifact(JSON.stringify(cpuprofile), 'bun.cpuprofile');
  assert.equal(parsed.kind, 'profile');
  if (parsed.kind === 'profile') {
    assert.equal(parsed.report.totalDurationUs, 8000);
    assert.equal(parsed.report.functions.some((f) => f.name === 'hashPayload'), true);
    assert.equal(parsed.report.functions.some((f) => f.name === 'serveRequest'), true);
  }

  const direct = parseV8CpuProfile(cpuprofile, 'direct');
  assert.equal(direct.functions[0].name, 'hashPayload');
});

test('parses Chrome Trace Event Format (X complete and B/E pairs)', () => {
  const chromeTrace = {
    traceEvents: [
      { name: 'parseConfig', cat: 'init', ph: 'X', ts: 1000, dur: 2500, pid: 1, tid: 1 },
      { name: 'compileQuery', cat: 'sql', ph: 'B', ts: 4000, pid: 1, tid: 2 },
      { name: 'compileQuery', cat: 'sql', ph: 'E', ts: 7500, pid: 1, tid: 2 },
    ],
  };

  const res = parseChromeTraceEvents(chromeTrace, 'viztracer');
  assert.equal(res.trace.spans.length, 2);
  assert.equal(res.trace.serviceCount, 2);
  assert.equal(res.report.totalDurationUs, 6000);

  const auto = detectAndParseArtifact(JSON.stringify(chromeTrace.traceEvents), 'raw_events.json');
  assert.equal(auto.kind, 'profile');
  if (auto.kind === 'profile') {
    assert.equal(auto.trace?.spans.length, 2);
  }
});

test('parses Speedscope sampled and evented JSON profiles', () => {
  const sampled = {
    $schema: 'https://www.speedscope.app/file-format-schema.json',
    shared: {
      frames: [
        { name: 'handle_request', file: 'api.py' },
        { name: 'query_db', file: 'db.py' },
      ],
    },
    profiles: [
      { type: 'sampled', name: 'py-spy', samples: [[0, 1], [0, 1]], weights: [150, 250] },
    ],
  };
  const r1 = parseSpeedscopeJson(sampled, 'py-spy');
  assert.equal(r1.totalDurationUs, 400);
  assert.equal(r1.functions.some((f) => f.name === 'query_db'), true);

  const evented = {
    shared: {
      frames: [
        { name: 'main', file: 'app.py' },
        { name: 'encode', file: 'codec.py' },
      ],
    },
    profiles: [
      {
        type: 'evented',
        name: 'rbspy',
        events: [
          { type: 'O', at: 10, frame: 0 },
          { type: 'O', at: 20, frame: 1 },
          { type: 'C', at: 90, frame: 1 },
          { type: 'C', at: 120, frame: 0 },
        ],
      },
    ],
  };
  const r2 = detectAndParseArtifact(JSON.stringify(evented), 'speedscope.json');
  assert.equal(r2.kind, 'profile');
  if (r2.kind === 'profile') {
    assert.equal(r2.report.totalDurationUs, 180);
  }
});

test('auto-detects .folded, CLI chronotrace-profile/v1, OTel JSON, and fails closed on garbage', () => {
  const folded = detectAndParseArtifact('[rust] main;[rust] solve 1200\n', 'bench.folded');
  assert.equal(folded.kind, 'profile');

  const cliJson = detectAndParseArtifact(
    JSON.stringify({
      schema: 'chronotrace-profile/v1',
      title: 'my-py-app',
      mode: 'python',
      collapsed_stacks: '[py] app:main;[py] app:work 450\n',
    }),
    'cli.json'
  );
  assert.equal(cliJson.kind, 'profile');
  if (cliJson.kind === 'profile') {
    assert.equal(cliJson.report.totalDurationUs, 450);
  }

  const otel = detectAndParseArtifact(
    JSON.stringify({
      name: 'API Trace',
      spans: [{ spanId: '1', serviceName: 'gw', operationName: 'GET /', startTimeMs: 0, durationMs: 12, status: 'OK' }],
    }),
    'otel.json'
  );
  assert.equal(otel.kind, 'trace');

  assert.throws(() => detectAndParseArtifact('{"unrelated": true}', 'bad.json'));
});
