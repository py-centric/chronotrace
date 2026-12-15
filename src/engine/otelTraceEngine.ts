export type SpanKind = 'SERVER' | 'CLIENT' | 'INTERNAL' | 'PRODUCER' | 'CONSUMER';
export type SpanStatus = 'OK' | 'ERROR' | 'WARN';

export interface SpanEvent {
  timestampMs: number;
  name: string;
  detail: string;
}

export interface OtelSpan {
  spanId: string;
  parentSpanId?: string;
  traceId: string;
  serviceName: string;
  operationName: string;
  kind: SpanKind;
  startTimeMs: number;
  durationMs: number;
  status: SpanStatus;
  attributes: Record<string, string | number | boolean>;
  events?: SpanEvent[];
}

export interface EnterpriseTrace {
  id: string;
  name: string;
  environment: 'production' | 'staging' | 'canary';
  serviceCount: number;
  totalDurationMs: number;
  errorCount: number;
  spans: OtelSpan[];
  createdAt: string;
  source: 'sample' | 'imported';
}

export interface LatencyBucket {
  label: string;
  count: number;
  minMs: number;
  maxMs: number;
}

export interface TraceLatencyHistogram {
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  buckets: LatencyBucket[];
}

export interface SpanRegression {
  serviceName: string;
  operationName: string;
  baselineMs: number;
  candidateMs: number;
  deltaMs: number;
  deltaPct: number;
}

export interface TraceAnomaly {
  spanId: string;
  serviceName: string;
  operationName: string;
  reason: string;
  severity: 'critical' | 'warning';
}

export interface TraceDiffSummary {
  baselineId: string;
  candidateId: string;
  totalDeltaMs: number;
  totalDeltaPct: number;
  regressions: SpanRegression[];
  anomalies: TraceAnomaly[];
}

export interface DeterministicTraceDiagnosis {
  headline: string;
  severity: 'critical' | 'warning' | 'nominal';
  criticalPathMs: number;
  criticalPathPct: number;
  rootCauseSpan: OtelSpan | null;
  findings: string[];
  recommendations: string[];
}

function finalizeTrace(
  id: string,
  name: string,
  environment: 'production' | 'staging' | 'canary',
  spans: OtelSpan[],
  source: 'sample' | 'imported',
  createdAt?: string
): EnterpriseTrace {
  const services = new Set(spans.map((s) => s.serviceName));
  const minStartMs = Math.min(...spans.map((s) => s.startTimeMs));
  const maxEndMs = Math.max(...spans.map((s) => s.startTimeMs + s.durationMs));
  const totalDurationMs = Math.max(0, maxEndMs - minStartMs);
  const errorCount = spans.filter((s) => s.status === 'ERROR').length;
  return {
    id,
    name,
    environment,
    serviceCount: services.size,
    totalDurationMs: Number(totalDurationMs.toFixed(2)),
    errorCount,
    spans,
    createdAt: createdAt ?? '2026-12-10T14:22:08Z',
    source,
  };
}

