import type { LogEvent } from './server/event-types.ts'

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

export function matchesEvent(event: LogEvent, query: string, filter: string): boolean {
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
