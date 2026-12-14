// @ts-ignore Bun provides this module at test runtime.
import { describe, expect, test } from 'bun:test';
import {
  SAMPLE_ENTERPRISE_TRACES,
  compareEnterpriseTraces,
  computeCriticalPath,
  computeLatencyHistogram,
  diagnoseTraceDeterministically,
  parseOtelJson,
  serializeTraceToCsv,
  serializeTraceToMarkdown,
} from './otelTraceEngine';

describe('SAMPLE_ENTERPRISE_TRACES', () => {
  test('provides three realistic traces with 8 to 12 hierarchical spans each', () => {
    expect(SAMPLE_ENTERPRISE_TRACES).toHaveLength(3);
    expect(SAMPLE_ENTERPRISE_TRACES.map((trace) => trace.id)).toEqual([
      'checkout-payment-pipeline',
      'checkout-payment-optimized',
      'rag-vector-inference',
    ]);

    for (const trace of SAMPLE_ENTERPRISE_TRACES) {
      expect(trace.spans.length).toBeGreaterThanOrEqual(8);
      expect(trace.spans.length).toBeLessThanOrEqual(12);
      expect(trace.spans.some((span) => span.parentSpanId)).toBe(true);
      expect(trace.serviceCount).toBe(new Set(trace.spans.map((span) => span.serviceName)).size);
      expect(trace.source).toBe('sample');
    }
  });

  test('matches the requested checkout durations, errors, and comparable operations', () => {
    const [baseline, optimized] = SAMPLE_ENTERPRISE_TRACES;
    expect(baseline.totalDurationMs).toBe(482);
    expect(baseline.errorCount).toBe(1);
    expect(baseline.spans.filter((span) => span.status === 'ERROR')).toHaveLength(1);
    expect(baseline.spans.find((span) => span.status === 'ERROR')?.serviceName).toBe(
      'ledger-db-writer'
    );

    expect(optimized.totalDurationMs).toBe(148);
    expect(optimized.errorCount).toBe(0);
    expect(
      optimized.spans.map((span) => `${span.serviceName}:${span.operationName}`).sort()
    ).toEqual(
      baseline.spans.map((span) => `${span.serviceName}:${span.operationName}`).sort()
    );
  });

  test('keeps the RAG warning isolated to embedding-queue', () => {
    const rag = SAMPLE_ENTERPRISE_TRACES[2];
    expect(rag.totalDurationMs).toBe(615);
    expect(rag.errorCount).toBe(0);
    const warnings = rag.spans.filter((span) => span.status === 'WARN');
    expect(warnings).toHaveLength(1);
    expect(warnings[0].serviceName).toBe('embedding-queue');
  });
});

describe('parseOtelJson', () => {
  test('parses OTLP resourceSpans, attributes, hierarchy, timing, and events', () => {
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
    expect(trace.spans[0]).toMatchObject({
      spanId: 'root-1',
      serviceName: 'orders-api',
      kind: 'SERVER',
      startTimeMs: 0,
      durationMs: 120,
      attributes: { 'http.status_code': 201 },
    });
    expect(trace.spans[1]).toMatchObject({
      parentSpanId: 'root-1',
      kind: 'CLIENT',
      startTimeMs: 10,
      durationMs: 100,
      status: 'ERROR',
    });
    expect(trace.spans[1].events?.[0]).toEqual({
      timestampMs: 50,
      name: 'db.query.complete',
      detail: 'Inserted one order',
    });
  });

  test('parses flat spans objects and direct OtelSpan arrays', () => {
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
    expect(objectTrace.spans).toHaveLength(1);
    expect(objectTrace.totalDurationMs).toBe(42);
    expect(objectTrace.spans[0].events).toHaveLength(1);

    const arrayTrace = parseOtelJson(JSON.stringify([flatSpan]), 'Array Trace');
    expect(arrayTrace.name).toBe('Array Trace');
    expect(arrayTrace.spans[0].traceId).toBe('flat-trace');
  });

  test('throws descriptive errors for invalid JSON, empty spans, and invalid shapes', () => {
    expect(() => parseOtelJson('{invalid-json')).toThrow(/Invalid JSON payload/);
    expect(() => parseOtelJson(JSON.stringify({ spans: [] }))).toThrow(/No spans found/);
    expect(() => parseOtelJson(JSON.stringify({ resourceSpans: [] }))).toThrow(/No spans found/);
    expect(() => parseOtelJson(JSON.stringify({ hello: 'world' }))).toThrow(/Expected OTLP JSON/);
  });
});

