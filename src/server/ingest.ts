import { randomUUID } from 'node:crypto'
import type { LogEvent, Severity } from './event-types.js'
import { redactSensitive } from './redact.ts'

const SEVERITIES = new Set<Severity>(['INFO', 'WARN', 'ERROR', 'HTTP', 'DEBUG'])
const EVENT_FIELDS = new Set([
  'id', 'timestamp', 'severity', 'source', 'message', 'method', 'path',
  'status', 'latencyMs', 'requestId', 'details',
])

export function normalizeLogRecord(value: unknown, inputSource?: string): LogEvent {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Log record must be a JSON object')
  }

  const input = value as Record<string, unknown>
  const details: Record<string, unknown> = input.details !== null && typeof input.details === 'object' && !Array.isArray(input.details)
    ? { ...input.details as Record<string, unknown> }
    : {}
  for (const [key, field] of Object.entries(input)) {
    if (!EVENT_FIELDS.has(key)) details[key] = field
  }

  const timestamp = typeof input.timestamp === 'string' && Number.isFinite(Date.parse(input.timestamp))
    ? new Date(input.timestamp).toISOString()
    : new Date().toISOString()
  const severityText = typeof input.severity === 'string' ? input.severity.toUpperCase() as Severity : 'WARN'
  const event: LogEvent = {
    id: typeof input.id === 'string' && input.id.length > 0 ? input.id : randomUUID(),
    timestamp,
    severity: SEVERITIES.has(severityText) ? severityText : 'WARN',
    source: typeof input.source === 'string' && input.source.length > 0 ? input.source : inputSource ?? 'stdin',
    message: typeof input.message === 'string' ? input.message : 'Structured log event',
  }

  for (const key of ['method', 'path', 'requestId'] as const) {
    if (typeof input[key] === 'string') event[key] = input[key]
  }
  for (const key of ['status', 'latencyMs'] as const) {
    if (typeof input[key] === 'number' && Number.isFinite(input[key])) event[key] = input[key]
  }
  if (Object.keys(details).length > 0) event.details = details
  return redactSensitive(event)
}

export interface IngestOptions {
  source?: string
  maxLineLength?: number
  onDiagnostic?: (diagnostic: { kind: 'malformed' | 'oversized'; message: string }) => void
}

export function createNdjsonReader(
  onEvent: (event: LogEvent) => void,
  onError: (message: string) => void = (message) => console.error(message),
  sourceOrOptions: string | IngestOptions = 'stdin',
) {
  const options = typeof sourceOrOptions === 'string' ? { source: sourceOrOptions } : sourceOrOptions
  let buffer = ''
  let droppingOversizedLine = false
  let closed = false
  const decoder = new TextDecoder()
  const maxLineLength = options.maxLineLength ?? 1_048_576
  if (!Number.isInteger(maxLineLength) || maxLineLength <= 0) throw new RangeError('Maximum line length must be a positive integer')
  const stats = { events: 0, malformedLines: 0, skippedLines: 0 }

  const consumeLine = (line: string) => {
    const trimmed = line.trim()
    if (!trimmed) return
    try {
      onEvent(normalizeLogRecord(JSON.parse(trimmed), options.source))
      stats.events++
    } catch (error) {
      const message = `Skipping invalid log line: ${error instanceof Error ? error.message : String(error)}`
      stats.malformedLines++
      options.onDiagnostic?.({ kind: 'malformed', message })
      onError(message)
    }
  }
  const skipOversizedLine = () => {
    const message = `Skipping log line: exceeds maximum size of ${maxLineLength} characters`
    stats.skippedLines++
    options.onDiagnostic?.({ kind: 'oversized', message })
    onError(message)
  }

  const writeText = (text: string) => {
    while (text.length > 0) {
      if (droppingOversizedLine) {
        const newline = text.indexOf('\n')
        if (newline === -1) return
        droppingOversizedLine = false
        text = text.slice(newline + 1)
        continue
      }

      const newline = text.indexOf('\n')
      if (newline === -1) {
        buffer += text
        if (buffer.length > maxLineLength) {
          buffer = ''
          droppingOversizedLine = true
          skipOversizedLine()
        }
        return
      }

      const line = buffer + text.slice(0, newline)
      buffer = ''
      if (line.length > maxLineLength) {
        skipOversizedLine()
      } else {
        consumeLine(line.replace(/\r$/, ''))
      }
      text = text.slice(newline + 1)
    }
  }

  return {
    stats,
    write(chunk: string | Uint8Array) {
      if (closed) throw new Error('Cannot write to a closed NDJSON reader')
      writeText(typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true }))
    },
    end(chunk?: string | Uint8Array) {
      if (closed) return
      if (chunk !== undefined) this.write(chunk)
      closed = true
      writeText(decoder.decode())
      if (!droppingOversizedLine && buffer.trim()) {
        if (buffer.length > maxLineLength) skipOversizedLine()
        else consumeLine(buffer.replace(/\r$/, ''))
      }
      buffer = ''
      droppingOversizedLine = false
    },
    detach() {
      this.end()
    },
  }
}