export const SAMPLE_ENTERPRISE_TRACES: EnterpriseTrace[] = [
  finalizeTrace(
    'checkout-payment-pipeline',
    'Checkout Payment Pipeline - DB Lock Spike',
    'production',
    [
      {
        spanId: 'sp-01',
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        serviceName: 'edge-gateway',
        operationName: 'POST /v2/checkout/authorize',
        kind: 'SERVER',
        startTimeMs: 0,
        durationMs: 482,
        status: 'WARN',
        attributes: {
          'http.method': 'POST',
          'http.status_code': 504,
          'net.peer.ip': '10.42.8.14',
          'region': 'af-south-1',
          'deployment.version': 'v4.18.2',
        },
        events: [
          { timestampMs: 1.2, name: 'tls.handshake.complete', detail: 'TLS 1.3 resumed in 1.2 ms' },
          { timestampMs: 481.9, name: 'upstream.timeout', detail: 'Downstream ledger-db-writer exceeded 350 ms SLA' },
        ],
      },
      {
        spanId: 'sp-02',
        parentSpanId: 'sp-01',
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        serviceName: 'auth-session-svc',
        operationName: 'VerifyJwtAndScope',
        kind: 'CLIENT',
        startTimeMs: 4.5,
        durationMs: 14.2,
        status: 'OK',
        attributes: {
          'auth.alg': 'ES256',
          'jwks.cache_hit': true,
          'tenant.tier': 'enterprise',
        },
      },
      {
        spanId: 'sp-03',
        parentSpanId: 'sp-01',
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        serviceName: 'fraud-scoring-engine',
        operationName: 'EvaluateRiskVector',
        kind: 'CLIENT',
        startTimeMs: 19.0,
        durationMs: 38.6,
        status: 'OK',
        attributes: {
          'ml.model': 'xgb-risk-v9',
          'risk.score': 0.12,
          'feature_store.hit': true,
        },
      },
      {
        spanId: 'sp-04',
        parentSpanId: 'sp-01',
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        serviceName: 'payment-orchestrator',
        operationName: 'CommitSettlementTransaction',
        kind: 'SERVER',
        startTimeMs: 58.2,
        durationMs: 416.8,
        status: 'WARN',
        attributes: {
          'currency': 'ZAR',
          'amount.minor_units': 149900,
          'idempotency.key': 'idem_9f20a81c',
        },
      },
      {
        spanId: 'sp-05',
        parentSpanId: 'sp-04',
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        serviceName: 'redis-lock-cluster',
        operationName: 'SETNX account:lock:88412',
        kind: 'CLIENT',
        startTimeMs: 62.0,
        durationMs: 11.4,
        status: 'OK',
        attributes: {
          'db.system': 'redis',
          'db.redis.database_index': 2,
          'lock.ttl_ms': 5000,
        },
      },
      {
        spanId: 'sp-06',
        parentSpanId: 'sp-04',
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        serviceName: 'ledger-db-writer',
        operationName: 'SELECT FOR UPDATE ledger_balances',
        kind: 'CLIENT',
        startTimeMs: 74.5,
        durationMs: 312.6,
        status: 'ERROR',
        attributes: {
          'db.system': 'postgresql',
          'db.name': 'ledger_prod',
          'db.rows_scanned': 184200,
          'db.lock_wait_ms': 289.4,
          'db.index_used': false,
        },
        events: [
          { timestampMs: 112.0, name: 'pg.lock_wait.detected', detail: 'Blocked on ShareLock txn_id=9018472' },
          { timestampMs: 386.8, name: 'pg.statement_timeout', detail: 'Sequential scan lock wait breached 300 ms budget' },
        ],
      },
      {
        spanId: 'sp-07',
        parentSpanId: 'sp-04',
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        serviceName: 'settlement-gateway',
        operationName: 'POST /acquirer/capture',
        kind: 'CLIENT',
        startTimeMs: 388.4,
        durationMs: 76.2,
        status: 'WARN',
        attributes: {
          'http.status_code': 202,
          'retry.attempt': 1,
          'provider': 'stitch-eft',
        },
      },
      {
        spanId: 'sp-08',
        parentSpanId: 'sp-04',
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        serviceName: 'audit-event-bus',
        operationName: 'Publish ledger.tx.settled',
        kind: 'PRODUCER',
        startTimeMs: 465.2,
        durationMs: 9.4,
        status: 'OK',
        attributes: {
          'messaging.system': 'kafka',
          'messaging.destination': 'ledger.events.v2',
          'messaging.partition': 7,
        },
      },
    ],
    'sample',
    '2026-12-10T14:22:08Z'
  ),
  finalizeTrace(
    'checkout-payment-optimized',
    'Checkout Payment Pipeline - Indexed & Pooled',
    'canary',
    [
      {
        spanId: 'opt-01',
        traceId: '9cd14a8120e44f91b8120e1277a01122',
        serviceName: 'edge-gateway',
        operationName: 'POST /v2/checkout/authorize',
        kind: 'SERVER',
        startTimeMs: 0,
        durationMs: 148,
        status: 'OK',
        attributes: {
          'http.method': 'POST',
          'http.status_code': 200,
          'region': 'af-south-1',
          'deployment.version': 'v4.19.0-rc1',
        },
      },
      {
        spanId: 'opt-02',
        parentSpanId: 'opt-01',
        traceId: '9cd14a8120e44f91b8120e1277a01122',
        serviceName: 'auth-session-svc',
        operationName: 'VerifyJwtAndScope',
        kind: 'CLIENT',
        startTimeMs: 3.2,
        durationMs: 11.4,
        status: 'OK',
        attributes: {
          'auth.alg': 'ES256',
          'jwks.cache_hit': true,
        },
      },
      {
        spanId: 'opt-03',
        parentSpanId: 'opt-01',
        traceId: '9cd14a8120e44f91b8120e1277a01122',
        serviceName: 'fraud-scoring-engine',
        operationName: 'EvaluateRiskVector',
        kind: 'CLIENT',
        startTimeMs: 15.1,
        durationMs: 31.8,
        status: 'OK',
        attributes: {
          'ml.model': 'xgb-risk-v9',
          'risk.score': 0.11,
        },
      },
      {
        spanId: 'opt-04',
        parentSpanId: 'opt-01',
        traceId: '9cd14a8120e44f91b8120e1277a01122',
        serviceName: 'payment-orchestrator',
        operationName: 'CommitSettlementTransaction',
        kind: 'SERVER',
        startTimeMs: 47.4,
        durationMs: 96.5,
        status: 'OK',
        attributes: {
          'currency': 'ZAR',
          'amount.minor_units': 149900,
          'idempotency.key': 'idem_4d11b02f',
        },
      },
      {
        spanId: 'opt-05',
        parentSpanId: 'opt-04',
        traceId: '9cd14a8120e44f91b8120e1277a01122',
        serviceName: 'redis-lock-cluster',
        operationName: 'SETNX account:lock:88412',
        kind: 'CLIENT',
        startTimeMs: 49.8,
        durationMs: 6.2,
        status: 'OK',
        attributes: {
          'db.system': 'redis',
          'lock.ttl_ms': 5000,
        },
      },
      {
        spanId: 'opt-06',
        parentSpanId: 'opt-04',
        traceId: '9cd14a8120e44f91b8120e1277a01122',
        serviceName: 'ledger-db-writer',
        operationName: 'SELECT FOR UPDATE ledger_balances',
        kind: 'CLIENT',
        startTimeMs: 56.8,
        durationMs: 24.4,
        status: 'OK',
        attributes: {
          'db.system': 'postgresql',
          'db.rows_scanned': 1,
          'db.lock_wait_ms': 1.1,
          'db.index_used': true,
          'db.index_name': 'idx_ledger_account_tenant',
        },
      },
      {
        spanId: 'opt-07',
        parentSpanId: 'opt-04',
        traceId: '9cd14a8120e44f91b8120e1277a01122',
        serviceName: 'settlement-gateway',
        operationName: 'POST /acquirer/capture',
        kind: 'CLIENT',
        startTimeMs: 82.0,
        durationMs: 52.8,
        status: 'OK',
        attributes: {
          'http.status_code': 200,
          'retry.attempt': 0,
        },
      },
      {
        spanId: 'opt-08',
        parentSpanId: 'opt-04',
        traceId: '9cd14a8120e44f91b8120e1277a01122',
        serviceName: 'audit-event-bus',
        operationName: 'Publish ledger.tx.settled',
        kind: 'PRODUCER',
        startTimeMs: 135.4,
        durationMs: 7.2,
        status: 'OK',
        attributes: {
          'messaging.system': 'kafka',
          'messaging.destination': 'ledger.events.v2',
        },
      },
    ],
    'sample',
    '2026-12-10T15:04:19Z'
  ),
  finalizeTrace(
    'rag-vector-inference',
    'RAG Vector Retrieval & Reranker Pipeline',
    'staging',
    [
      {
        spanId: 'rag-01',
        traceId: '7ae902c411b849b29a1e33c1009911aa',
        serviceName: 'ai-api-gateway',
        operationName: 'POST /v1/rag/query',
        kind: 'SERVER',
        startTimeMs: 0,
        durationMs: 615,
        status: 'OK',
        attributes: {
          'http.method': 'POST',
          'http.status_code': 200,
          'rag.top_k': 24,
        },
      },
      {
        spanId: 'rag-cache',
        parentSpanId: 'rag-01',
        traceId: '7ae902c411b849b29a1e33c1009911aa',
        serviceName: 'semantic-context-cache',
        operationName: 'LookupQueryContext',
        kind: 'CLIENT',
        startTimeMs: 1.8,
        durationMs: 4.9,
        status: 'OK',
        attributes: {
          'cache.backend': 'redis',
          'cache.hit': false,
          'cache.key': 'rag:query:8f21c0',
        },
      },
      {
        spanId: 'rag-02',
        parentSpanId: 'rag-01',
        traceId: '7ae902c411b849b29a1e33c1009911aa',
        serviceName: 'embedding-queue',
        operationName: 'EncodeQueryBgeM3',
        kind: 'CLIENT',
        startTimeMs: 8.5,
        durationMs: 248.0,
        status: 'WARN',
        attributes: {
          'onnx.provider': 'CPUExecutionProvider',
          'queue.depth': 41,
          'batch.size': 1,
        },
        events: [
          { timestampMs: 145.0, name: 'queue.backpressure', detail: 'Worker saturation > 92% on cpu-node-03' },
        ],
      },
      {
        spanId: 'rag-03',
        parentSpanId: 'rag-01',
        traceId: '7ae902c411b849b29a1e33c1009911aa',
        serviceName: 'qdrant-vector-store',
        operationName: 'HnswAnnSearch',
        kind: 'CLIENT',
        startTimeMs: 258.0,
        durationMs: 42.5,
        status: 'OK',
        attributes: {
          'vector.dim': 1024,
          'vector.ef_search': 128,
          'hits': 24,
        },
      },
      {
        spanId: 'rag-04',
        parentSpanId: 'rag-01',
        traceId: '7ae902c411b849b29a1e33c1009911aa',
        serviceName: 'graph-rag-enricher',
        operationName: 'ExpandEntitySubgraph',
        kind: 'INTERNAL',
        startTimeMs: 259.2,
        durationMs: 56.4,
        status: 'OK',
        attributes: {
          'graph.hops': 2,
          'graph.nodes_returned': 19,
        },
      },
      {
        spanId: 'rag-05',
        parentSpanId: 'rag-01',
        traceId: '7ae902c411b849b29a1e33c1009911aa',
        serviceName: 'cross-encoder-reranker',
        operationName: 'RerankCandidates',
        kind: 'CLIENT',
        startTimeMs: 318.0,
        durationMs: 164.2,
        status: 'OK',
        attributes: {
          'model': 'bge-reranker-v2-m3',
          'candidates': 24,
        },
      },
      {
        spanId: 'rag-06',
        parentSpanId: 'rag-01',
        traceId: '7ae902c411b849b29a1e33c1009911aa',
        serviceName: 'synthesis-llm-worker',
        operationName: 'StreamGroundedAnswer',
        kind: 'CLIENT',
        startTimeMs: 484.0,
        durationMs: 126.4,
        status: 'OK',
        attributes: {
          'llm.tokens_in': 1840,
          'llm.tokens_out': 312,
          'citations.verified': true,
        },
      },
      {
        spanId: 'rag-07',
        parentSpanId: 'rag-06',
        traceId: '7ae902c411b849b29a1e33c1009911aa',
        serviceName: 'citation-policy-validator',
        operationName: 'VerifyGroundedCitations',
        kind: 'INTERNAL',
        startTimeMs: 535,
        durationMs: 28.5,
        status: 'OK',
        attributes: {
          'citations.checked': 6,
          'citations.passed': 6,
          'policy.version': 'grounding-v3',
        },
        events: [
          { timestampMs: 563.5, name: 'citation.validation.complete', detail: 'All 6 citations matched retrieved source chunks' },
        ],
      },
    ],
    'sample',
    '2026-12-10T16:12:44Z'
  ),
];

