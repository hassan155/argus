import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { describe, it } from 'node:test'
import { attachStdin, startServer } from '../src/server/server.ts'
import type { LogEvent, StreamSnapshot } from '../src/server/event-types.ts'

describe('local event server', () => {
  it('streams redacted stdin events over a real SSE connection', async (context) => {
    process.env.ARGUS_PORT = '0'
    const input = new PassThrough()
    const server = startServer({ stdin: false, open: false })
    context.after(() => {
      server.close()
      delete process.env.ARGUS_PORT
    })
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve)
      server.once('error', reject)
    })
    const address = server.address()
    assert.ok(address && typeof address === 'object')

    const controller = new AbortController()
    const response = await fetch(`http://127.0.0.1:${address.port}/api/events`, {
      headers: { accept: 'text/event-stream' },
      signal: controller.signal,
    })
    assert.equal(response.status, 200)
    assert.ok(response.body)
    context.after(() => controller.abort())

    const detach = attachStdin(input)
    context.after(detach)
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let received = ''
    const secret = ['sword', 'fish'].join('')

    try {
      while (!received.includes('event: snapshot')) {
        const { done, value } = await reader.read()
        assert.equal(done, false)
        received += decoder.decode(value, { stream: true })
      }
      const snapshotText = received.split('event: snapshot\ndata: ')[1]?.split('\n\n')[0]
      assert.ok(snapshotText)
      assert.equal((JSON.parse(snapshotText) as StreamSnapshot).events.length, 0)

      input.end(`{"message":"ready","password":"${secret}"}\n`)
      while (!received.includes('event: log')) {
        const { done, value } = await reader.read()
        assert.equal(done, false)
        received += decoder.decode(value, { stream: true })
      }
      const eventText = received.split('event: log\ndata: ')[1]?.split('\n\n')[0]
      assert.ok(eventText)
      const event = JSON.parse(eventText) as LogEvent
      assert.equal(event.message, 'ready')
      assert.equal(event.details?.password, '[REDACTED]')
      assert.equal(received.includes(secret), false)
    } finally {
      await reader.cancel().catch(() => undefined)
    }
  })
})
