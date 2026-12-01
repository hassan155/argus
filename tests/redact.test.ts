import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { redactSensitive } from '../src/server/redact.ts'

describe('sensitive-field redaction', () => {
  it('redacts sensitive keys recursively and preserves safe values', () => {
    const input = {
      message: 'login request',
      headers: { Authorization: 'Bearer abc', 'x-api-key': 'key-123', accept: 'application/json' },
      nested: [{ password: 'swordfish', count: 2 }],
    }
    assert.deepEqual(redactSensitive(input), {
      message: 'login request',
      headers: { Authorization: '[REDACTED]', 'x-api-key': '[REDACTED]', accept: 'application/json' },
      nested: [{ password: '[REDACTED]', count: 2 }],
    })
    assert.equal(input.headers.Authorization, 'Bearer abc')
  })

  it('does not change primitives, nulls, or empty objects', () => {
    assert.equal(redactSensitive('safe'), 'safe')
    assert.equal(redactSensitive(null), null)
    assert.deepEqual(redactSensitive({}), {})
  })
})
