import type { LogEvent, Severity, StreamSnapshot } from './server/event-types.ts'

export type EventFilter = 'ALL' | Severity

export interface SessionMetrics {
  eventsPerSecond: number
  errors: number
  errorRate: number
  averageLatencyMs: number | null
  latencyRequestCount: number
}

export function calculateSessionMetrics(events: readonly LogEvent[], now: number, windowSeconds = 10): SessionMetrics {
  const windowStart = now - windowSeconds * 1000
  const recentCount = events.filter((event) => {
    const timestamp = Date.parse(event.timestamp)
    return Number.isFinite(timestamp) && timestamp >= windowStart && timestamp <= now
  }).length
  const errors = events.filter((event) => event.severity === 'ERROR' || (event.status ?? 0) >= 500).length
  const latencies = events
    .filter((event) => event.severity === 'HTTP' && event.latencyMs != null && Number.isFinite(event.latencyMs))
    .map((event) => event.latencyMs as number)

  return {
    eventsPerSecond: windowSeconds > 0 ? recentCount / windowSeconds : 0,
    errors,
    errorRate: events.length ? Math.round(errors / events.length * 100) : 0,
    averageLatencyMs: latencies.length ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : null,
    latencyRequestCount: latencies.length,
  }
}

export function matchesEvent(event: LogEvent, query: string, filter: EventFilter): boolean {
  if (filter !== 'ALL' && event.severity !== filter) return false
  if (!query) return true

  const content = [
    event.source,
    event.message,
    event.method,
    event.path,
    event.status,
    event.latencyMs,
    event.requestId,
    event.details ? JSON.stringify(event.details) : undefined,
  ].filter((value) => value != null).join(' ')

  if (query.startsWith('/') && query.lastIndexOf('/') > 0) {
    try {
      const regex = new RegExp(query.slice(1, query.lastIndexOf('/')), query.slice(query.lastIndexOf('/') + 1) || 'i')
      return regex.test(content)
    } catch {
      // Invalid regular expressions are treated as literal text below.
    }
  }

  return content.toLocaleLowerCase().includes(query.toLocaleLowerCase())
}

export interface PendingBuffer {
  events: LogEvent[]
  dropped: number
}

export function enqueuePendingEvent(buffer: PendingBuffer, event: LogEvent, limit = 2_000): PendingBuffer {
  if (limit <= 0) return { events: [], dropped: buffer.dropped + 1 }
  const events = [...buffer.events, event]
  const overflow = Math.max(0, events.length - limit)
  return { events: overflow ? events.slice(overflow) : events, dropped: buffer.dropped + overflow }
}

export interface EventStreamState {
  events: LogEvent[]
  pending: LogEvent[]
  dropped: number
  paused: boolean
}

export const initialEventStream: EventStreamState = { events: [], pending: [], dropped: 0, paused: false }

function retainLatest(events: readonly LogEvent[], limit: number): LogEvent[] {
  return events.slice(-Math.max(0, limit))
}

export function reduceEventStream(state: EventStreamState, action: { type: 'snapshot'; snapshot: StreamSnapshot } | { type: 'log'; event: LogEvent } | { type: 'setPaused'; paused: boolean } | { type: 'clear' }, limit = 2_000): EventStreamState {
  if (action.type === 'clear') return { ...initialEventStream, paused: state.paused }
  if (action.type === 'snapshot') return { events: retainLatest(action.snapshot.events, limit), pending: state.paused ? state.pending : [], dropped: state.paused ? state.dropped : 0, paused: state.paused }
  if (action.type === 'setPaused') {
    if (action.paused) return { ...state, paused: true }
    const combined = [...state.events, ...state.pending]
    const events = retainLatest(combined, limit)
    return { events, pending: [], dropped: state.dropped + combined.length - events.length, paused: false }
  }
  if (!state.paused) {
    const combined = [...state.events, action.event]
    const events = retainLatest(combined, limit)
    return { events, pending: [], dropped: state.dropped + combined.length - events.length, paused: false }
  }
  const pending = enqueuePendingEvent({ events: state.pending, dropped: state.dropped }, action.event, limit)
  return { events: state.events, pending: pending.events, dropped: pending.dropped, paused: true }
}

export function createEventExport(events: readonly LogEvent[], filter: EventFilter, query: string): string {
  return JSON.stringify({
    application: 'Argus',
    exportedAt: new Date().toISOString(),
    filters: { severity: filter, query },
    privacy: 'Events were redacted during ingestion where configured. Review downloaded logs before sharing.',
    events,
  }, null, 2)
}

export function rateHistory(events: readonly LogEvent[], now: number, buckets = 8, bucketSeconds = 1): number[] {
  if (buckets <= 0 || bucketSeconds <= 0) return []
  return Array.from({ length: buckets }, (_, index) => {
    const end = now - (buckets - index - 1) * bucketSeconds * 1000
    const start = end - bucketSeconds * 1000
    return events.filter((event) => {
      const timestamp = Date.parse(event.timestamp)
      return Number.isFinite(timestamp) && timestamp >= start && timestamp < end
    }).length / bucketSeconds
  })
}
