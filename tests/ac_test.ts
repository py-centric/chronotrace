/**
 * ChronoTrace Enterprise - AC1 through AC5 Test Scenarios
 * 
 * AC1: trace timeline parsing - verifies OTel JSON trace parsing works correctly
 * AC2: diff/comparison accuracy - verifies trace comparison accuracy
 * AC3: deterministic export - verifies deterministic export behavior
 * AC4: zero CDN refs - verifies no CDN references in output headers/HTML
 * AC5: invalid trace fail-closed handling - verifies invalid traces are rejected
 */

import { describe, expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import {
  parseOtelJson,
  SAMPLE_ENTERPRISE_TRACES,
} from '../src/engine/otelTraceEngine';
import {
  compareEnterpriseTraces,
  computeCriticalPath,
  computeLatencyHistogram,
  diagnoseTraceDeterministically,
} from '../src/engine/otelTraceEngine';
import {
  serializeTraceToMarkdown,
  serializeTraceToCsv,
} from '../src/engine/otelTraceEngine';
import { readFile } from 'node:fs/promises';

// ─── AC1: trace timeline parsing ─────────────────────────────────────────────────

describe('AC1 trace timeline parsing', () => {
  test('parses OTLP resourceSpans, attributes, hierarchy, timing, and events', async () => {
    const payload = JSON.stringify({
      resourceSpans: [
        {
          resource: {
            attributes: [{ key: 'service.name', value: { stringValue: 'orders-api' } }],
          },
          scopeSpans: [
            {
              spans: [
                {
                  traceId: 'abc123',
                  spanId: 'root-1',
                  name: 'POST /orders',
                  kind: 2,
                  startTimeUnixNano: '1000000000',
                  endTimeUnixNano: '1120000000',
                  status: { code: 1 },
                  attributes: [{ key: 'http.status_code', value: { intValue: '201' } }],
                },
                {
                  traceId: 'abc123',
                  spanId: 'child-1',
                  parentSpanId: 'root-1',
                  name: 'INSERT orders',
                  kind: 3,
                  startTimeUnixNano: '1010000000',
                  endTimeUnixNano: '1110000000',
                  status: { code: 2 },
                  attributes: [{ key: 'db.system', value: { stringValue: 'postgresql' } }],
                  events: [
                    {
                      name: 'db.query.complete',
                      timeUnixNano: '1050000000',
                      attributes: [
                        { key: 'event.detail', value: { stringValue: 'Inserted one order' } },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    const trace = parseOtelJson(payload, 'Orders OTLP');
    expect(trace.name).toBe('Orders OTLP');
    expect(trace.source).toBe('imported');
    expect(trace.spans).toHaveLength(2);
    expect(trace.errorCount).toBe(1);
    expect(trace.totalDurationMs).toBe(120);
    expect(trace.spans[0].spanId).toBe('root-1');
    expect(trace.spans[0].serviceName).toBe('orders-api');
    expect(trace.spans[0].kind).toBe('SERVER');
    expect(trace.spans[0].startTimeMs).toBe(0);
    expect(trace.spans[0].durationMs).toBe(120);
    expect(trace.spans[0].attributes['http.status_code']).toBe(201);
    expect(trace.spans[1].parentSpanId).toBe('root-1');
    expect(trace.spans[1].kind).toBe('CLIENT');
    expect(trace.spans[1].status).toBe('ERROR');
    expect(trace.spans[1].events?.[0]).toEqual({
      timestampMs: 50,
      name: 'db.query.complete',
      detail: 'Inserted one order',
    });
  });

  test('parses flat span objects and direct OtelSpan arrays', async () => {
    const flatSpan = {
      spanId: 'a',
      traceId: 'flat-trace',
      serviceName: 'gateway',
      operationName: 'GET /health',
      kind: 'SERVER',
      startTimeMs: 25,
      durationMs: 42,
      status: 'OK',
      attributes: { 'http.status_code': 200 },
      events: [{ timestampMs: 30, name: 'request.complete', detail: 'Health check passed' }],
    };

    const objectTrace = parseOtelJson(
      JSON.stringify({ name: 'Flat Payment Trace', spans: [flatSpan] })
    );
    expect(objectTrace.name).toBe('Flat Payment Trace');
    expect(objectTrace.source).toBe('imported');
    expect(objectTrace.spans).toHaveLength(1);
    expect(objectTrace.totalDurationMs).toBe(42);
    expect(objectTrace.spans[0].events).toHaveLength(1);

    const arrayTrace = parseOtelJson(JSON.stringify([flatSpan]), 'Array Trace');
    expect(arrayTrace.name).toBe('Array Trace');
    expect(arrayTrace.spans[0].traceId).toBe('flat-trace');
  });
});

// ─── AC2: diff/comparison accuracy ───────────────────────────────────────────────

describe('AC2 diff/comparison accuracy', () => {
  test('reports improvement for optimized trace', async () => {
    const [baseline, optimized] = SAMPLE_ENTERPRISE_TRACES;
    const improvement = compareEnterpriseTraces(baseline, optimized);
    expect(improvement.baselineId).toBe(baseline.id);
    expect(improvement.candidateId).toBe(optimized.id);
    expect(improvement.totalDeltaMs).toBeLessThan(0);
    expect(improvement.totalDeltaPct).toBeLessThan(0);
    expect(improvement.regressions).toHaveLength(0);

    const regression = compareEnterpriseTraces(optimized, baseline);
    expect(regression.totalDeltaMs).toBeGreaterThan(0);
    expect(regression.regressions.length).toBeGreaterThan(0);
    expect(
      regression.regressions.find((item) => item.serviceName === 'ledger-db-writer')?.deltaMs
    ).toBe(288.2);
    expect(regression.anomalies.some((item) => item.severity === 'critical')).toBe(true);
  });

  test('identifies regressions correctly', async () => {
    const [baseline, optimized] = SAMPLE_ENTERPRISE_TRACES;
    const regression = compareEnterpriseTraces(optimized, baseline);
    const ledgerReg = regression.regressions.find((item) => item.serviceName === 'ledger-db-writer');
    expect(ledgerReg).toBeDefined();
    expect(ledgerReg?.deltaMs).toBeGreaterThan(0);
  });
});

// ─── AC3: deterministic export ───────────────────────────────────────────────────

describe('AC3 deterministic export', () => {
  test('produces deterministic diagnosis', async () => {
    const trace = SAMPLE_ENTERPRISE_TRACES[0];
    const diagnosis = diagnoseTraceDeterministically(trace);
    expect(diagnosis.severity).toBe('critical');
    expect(diagnosis.rootCauseSpan?.serviceName).toBe('ledger-db-writer');
    expect(diagnosis.findings.length).toBeGreaterThan(0);
    expect(diagnosis.recommendations.length).toBeGreaterThan(0);
  });

  test('serializeTraceToMarkdown is deterministic for same input', async () => {
    const trace = SAMPLE_ENTERPRISE_TRACES[0];
    const markdown1 = serializeTraceToMarkdown(trace);
    const markdown2 = serializeTraceToMarkdown(trace);
    expect(markdown1).toBe(markdown2);
    expect(markdown1).toContain('# ChronoTrace Distributed Trace Report:');
    expect(markdown1).toContain('482.00 ms');
    expect(markdown1).toContain('ledger-db-writer');
  });

  test('serializeTraceToCsv is deterministic for same input', async () => {
    const trace = SAMPLE_ENTERPRISE_TRACES[0];
    const csv1 = serializeTraceToCsv(trace);
    const csv2 = serializeTraceToCsv(trace);
    expect(csv1).toBe(csv2);
    expect(csv1).toStartWith('spanId,parentSpanId,serviceName,operationName,kind,startTimeMs,durationMs,status');
    expect(csv1).toContain('"SELECT FOR UPDATE ledger_balances"');
  });
});

// ─── AC4: zero CDN refs ──────────────────────────────────────────────────────────

describe('AC4 zero CDN references', () => {
  test('dist-afrihost/_headers contains zero-CDN CSP references', async () => {
    const content = await readFile('/home/v/Projects/foss/L0_foundations/chronotrace/dist-afrihost/_headers', {
      encoding: 'utf-8',
    });
    expect(content).toContain('Content-Security-Policy');
    expect(content).not.toContain('https://cdn');
    expect(content).not.toContain('http://cdn');
  });

  test('public/_headers contains zero-CDN CSP references', async () => {
    const content = await readFile('/home/v/Projects/foss/L0_foundations/chronotrace/public/_headers', {
      encoding: 'utf-8',
    });
    expect(content).toContain('Content-Security-Policy');
    expect(content).not.toContain('https://cdn');
    expect(content).not.toContain('http://cdn');
  });

  test('index.html in dist-afrihost has no CDN script/src references', async () => {
    const content = await readFile('/home/v/Projects/foss/L0_foundations/chronotrace/dist-afrihost/index.html', {
      encoding: 'utf-8',
    });
    const scriptMatch = content.match(/src="([^"]*)"/);
    const linkMatch = content.match(/href="([^"]*)"/);
    if (scriptMatch) {
      expect(scriptMatch[1]).toStartWith('./');
    }
    if (linkMatch) {
      expect(linkMatch[1]).toStartWith('./');
    }
  });
});

// ─── AC5: invalid trace fail-closed handling ──────────────────────────────────────

describe('AC5 invalid trace fail-closed handling', () => {
  test('parseOtelJson throws on invalid JSON', () => {
    expect(() => parseOtelJson('{invalid-json}')).toThrow(/Invalid JSON payload/);
  });

  test('parseOtelJson throws on empty spans', () => {
    expect(() => parseOtelJson(JSON.stringify({ spans: [] }))).toThrow(/No spans found/);
  });

  test('parseOtelJson throws on wrong shape', () => {
    expect(() => parseOtelJson(JSON.stringify({ hello: 'world' }))).toThrow(/Expected OTLP JSON/);
  });

  test('parseOtelJson throws when no resourceSpans or spans found', () => {
    expect(() => parseOtelJson(JSON.stringify({ resourceSpans: [] }))).toThrow(/No spans found/);
  });

  test('parseOtelJson with missing resourceSpans field throws appropriate error', () => {
    expect(() => parseOtelJson(JSON.stringify({}))).toThrow(/Expected OTLP JSON/);
  });

  test('parseOtelJson with null input throws appropriate error', () => {
    // null passed to JSON.parse returns null (not error), then function throws
    // for missing resourceSpans/spans
    expect(() => parseOtelJson(null as any)).toThrow(/Expected OTLP JSON/);
  });

  test('parseOtelJson with undefined input throws appropriate error', () => {
    // undefined passed to JSON.parse gives "Unexpected identifier undefined"
    // but the function should still throw a descriptive error
    expect(() => parseOtelJson(undefined as any)).toThrow();
  });
});

console.log('All AC1-AC5 test scenarios defined successfully (via bun:test)');