describe('trace analytics', () => {
  test('computes the critical path through the payment and ledger spans', () => {
    const critical = computeCriticalPath(SAMPLE_ENTERPRISE_TRACES[0]);
    expect([...critical]).toEqual(['sp-01', 'sp-04', 'sp-06']);
    expect(computeCriticalPath({ ...SAMPLE_ENTERPRISE_TRACES[0], spans: [] }).size).toBe(0);
  });

  test('computes ordered percentiles and lossless latency buckets', () => {
    const trace = SAMPLE_ENTERPRISE_TRACES[0];
    const histogram = computeLatencyHistogram(trace);
    expect(histogram.maxMs).toBe(482);
    expect(histogram.p50Ms).toBeLessThanOrEqual(histogram.p95Ms);
    expect(histogram.p95Ms).toBeLessThanOrEqual(histogram.p99Ms);
    expect(histogram.p99Ms).toBeLessThanOrEqual(histogram.maxMs);
    expect(histogram.buckets).toHaveLength(5);
    expect(histogram.buckets.reduce((sum, bucket) => sum + bucket.count, 0)).toBe(
      trace.spans.length
    );
  });

  test('compares matching operations and reports only positive regressions', () => {
    const [baseline, optimized] = SAMPLE_ENTERPRISE_TRACES;
    const improvement = compareEnterpriseTraces(baseline, optimized);
    expect(improvement.baselineId).toBe(baseline.id);
    expect(improvement.candidateId).toBe(optimized.id);
    expect(improvement.totalDeltaMs).toBe(-334);
    expect(improvement.totalDeltaPct).toBeLessThan(0);
    expect(improvement.regressions).toHaveLength(0);

    const regression = compareEnterpriseTraces(optimized, baseline);
    expect(regression.totalDeltaMs).toBe(334);
    expect(regression.regressions.length).toBeGreaterThan(0);
    expect(regression.regressions.every((item) => item.deltaMs > 0)).toBe(true);
    expect(
      regression.regressions.find((item) => item.serviceName === 'ledger-db-writer')?.deltaMs
    ).toBe(288.2);
    expect(regression.anomalies.some((item) => item.severity === 'critical')).toBe(true);
  });

  test('always produces a deterministic offline diagnosis', () => {
    const diagnosis = diagnoseTraceDeterministically(SAMPLE_ENTERPRISE_TRACES[0]);
    expect(diagnosis.severity).toBe('critical');
    expect(diagnosis.rootCauseSpan?.serviceName).toBe('ledger-db-writer');
    expect(diagnosis.findings.length).toBeGreaterThan(0);
    expect(diagnosis.recommendations.length).toBeGreaterThan(0);
  });
});

describe('trace serializers', () => {
  test('serializes a Markdown report with summary metrics and every span', () => {
    const trace = SAMPLE_ENTERPRISE_TRACES[0];
    const markdown = serializeTraceToMarkdown(trace);
    expect(markdown).toContain('# ChronoTrace Distributed Trace Report');
    expect(markdown).toContain('482.00 ms');
    expect(markdown).toContain('| Span ID | Service | Operation |');
    expect(markdown).toContain('ledger-db-writer');
    expect(markdown.split('\n').filter((line) => line.startsWith('| sp-'))).toHaveLength(
      trace.spans.length
    );
  });

  test('serializes spreadsheet-safe CSV with headers and escaped operation names', () => {
    const trace = SAMPLE_ENTERPRISE_TRACES[0];
    const csv = serializeTraceToCsv(trace);
    const lines = csv.split('\n');
    expect(lines[0]).toBe(
      'spanId,parentSpanId,serviceName,operationName,kind,startTimeMs,durationMs,status'
    );
    expect(lines).toHaveLength(trace.spans.length + 1);
    expect(csv).toContain('"SELECT FOR UPDATE ledger_balances"');

    const quoted = serializeTraceToCsv({
      ...trace,
      spans: [{ ...trace.spans[0], operationName: 'charge "priority", now' }],
    });
    expect(quoted).toContain('"charge ""priority"", now"');
  });
});
