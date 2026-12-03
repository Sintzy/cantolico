import { metrics } from '@opentelemetry/api';

const meter = metrics.getMeter('cantolico', '1.0.0');

const httpRequestsTotal = meter.createCounter('http_requests_total', {
  description: 'Total HTTP requests processed',
});

const httpRequestDurationMs = meter.createHistogram('http_request_duration_ms', {
  description: 'HTTP request duration in milliseconds',
  unit: 'ms',
});

const httpErrorsTotal = meter.createCounter('http_errors_total', {
  description: 'Total HTTP error responses (4xx + 5xx)',
});

const ID_SEGMENT = /\/(?:[0-9a-f]{8}-[0-9a-f-]{27}|\d+)(?=\/|$)/gi;
const SONG_SLUG = /^\/api\/(musics|songs)\/(?!(?:search|stars)(?:\/|$))[^/]+/;

/** Route pattern for the metric attribute: one series per route, not per record. */
export function metricRoute(path: string): string {
  return path.replace(SONG_SLUG, '/api/$1/:id').replace(ID_SEGMENT, '/:id');
}

export function recordRequest(
  method: string,
  path: string,
  statusCode: number,
  durationMs: number
): void {
  const attrs = { method, path: metricRoute(path), status_code: String(statusCode) };
  httpRequestsTotal.add(1, attrs);
  httpRequestDurationMs.record(durationMs, attrs);
  if (statusCode >= 400) {
    httpErrorsTotal.add(1, {
      ...attrs,
      error_class: statusCode >= 500 ? '5xx' : '4xx',
    });
  }
}
