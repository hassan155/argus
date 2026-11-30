export type Severity = 'INFO' | 'WARN' | 'ERROR' | 'HTTP' | 'DEBUG'

export interface LogEvent {
  id: string
  timestamp: string
  severity: Severity
  source: string
  message: string
  method?: string
  path?: string
  status?: number
  latencyMs?: number
  requestId?: string
  details?: Record<string, unknown>
}

export interface StreamSnapshot {
  events: LogEvent[]
  connectedAt: string
}