function extractOtlpAttributes(attrs: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (Array.isArray(attrs)) {
    for (const item of attrs) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const key = typeof rec.key === 'string' ? rec.key : null;
      const valObj = rec.value as Record<string, unknown> | undefined;
      if (!key || !valObj || typeof valObj !== 'object') continue;
      if (typeof valObj.stringValue === 'string') out[key] = valObj.stringValue;
      else if (typeof valObj.intValue === 'number' || typeof valObj.intValue === 'string') {
        out[key] = Number(valObj.intValue);
      } else if (typeof valObj.doubleValue === 'number') out[key] = valObj.doubleValue;
      else if (typeof valObj.boolValue === 'boolean') out[key] = valObj.boolValue;
    }
  } else if (attrs && typeof attrs === 'object') {
    for (const [k, v] of Object.entries(attrs as Record<string, unknown>)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        out[k] = v;
      }
    }
  }
  return out;
}

function extractOtlpEvents(raw: unknown, traceStartNs: number): SpanEvent[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const events: SpanEvent[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const timestampNs = toFiniteNumber(record.timeUnixNano, traceStartNs);
    const attributes = extractOtlpAttributes(record.attributes);
    const detail =
      String(attributes['event.detail'] ?? attributes['exception.message'] ?? '') ||
      Object.entries(attributes)
        .map(([key, value]) => `${key}=${String(value)}`)
        .join(', ');
    events.push({
      timestampMs: Number(Math.max(0, (timestampNs - traceStartNs) / 1_000_000).toFixed(2)),
      name: String(record.name ?? 'event'),
      detail: detail || 'OpenTelemetry span event',
    });
  }
  return events.length > 0 ? events : undefined;
}

