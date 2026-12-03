import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createNdjsonReader, normalizeLogRecord } from '../src/server/ingest.ts'

describe('NDJSON log ingestion', () => {
  it('normalizes a minimal object into a complete Argus event', () => {
    const event = normalizeLogRecord({ message: 'checkout failed' })
    assert.equal(event.message, 'checkout failed')
    assert.equal(event.severity, 'WARN')
    assert.equal(event.source, 'stdin')
    assert.ok(event.id.length > 0)
    assert.ok(Number.isFinite(Date.parse(event.timestamp)))
  })

  it('preserves supported fields and nests unrecognized fields in details', () => {
    const event = normalizeLogRecord({
      id: 'log-7', timestamp: '2026-01-02T03:04:05.000Z', severity: 'ERROR',
      source: 'payments', message: 'declined', requestId: 'req-2', method: 'POST',
      path: '/charge', status: 502, latencyMs: 15, region: 'west',
    })
    assert.equal(event.severity, 'ERROR')
    assert.equal(event.requestId, 'req-2')
    assert.equal(event.details?.region, 'west')
  })

  it('handles chunk boundaries and continues after malformed lines', () => {
    const events: string[] = []
    const errors: string[] = []
    const reader = createNdjsonReader((event) => events.push(event.message), (error) => errors.push(error))
    reader.write('{"message":"first"}\n{"message":')
    reader.write('"second"}\nnot-json\n')
    reader.end('{"message":"last"}')
    assert.deepEqual(events, ['first', 'second', 'last'])
    assert.equal(errors.length, 1)
    assert.match(errors[0], /invalid log line/i)
  })

  it('decodes UTF-8 characters split across byte chunks', () => {
    const events: string[] = []
    const reader = createNdjsonReader((event) => events.push(event.message))
    const bytes = new TextEncoder().encode('{"message":"café"}\n')
    const splitAt = bytes.indexOf(0xc3) + 1
    reader.write(bytes.slice(0, splitAt))
    reader.write(bytes.slice(splitAt))
    reader.end()
    assert.deepEqual(events, ['café'])
  })

  it('redacts secret values before creating the event message', () => {
    const secret = ['sword', 'fish'].join('')
    const event = normalizeLogRecord({ password: secret, user: 'sam' })
    assert.equal(event.message.includes(secret), false)
    assert.notEqual(event.details?.password, secret)
  })

  it('flushes an unterminated record once when detached', () => {
    const events: string[] = []
    const reader = createNdjsonReader((event) => events.push(event.message))
    reader.write('{"message":"final record"}')
    reader.detach()
    reader.detach()
    assert.deepEqual(events, ['final record'])
    assert.equal(reader.stats.events, 1)
  })

  it('skips oversized lines and resumes at the next record', () => {
    const events: string[] = []
    const errors: string[] = []
    const reader = createNdjsonReader((event) => events.push(event.message), (error) => errors.push(error))
    reader.write(`${'x'.repeat(1_048_577)}\n{"message":"after oversized input"}\n`)
    reader.end()
    assert.deepEqual(events, ['after oversized input'])
    assert.equal(errors.length, 1)
    assert.match(errors[0], /exceeds/i)
  })

  it('rejects non-object JSON records', () => {
    assert.throws(() => normalizeLogRecord(['not', 'an', 'object']), /object/i)
  })
})
