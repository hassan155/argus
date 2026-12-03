import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { LogEvent } from '../src/server/event-types.ts'
import { calculateSessionMetrics, enqueuePendingEvent, matchesEvent } from '../src/dashboard-utils.ts'

function event(overrides: Partial<LogEvent> = {}): LogEvent {
  return {
    id: 'event-1',
    timestamp: '2026-01-01T00:00:00.000Z',
    severity: 'INFO',
    source: 'api',
    message: 'request complete',
    ...overrides,
  }
}

describe('dashboard metrics', () => {
  it('calculates a real event rate over a ten-second window', () => {
    const now = Date.parse('2026-01-01T00:00:10.000Z')
    const events = [
      event({ timestamp: '2026-01-01T00:00:00.000Z' }),
      event({ id: 'recent', timestamp: '2026-01-01T00:00:09.000Z' }),
      event({ id: 'future', timestamp: '2026-01-01T00:00:11.000Z' }),
    ]
    assert.equal(calculateSessionMetrics(events, now).eventsPerSecond, 0.2)
  })

  it('computes session error rate and only averages HTTP request latency', () => {
    const events = [
      event({ severity: 'HTTP', latencyMs: 20 }),
      event({ id: 'http-2', severity: 'HTTP', latencyMs: 41 }),
      event({ id: 'error', severity: 'ERROR' }),
      event({ id: 'non-http-latency', severity: 'INFO', latencyMs: 500 }),
    ]
    const metrics = calculateSessionMetrics(events, Date.parse('2026-01-01T00:00:10.000Z'))
    assert.equal(metrics.errors, 1)
    assert.equal(metrics.errorRate, 25)
    assert.equal(metrics.averageLatencyMs, 31)
    assert.equal(metrics.latencyRequestCount, 2)
  })

  it('reports no latency and a zero rate for empty events or a nonpositive window', () => {
    const empty = calculateSessionMetrics([], Date.parse('2026-01-01T00:00:10.000Z'))
    assert.equal(empty.eventsPerSecond, 0)
    assert.equal(empty.errorRate, 0)
    assert.equal(empty.latencyRequestCount, 0)
    assert.equal(empty.averageLatencyMs, null)
    assert.equal(calculateSessionMetrics([event()], Date.parse('2026-01-01T00:00:00.000Z'), 0).eventsPerSecond, 0)
  })

  it('ignores malformed and future timestamps in the event rate', () => {
    const now = Date.parse('2026-01-01T00:00:10.000Z')
    const events = [
      event({ timestamp: 'not-a-date' }),
      event({ id: 'future', timestamp: '2026-01-01T00:00:11.000Z' }),
    ]
    const metrics = calculateSessionMetrics(events, now)
    assert.equal(metrics.eventsPerSecond, 0)
    assert.equal(metrics.errorRate, 0)
    assert.equal(metrics.averageLatencyMs, null)
  })

  it('does not report an average for non-HTTP or non-finite latency values', () => {
    const events = [
      event({ severity: 'HTTP', latencyMs: Number.NaN }),
      event({ id: 'infinite', severity: 'HTTP', latencyMs: Number.POSITIVE_INFINITY }),
      event({ id: 'info', latencyMs: 100 }),
    ]
    const metrics = calculateSessionMetrics(events, Date.parse('2026-01-01T00:00:10.000Z'))
    assert.equal(metrics.latencyRequestCount, 0)
    assert.equal(metrics.averageLatencyMs, null)
  })
})

describe('event search and severity filters', () => {
  const record = event({
    severity: 'HTTP',
    method: 'GET',
    path: '/v1/orders',
    status: 503,
    latencyMs: 84,
    requestId: 'req-abc',
    details: { region: 'west' },
  })

  it('matches case-insensitive text across request fields and details', () => {
    assert.equal(matchesEvent(record, 'REQ-ABC', 'ALL'), true)
    assert.equal(matchesEvent(record, '503', 'ALL'), true)
    assert.equal(matchesEvent(record, 'west', 'ALL'), true)
    assert.equal(matchesEvent(record, 'orders', 'ERROR'), false)
  })

  it('supports regular expressions and falls back to literal text when invalid', () => {
    assert.equal(matchesEvent(record, '/orders/', 'ALL'), true)
    assert.equal(matchesEvent(record, '/[invalid/', 'ALL'), false)
  })
})

describe('paused event buffering', () => {
  it('preserves order until the cap and reports events dropped beyond it', () => {
    const first = event({ id: 'first' })
    const second = event({ id: 'second' })
    const third = event({ id: 'third' })
    const initial = { events: [first], dropped: 0 }
    const updated = enqueuePendingEvent(enqueuePendingEvent(initial, second, 2), third, 2)
    assert.deepEqual(updated.events.map((item) => item.id), ['second', 'third'])
    assert.equal(updated.dropped, 1)
    assert.deepEqual(initial.events.map((item) => item.id), ['first'])
    assert.deepEqual(enqueuePendingEvent({ events: [], dropped: 0 }, first, 0), { events: [], dropped: 1 })
    assert.deepEqual(enqueuePendingEvent({ events: [], dropped: 0 }, first, -1), { events: [], dropped: 1 })
    const resumed = enqueuePendingEvent({ events: [first], dropped: 4 }, second, 2)
    assert.deepEqual(resumed.events.map((item) => item.id), ['first', 'second'])
    assert.equal(resumed.dropped, 4)
  })
})