function normalizeFlatEvents(raw: unknown): SpanEvent[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const events: SpanEvent[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const timestampMs = Number(record.timestampMs ?? 0);
    if (!Number.isFinite(timestampMs)) continue;
    events.push({
      timestampMs: Math.max(0, timestampMs),
      name: String(record.name ?? 'event'),
      detail: String(record.detail ?? 'OpenTelemetry span event'),
    });
  }
  return events.length > 0 ? events : undefined;
}

function toFiniteNumber(raw: unknown, fallback: number): number {
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function normalizeStatus(raw: unknown): SpanStatus {
  if (typeof raw === 'string') {
    const upper = raw.toUpperCase();
    if (upper.includes('ERR') || upper === '2') return 'ERROR';
    if (upper.includes('WARN')) return 'WARN';
    return 'OK';
  }
  if (raw && typeof raw === 'object') {
    const code = (raw as Record<string, unknown>).code;
    if (code === 2 || code === 'STATUS_CODE_ERROR' || code === 'ERROR') return 'ERROR';
  }
  return 'OK';
}

function normalizeKind(raw: unknown): SpanKind {
  if (typeof raw === 'string') {
    const u = raw.toUpperCase();
    if (u.includes('SERVER')) return 'SERVER';
    if (u.includes('CLIENT')) return 'CLIENT';
    if (u.includes('PRODUCER')) return 'PRODUCER';
    if (u.includes('CONSUMER')) return 'CONSUMER';
    return 'INTERNAL';
  }
  if (typeof raw === 'number') {
    const map: Record<number, SpanKind> = {
      1: 'INTERNAL',
      2: 'SERVER',
      3: 'CLIENT',
      4: 'PRODUCER',
      5: 'CONSUMER',
    };
    return map[raw] ?? 'INTERNAL';
  }
  return 'INTERNAL';
}

export function parseOtelJson(raw: string, fallbackName = 'Imported OTel Trace'): EnterpriseTrace {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Invalid JSON payload: ${err instanceof Error ? err.message : 'Unable to parse JSON'}`,
      { cause: err }
    );
  }

  const rawSpans: OtelSpan[] = [];
  let minStartNs: number | null = null;
  const otlpRawRecords: Array<{
    spanId: string;
    parentSpanId?: string;
    traceId: string;
    serviceName: string;
    operationName: string;
    kind: SpanKind;
    startNs: number;
    endNs: number;
    status: SpanStatus;
    attributes: Record<string, string | number | boolean>;
    rawEvents: unknown;
  }> = [];

  if (parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).resourceSpans)) {
    const resourceSpans = (parsed as { resourceSpans: Array<Record<string, unknown>> }).resourceSpans;
    for (const rs of resourceSpans) {
      const resourceAttrs = extractOtlpAttributes(
        (rs.resource as Record<string, unknown> | undefined)?.attributes
      );
      const serviceName = String(resourceAttrs['service.name'] ?? 'unknown-service');
      const scopeSpans = Array.isArray(rs.scopeSpans)
        ? rs.scopeSpans
        : Array.isArray(rs.instrumentationLibrarySpans)
        ? rs.instrumentationLibrarySpans
        : [];
      for (const ss of scopeSpans as Array<Record<string, unknown>>) {
        const spans = Array.isArray(ss.spans) ? ss.spans : [];
        for (const sp of spans as Array<Record<string, unknown>>) {
          const startNs = toFiniteNumber(sp.startTimeUnixNano, 0);
          const endNs = toFiniteNumber(sp.endTimeUnixNano, startNs + 1_000_000);
          if (minStartNs === null || startNs < minStartNs) {
            minStartNs = startNs;
          }
          otlpRawRecords.push({
            spanId: String(sp.spanId ?? `sp-${otlpRawRecords.length + 1}`),
            parentSpanId: sp.parentSpanId ? String(sp.parentSpanId) : undefined,
            traceId: String(sp.traceId ?? 'imported-trace'),
            serviceName,
            operationName: String(sp.name ?? 'unnamed.span'),
            kind: normalizeKind(sp.kind),
            startNs,
            endNs: Math.max(endNs, startNs + 100_000),
            status: normalizeStatus(sp.status),
            attributes: extractOtlpAttributes(sp.attributes),
            rawEvents: sp.events,
          });
        }
      }
    }
    const baseNs = minStartNs ?? 0;
    for (const rec of otlpRawRecords) {
      rawSpans.push({
        spanId: rec.spanId,
        parentSpanId: rec.parentSpanId,
        traceId: rec.traceId,
        serviceName: rec.serviceName,
        operationName: rec.operationName,
        kind: rec.kind,
        startTimeMs: Number(((rec.startNs - baseNs) / 1_000_000).toFixed(2)),
        durationMs: Number(Math.max(0.1, (rec.endNs - rec.startNs) / 1_000_000).toFixed(2)),
        status: rec.status,
        attributes: rec.attributes,
        events: extractOtlpEvents(rec.rawEvents, baseNs),
      });
    }
  } else {
    const candidateArray = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).spans)
      ? ((parsed as Record<string, unknown>).spans as unknown[])
      : null;

    if (!candidateArray) {
      throw new Error('Expected OTLP JSON with "resourceSpans" or flat trace JSON with "spans" array.');
    }

    for (let i = 0; i < candidateArray.length; i++) {
      const item = candidateArray[i];
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      rawSpans.push({
        spanId: String(rec.spanId ?? `span-${i + 1}`),
        parentSpanId: rec.parentSpanId ? String(rec.parentSpanId) : undefined,
        traceId: String(rec.traceId ?? 'imported-flat-trace'),
        serviceName: String(rec.serviceName ?? rec.service ?? 'service'),
        operationName: String(rec.operationName ?? rec.name ?? 'operation'),
        kind: normalizeKind(rec.kind),
        startTimeMs: Math.max(0, toFiniteNumber(rec.startTimeMs, 0)),
        durationMs: Math.max(0.1, toFiniteNumber(rec.durationMs, 1)),
        status: normalizeStatus(rec.status),
        attributes: extractOtlpAttributes(rec.attributes),
        events: normalizeFlatEvents(rec.events),
      });
    }
  }

  if (rawSpans.length === 0) {
    throw new Error('No spans found in OpenTelemetry JSON payload.');
  }

  rawSpans.sort((a, b) => a.startTimeMs - b.startTimeMs);
  const traceName =
    parsed && typeof parsed === 'object' && typeof (parsed as Record<string, unknown>).name === 'string'
      ? String((parsed as Record<string, unknown>).name)
      : fallbackName;

  return finalizeTrace(
    `imported-${Date.now()}`,
    traceName,
    'production',
    rawSpans,
    'imported',
    new Date().toISOString()
  );
}

export function computeCriticalPath(trace: EnterpriseTrace): Set<string> {
  const criticalIds = new Set<string>();
  if (trace.spans.length === 0) return criticalIds;

  const childrenByParent = new Map<string, OtelSpan[]>();
  const spanById = new Map<string, OtelSpan>();
  for (const span of trace.spans) {
    spanById.set(span.spanId, span);
    if (span.parentSpanId) {
      const list = childrenByParent.get(span.parentSpanId) ?? [];
      list.push(span);
      childrenByParent.set(span.parentSpanId, list);
    }
  }

  const roots = trace.spans.filter((s) => !s.parentSpanId || !spanById.has(s.parentSpanId));
  const longestRoot = [...roots].sort((a, b) => b.durationMs - a.durationMs)[0] ?? trace.spans[0];

  let current: OtelSpan | undefined = longestRoot;
  const visited = new Set<string>();
  while (current && !visited.has(current.spanId)) {
    visited.add(current.spanId);
    criticalIds.add(current.spanId);
    const children: OtelSpan[] = childrenByParent.get(current.spanId) ?? [];
    if (children.length === 0) break;
    // Pick child with largest end time / duration contribution
    const next: OtelSpan | undefined = [...children].sort(
      (a, b) => b.durationMs - a.durationMs || b.startTimeMs + b.durationMs - (a.startTimeMs + a.durationMs)
    )[0];
    current = next;
  }

  return criticalIds;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

export function computeLatencyHistogram(trace: EnterpriseTrace): TraceLatencyHistogram {
  const durations = trace.spans.map((s) => s.durationMs).sort((a, b) => a - b);
  const maxMs = durations.length > 0 ? Number(durations[durations.length - 1].toFixed(2)) : 0;
  const bucketCount = 5;
  const step = Math.max(1, maxMs / bucketCount);
  const buckets: LatencyBucket[] = Array.from({ length: bucketCount }, (_, i) => {
    const minMs = Number((i * step).toFixed(1));
    const bucketMaxMs = Number(((i + 1) * step).toFixed(1));
    const count = durations.filter((d) =>
      i === bucketCount - 1 ? d >= minMs : d >= minMs && d < bucketMaxMs
    ).length;
    return {
      label: `${Math.round(minMs)}-${Math.round(bucketMaxMs)}ms`,
      count,
      minMs,
      maxMs: bucketMaxMs,
    };
  });

  return {
    p50Ms: percentile(durations, 50),
    p95Ms: percentile(durations, 95),
    p99Ms: percentile(durations, 99),
    maxMs,
    buckets,
  };
}

export function compareEnterpriseTraces(
  baseline: EnterpriseTrace,
  candidate: EnterpriseTrace
): TraceDiffSummary {
  const totalDeltaMs = Number((candidate.totalDurationMs - baseline.totalDurationMs).toFixed(2));
  const totalDeltaPct =
    baseline.totalDurationMs > 0
      ? Number(((totalDeltaMs / baseline.totalDurationMs) * 100).toFixed(1))
      : 0;

  const baseMap = new Map<string, number>();
  for (const s of baseline.spans) {
    const key = `${s.serviceName}::${s.operationName}`;
    baseMap.set(key, (baseMap.get(key) ?? 0) + s.durationMs);
  }

  const candMap = new Map<string, number>();
  for (const s of candidate.spans) {
    const key = `${s.serviceName}::${s.operationName}`;
    candMap.set(key, (candMap.get(key) ?? 0) + s.durationMs);
  }

  const regressions: SpanRegression[] = [];
  for (const [key, candidateMs] of candMap.entries()) {
    const baselineMs = baseMap.get(key);
    if (baselineMs === undefined) continue;
    const [serviceName, operationName] = key.split('::');
    const deltaMs = Number((candidateMs - baselineMs).toFixed(2));
    if (deltaMs <= 0) continue;
    const deltaPct = baselineMs > 0 ? Number(((deltaMs / baselineMs) * 100).toFixed(1)) : 0;
    regressions.push({
      serviceName,
      operationName,
      baselineMs: Number(baselineMs.toFixed(2)),
      candidateMs: Number(candidateMs.toFixed(2)),
      deltaMs,
      deltaPct,
    });
  }
  regressions.sort((a, b) => b.deltaMs - a.deltaMs);

  const anomalies: TraceAnomaly[] = [];
  const histogram = computeLatencyHistogram(candidate);
  for (const span of candidate.spans) {
    if (span.status === 'ERROR') {
      anomalies.push({
        spanId: span.spanId,
        serviceName: span.serviceName,
        operationName: span.operationName,
        reason: `Span errored after ${span.durationMs.toFixed(1)} ms`,
        severity: 'critical',
      });
    } else if (span.status === 'WARN') {
      anomalies.push({
        spanId: span.spanId,
        serviceName: span.serviceName,
        operationName: span.operationName,
        reason: `Span reported WARN status after ${span.durationMs.toFixed(1)} ms`,
        severity: 'warning',
      });
    } else if (span.durationMs >= histogram.p95Ms && span.parentSpanId) {
      anomalies.push({
        spanId: span.spanId,
        serviceName: span.serviceName,
        operationName: span.operationName,
        reason: `Tail latency outlier (${span.durationMs.toFixed(1)} ms >= p95 ${histogram.p95Ms.toFixed(1)} ms)`,
        severity: 'warning',
      });
    }
  }

  return {
    baselineId: baseline.id,
    candidateId: candidate.id,
    totalDeltaMs,
    totalDeltaPct,
    regressions,
    anomalies,
  };
}

export function diagnoseTraceDeterministically(trace: EnterpriseTrace): DeterministicTraceDiagnosis {
  const criticalIds = computeCriticalPath(trace);
  const leafCriticalSpans = trace.spans
    .filter((s) => criticalIds.has(s.spanId) && Boolean(s.parentSpanId))
    .sort((a, b) => b.durationMs - a.durationMs);
  const parentIds = new Set(trace.spans.map((s) => s.parentSpanId).filter(Boolean));
  const leafErrorSpan =
    trace.spans.find((s) => s.status === 'ERROR' && !parentIds.has(s.spanId)) ??
    trace.spans.find((s) => s.status === 'ERROR' && Boolean(s.parentSpanId)) ??
    null;
  const rootCauseSpan = leafErrorSpan ?? leafCriticalSpans[0] ?? trace.spans[0] ?? null;

  const criticalPathMs = rootCauseSpan ? rootCauseSpan.durationMs : 0;
  const criticalPathPct =
    trace.totalDurationMs > 0
      ? Number(((criticalPathMs / trace.totalDurationMs) * 100).toFixed(1))
      : 0;

  const findings: string[] = [];
  const recommendations: string[] = [];

  if (rootCauseSpan) {
    findings.push(
      `Primary bottleneck: ${rootCauseSpan.serviceName} (${rootCauseSpan.operationName}) accounts for ${rootCauseSpan.durationMs.toFixed(1)} ms (${criticalPathPct}% of trace wall time).`
    );
    if (rootCauseSpan.attributes['db.index_used'] === false) {
      findings.push(
        `Unindexed database scan detected (${String(rootCauseSpan.attributes['db.rows_scanned'] ?? 'high')} rows scanned, lock wait ${String(rootCauseSpan.attributes['db.lock_wait_ms'] ?? 'elevated')} ms).`
      );
      recommendations.push(
        'Add a composite covering index on (account_id, tenant_id) and enforce bounded statement_timeout.'
      );
    }
    if (typeof rootCauseSpan.attributes['queue.depth'] === 'number' && rootCauseSpan.attributes['queue.depth'] > 20) {
      findings.push(
        `Worker queue saturation detected (depth=${rootCauseSpan.attributes['queue.depth']}, batch.size=${String(rootCauseSpan.attributes['batch.size'] ?? 1)}).`
      );
      recommendations.push(
        'Enable dynamic micro-batching (batch_size=8-16) and autoscale CPU inference workers.'
      );
    }
  }

  if (trace.errorCount > 0) {
    findings.push(`${trace.errorCount} span(s) terminated with ERROR status and propagated upstream.`);
    recommendations.push(
      'Configure circuit breaking and hedged retries with exponential backoff on downstream client spans.'
    );
  } else {
    findings.push('Zero ERROR spans detected across all instrumented services.');
    recommendations.push('Pin this trace as a golden SLA baseline for continuous regression gating.');
  }

  const severity: 'critical' | 'warning' | 'nominal' =
    trace.errorCount > 0 ? 'critical' : trace.spans.some((s) => s.status === 'WARN') ? 'warning' : 'nominal';

  const headline =
    severity === 'critical'
      ? `SLA Breach & Error Propagation in ${rootCauseSpan?.serviceName ?? 'downstream service'}`
      : severity === 'warning'
      ? `Elevated Tail Latency Warning in ${rootCauseSpan?.serviceName ?? 'worker pipeline'}`
      : `Healthy Distributed Trace (${trace.totalDurationMs.toFixed(1)} ms wall time)`;

  return {
    headline,
    severity,
    criticalPathMs,
    criticalPathPct,
    rootCauseSpan,
    findings,
    recommendations,
  };
}

export function serializeTraceToMarkdown(trace: EnterpriseTrace): string {
  const hist = computeLatencyHistogram(trace);
  const diag = diagnoseTraceDeterministically(trace);
  const lines = [
    `# ChronoTrace Distributed Trace Report: ${trace.name}`,
    '',
    `- Environment: ${trace.environment}`,
    `- Services: ${trace.serviceCount} | Spans: ${trace.spans.length} | Errors: ${trace.errorCount}`,
    `- Wall Time: ${trace.totalDurationMs.toFixed(2)} ms | p50: ${hist.p50Ms} ms | p95: ${hist.p95Ms} ms | p99: ${hist.p99Ms} ms`,
    `- Root-Cause Headline: ${diag.headline}`,
    '',
    '| Span ID | Service | Operation | Kind | Start (ms) | Duration (ms) | Status |',
    '| :--- | :--- | :--- | :--- | ---: | ---: | :--- |',
    ...trace.spans.map(
      (s) =>
        `| ${s.spanId} | ${s.serviceName} | ${s.operationName} | ${s.kind} | ${s.startTimeMs.toFixed(2)} | ${s.durationMs.toFixed(2)} | ${s.status} |`
    ),
  ];
  return lines.join('\n');
}

export function serializeTraceToCsv(trace: EnterpriseTrace): string {
  const header = 'spanId,parentSpanId,serviceName,operationName,kind,startTimeMs,durationMs,status';
  const rows = trace.spans.map((s) =>
    [
      s.spanId,
      s.parentSpanId ?? '',
      `"${s.serviceName.replace(/"/g, '""')}"`,
      `"${s.operationName.replace(/"/g, '""')}"`,
      s.kind,
      s.startTimeMs.toFixed(2),
      s.durationMs.toFixed(2),
      s.status,
    ].join(',')
  );
  return [header, ...rows].join('\n');
}
