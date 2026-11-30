import type { LogEvent } from './event-types.ts'

const scenarios: Array<Pick<LogEvent, 'severity' | 'source' | 'message' | 'method' | 'path' | 'status' | 'latencyMs'>> = [
  { severity: 'INFO', source: 'api-gateway', message: 'Listening for requests on 127.0.0.1:3000' },
  { severity: 'HTTP', source: 'api-gateway', message: 'Request completed', method: 'GET', path: '/api/v1/health', status: 200, latencyMs: 8 },
  { severity: 'INFO', source: 'worker:email', message: 'Queued welcome email for user usr_84d2' },
  { severity: 'WARN', source: 'cache', message: 'Redis connection slow; request served from local cache' },
  { severity: 'HTTP', source: 'api-gateway', message: 'Request completed', method: 'POST', path: '/api/v1/sessions', status: 201, latencyMs: 42 },
  { severity: 'ERROR', source: 'worker:billing', message: 'Payment provider returned a retryable gateway error' },
  { severity: 'HTTP', source: 'api-gateway', message: 'Request completed', method: 'GET', path: '/api/v1/orders?limit=20', status: 503, latencyMs: 812 },
  { severity: 'DEBUG', source: 'scheduler', message: 'Next reconciliation scheduled in 60 seconds' },
  { severity: 'HTTP', source: 'api-gateway', message: 'Request completed', method: 'DELETE', path: '/api/v1/sessions/current', status: 204, latencyMs: 17 },
  { severity: 'WARN', source: 'worker:images', message: 'Image resize queue is approaching its concurrency limit' },
  { severity: 'HTTP', source: 'api-gateway', message: 'Request completed', method: 'PATCH', path: '/api/v1/profile', status: 422, latencyMs: 31 },
  { severity: 'INFO', source: 'worker:billing', message: 'Retry succeeded for invoice inv_72a1' },
]

const id = () => Math.random().toString(36).slice(2, 10)

export function makeDemoEvent(sequence: number, now = new Date()): LogEvent {
  const scenario = scenarios[(sequence - 1) % scenarios.length]
  return {
    ...scenario,
    id: `${now.getTime().toString(36)}-${id()}`,
    timestamp: now.toISOString(),
    requestId: scenario.method ? `req_${id()}` : undefined,
    details: scenario.method
      ? {
          request: { headers: { 'content-type': 'application/json', 'x-request-id': `req_${id()}` }, body: scenario.method === 'POST' ? { email: 'sam@example.test' } : null },
          response: { headers: { 'content-type': 'application/json', 'x-powered-by': 'argus-demo' }, body: { ok: (scenario.status ?? 200) < 400 } },
        }
      : undefined,
  }
}
