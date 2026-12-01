const SENSITIVE_KEY = /(?:password|passwd|secret|token|authorization|cookie|api[-_]?key|private[-_]?key|client[-_]?secret|access[-_]?key)/i

export function redactSensitive<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => redactSensitive(item)) as T
  if (value === null || typeof value !== 'object') return value

  const result: Record<string, unknown> = {}
  for (const [key, nested] of Object.entries(value)) {
    result[key] = SENSITIVE_KEY.test(key) ? '[REDACTED]' : redactSensitive(nested)
  }
  return result as T
}
