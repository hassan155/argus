import assert from 'node:assert/strict'
import { appendFile, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { tailNdjsonFile } from '../src/server/tail.ts'
import type { LogEvent } from '../src/server/event-types.ts'

async function waitFor(condition: () => boolean) {
  const deadline = Date.now() + 2_000
  while (!condition()) {
    assert.ok(Date.now() < deadline, 'Timed out waiting for file events')
    await delay(10)
  }
}

describe('NDJSON file tailing', () => {
  it('reads existing and split appended records with redaction', async (context) => {
    const directory = await mkdtemp(join(tmpdir(), 'argus-tail-'))
    const filePath = join(directory, 'app.ndjson')
    context.after(() => rm(directory, { recursive: true, force: true }))
    const secret = ['sword', 'fish'].join('')
    await writeFile(filePath, `{"message":"first","password":"${secret}"}\n{"message":"spl`)
    const events: LogEvent[] = []
    const tailer = tailNdjsonFile(filePath, (event) => events.push(event), { intervalMs: 10 })
    context.after(() => tailer.close())
    await waitFor(() => events.length === 1)
    await appendFile(filePath, `it","token":"${secret}"}\n`)
    await waitFor(() => events.length === 2)
    assert.deepEqual(events.map((event) => event.message), ['first', 'split'])
    assert.equal(events[0].details?.password, '[REDACTED]')
    assert.equal(events[1].details?.token, '[REDACTED]')
    assert.equal(events[0].source, 'file:app.ndjson')
    assert.equal(JSON.stringify(events).includes(secret), false)
  })

  it('starts over after rotation and truncation', async (context) => {
    const directory = await mkdtemp(join(tmpdir(), 'argus-tail-'))
    const filePath = join(directory, 'rotate.ndjson')
    context.after(() => rm(directory, { recursive: true, force: true }))
    await writeFile(filePath, '{"message":"before rotation with a longer record"}\n')
    const events: LogEvent[] = []
    const tailer = tailNdjsonFile(filePath, (event) => events.push(event), { intervalMs: 10 })
    context.after(() => tailer.close())
    await waitFor(() => events.length === 1)
    await rename(filePath, `${filePath}.1`)
    await writeFile(filePath, '{"message":"after rotation"}\n')
    await waitFor(() => events.length === 2)
    await writeFile(filePath, '{"message":"short"}\n')
    await waitFor(() => events.length === 3)
    assert.deepEqual(events.map((event) => event.message), ['before rotation with a longer record', 'after rotation', 'short'])
    assert.equal(tailer.stats.truncations, 2)
  })

  it('waits for a missing file and stops following after close', async (context) => {
    const directory = await mkdtemp(join(tmpdir(), 'argus-tail-'))
    const filePath = join(directory, 'later.ndjson')
    context.after(() => rm(directory, { recursive: true, force: true }))
    const events: LogEvent[] = []
    const tailer = tailNdjsonFile(filePath, (event) => events.push(event), { intervalMs: 10 })
    await delay(30)
    assert.equal(events.length, 0)
    await writeFile(filePath, '{"message":"appeared"}\n')
    await waitFor(() => events.length === 1)
    await tailer.close()
    await appendFile(filePath, '{"message":"after close"}\n')
    await delay(40)
    assert.deepEqual(events.map((event) => event.message), ['appeared'])
  })

  it('flushes a final unterminated record when closed', async (context) => {
    const directory = await mkdtemp(join(tmpdir(), 'argus-tail-'))
    const filePath = join(directory, 'final.ndjson')
    context.after(() => rm(directory, { recursive: true, force: true }))
    await writeFile(filePath, '{"message":"final line"}')
    const events: LogEvent[] = []
    const tailer = tailNdjsonFile(filePath, (event) => events.push(event), { intervalMs: 10 })
    await delay(30)
    assert.equal(events.length, 0)
    await tailer.close()
    assert.deepEqual(events.map((event) => event.message), ['final line'])
  })

  it('reports malformed and oversized records without stopping later input', async (context) => {
    const directory = await mkdtemp(join(tmpdir(), 'argus-tail-'))
    const filePath = join(directory, 'invalid.ndjson')
    context.after(() => rm(directory, { recursive: true, force: true }))
    const events: LogEvent[] = []
    const diagnostics: string[] = []
    const tailer = tailNdjsonFile(filePath, (event) => events.push(event), {
      intervalMs: 10,
      maxLineLength: 80,
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic.message),
    })
    context.after(() => tailer.close())
    await appendFile(filePath, '{bad json}\n')
    await appendFile(filePath, `{"message":"${'x'.repeat(100)}"}\n`)
    await appendFile(filePath, '{"message":"recovered"}\n')
    await waitFor(() => events.length === 1)
    assert.equal(events[0].message, 'recovered')
    assert.equal(tailer.stats.malformedLines, 1)
    assert.equal(tailer.stats.skippedLines, 1)
    assert.ok(diagnostics.some((message) => message.includes('invalid log line')))
    assert.ok(diagnostics.some((message) => message.includes('maximum size')))
  })
})
