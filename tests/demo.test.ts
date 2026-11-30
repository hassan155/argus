import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { makeDemoEvent } from '../src/server/demo.ts'

const fixedDate = new Date('2025-01-02T03:04:05.000Z')

describe('demo event generation', () => {
  it('cycles through the built-in severity scenarios', () => {
    const severities = Array.from({ length: 12 }, (_, index) => makeDemoEvent(index + 1, fixedDate).severity)
    assert.deepEqual(severities, ['INFO', 'HTTP', 'INFO', 'WARN', 'HTTP', 'ERROR', 'HTTP', 'DEBUG', 'HTTP', 'WARN', 'HTTP', 'INFO'])
    assert.equal(makeDemoEvent(13, fixedDate).severity, 'INFO')
  })

  it('generates valid timestamp and request metadata for HTTP scenarios', () => {
    const event = makeDemoEvent(2, fixedDate)
    assert.equal(event.timestamp, fixedDate.toISOString())
    assert.equal(event.severity, 'HTTP')
    assert.equal(event.method, 'GET')
    assert.equal(event.path, '/api/v1/health')
    assert.equal(event.status, 200)
    assert.equal(event.latencyMs, 8)
    assert.ok(event.requestId?.startsWith('req_'))
    assert.deepEqual(event.details?.response, {
      headers: { 'content-type': 'application/json', 'x-powered-by': 'argus-demo' },
      body: { ok: true },
    })
  })

  it('leaves request-only fields unset for a non-HTTP scenario', () => {
    const event = makeDemoEvent(1, fixedDate)
    assert.equal(event.method, undefined)
    assert.equal(event.path, undefined)
    assert.equal(event.status, undefined)
    assert.equal(event.latencyMs, undefined)
    assert.equal(event.requestId, undefined)
    assert.equal(event.details, undefined)
  })
})
