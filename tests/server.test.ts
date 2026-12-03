import assert from 'node:assert/strict'
import { appendFile, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

  it('flushes a final stdin record when input cleanup runs', async (context) => {
    process.env.ARGUS_PORT = '0'
    const server = startServer({ open: false })
    const input = new PassThrough()
    let detach = () => undefined
    context.after(() => {
      detach()
      if (server.listening) server.close()
      delete process.env.ARGUS_PORT
    })
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve)
      server.once('error', reject)
    })
    const address = server.address()
    assert.ok(address && typeof address === 'object')
    const origin = `http://127.0.0.1:${address.port}`
    detach = attachStdin(input)
    input.write('{"message":"final stdin record"}')
    const before = await fetch(`${origin}/api/health`).then((result) => result.json())
    detach()
    detach = () => undefined
    const after = await fetch(`${origin}/api/health`).then((result) => result.json())
    assert.equal(after.events, before.events + 1)
  })

  it('streams redacted appended file records with file diagnostics', async (context) => {
    const directory = await mkdtemp(join(tmpdir(), 'argus-tail-server-'))
    const filePath = join(directory, 'app.ndjson')
    await writeFile(filePath, '')
    process.env.ARGUS_PORT = '0'
    const server = startServer({ tailPath: filePath, open: false })
    context.after(async () => {
      server.close()
      delete process.env.ARGUS_PORT
      await rm(directory, { recursive: true, force: true })
    })
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve)
      server.once('error', reject)
    })
    const address = server.address()
    assert.ok(address && typeof address === 'object')
    const origin = `http://127.0.0.1:${address.port}`
    const controller = new AbortController()
    context.after(() => controller.abort())
    const response = await fetch(`${origin}/api/events`, { signal: controller.signal })
    assert.equal(response.status, 200)
    assert.ok(response.body)
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let received = ''

    try {
      while (!received.includes('event: snapshot')) {
        const { done, value } = await reader.read()
        assert.equal(done, false)
        received += decoder.decode(value, { stream: true })
      }
      const health = await fetch(`${origin}/api/health`).then((result) => result.json())
      assert.deepEqual(health.tail, { events: 0, malformedLines: 0, skippedLines: 0, truncations: 0 })
      const secret = ['sword', 'fish'].join('')
      await appendFile(filePath, `{"message":"tailed","token":"${secret}"}\n`)
      while (!received.includes('event: log')) {
        const { done, value } = await reader.read()
        assert.equal(done, false)
        received += decoder.decode(value, { stream: true })
      }
      const eventText = received.split('event: log\ndata: ')[1]?.split('\n\n')[0]
      assert.ok(eventText)
      const event = JSON.parse(eventText) as LogEvent
      assert.equal(event.message, 'tailed')
      assert.equal(event.source, 'file:app.ndjson')
      assert.equal(event.details?.token, '[' + 'REDACTED]')
      assert.equal(received.includes(secret), false)
      const updated = await fetch(`${origin}/api/health`).then((result) => result.json())
      assert.equal(updated.tail.events, 1)
    } finally {
      await reader.cancel().catch(() => undefined)
    }
  })
})
