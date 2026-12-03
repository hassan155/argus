import { createServer, type ServerResponse } from 'node:http'
import { makeDemoEvent } from './demo.ts'
import { createNdjsonReader } from './ingest.ts'
import { redactSensitive } from './redact.ts'
import { tailNdjsonFile, type LogTailer } from './tail.ts'
import type { LogEvent, StreamSnapshot } from './event-types.js'

const HOST = '127.0.0.1'
const PORT = Number(process.env.ARGUS_PORT ?? 4321)
const MAX_EVENTS = 2_000
const HEARTBEAT_MS = 15_000

const events: LogEvent[] = []
const clients = new Set<ServerResponse>()
let sequence = 0
let demoTimer: NodeJS.Timeout | undefined
let detachStdin: (() => void) | undefined
let activeTailer: LogTailer | undefined

function send(res: ServerResponse, event: string, data: unknown) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

function publish(event: LogEvent) {
  events.push(event)
  if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS)
  for (const client of clients) send(client, 'log', event)
}

export function addEvent(event: LogEvent) {
  publish(redactSensitive(event))
}

export function attachStdin(input: NodeJS.ReadableStream = process.stdin) {
  const reader = createNdjsonReader(addEvent)
  const onData = (chunk: string) => reader.write(chunk)
  const onEnd = () => reader.end()
  const onError = (error: Error) => console.error(`Stdin read error: ${error.message}`)
  input.setEncoding('utf8')
  input.on('data', onData)
  input.on('end', onEnd)
  input.on('error', onError)
  let detached = false
  return () => {
    if (detached) return
    detached = true
    input.off('data', onData)
    input.off('end', onEnd)
    input.off('error', onError)
    reader.detach()
  }
}

function serveUi(pathname: string, res: ServerResponse) {
  const relative = pathname === '/' ? '/index.html' : pathname
  const file = BunlessPath(relative)
  import('node:fs').then(({ createReadStream, existsSync }) => {
    if (!existsSync(file)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found')
      return
    }
    const extension = file.split('.').pop() ?? ''
    const mime: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon' }
    res.writeHead(200, { 'content-type': mime[extension] ?? 'application/octet-stream', 'cache-control': 'no-cache' })
    createReadStream(file).pipe(res)
  })
}

function BunlessPath(pathname: string) {
  const { resolve, sep } = requirePath()
  const root = resolve(process.cwd(), 'dist')
  const target = resolve(root, `.${decodeURIComponent(pathname)}`)
  return target === root || target.startsWith(`${root}${sep}`) ? target : resolve(root, '__invalid__')
}

function requirePath() {
  // Kept as a small function so path normalization is performed for every request.
  return pathModule
}
import * as pathModule from 'node:path'

function startDemo() {
  if (demoTimer) return
  const tick = () => publish(makeDemoEvent(++sequence))
  for (let i = 0; i < 24; i++) tick()
  demoTimer = setInterval(tick, 850)
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://${HOST}:${PORT}`)
  if (url.pathname === '/api/events') {
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    })
    res.flushHeaders()
    send(res, 'snapshot', { events, connectedAt: new Date().toISOString() } satisfies StreamSnapshot)
    clients.add(res)
    req.on('close', () => clients.delete(res))
    const heartbeat = setInterval(() => res.write(': keepalive\n\n'), HEARTBEAT_MS)
    req.on('close', () => clearInterval(heartbeat))
    return
  }
  if (url.pathname === '/api/health') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, events: events.length, tail: activeTailer?.stats }))
    return
  }
  if (req.method === 'GET' || req.method === 'HEAD') {
    serveUi(url.pathname, res)
    return
  }
  res.writeHead(405, { allow: 'GET, HEAD' }).end()
})

export function startServer(options: { demo?: boolean; stdin?: boolean; tailPath?: string; open?: boolean } = {}) {
  const port = Number(process.env.ARGUS_PORT ?? 4321)
  let tailer: LogTailer | undefined
  let tailerClosed: Promise<void> = Promise.resolve()
  server.listen(port, HOST, () => {
    const address = server.address()
    const activePort = address && typeof address === 'object' ? address.port : port
    const url = `http://${HOST}:${activePort}`
    console.log(`Argus listening at ${url}`)
    if (options.demo) startDemo()
    if (options.stdin) detachStdin = attachStdin()
    if (options.tailPath) {
      tailer = tailNdjsonFile(options.tailPath, addEvent)
      activeTailer = tailer
      console.log(`Tailing NDJSON logs from ${options.tailPath}`)
    }
    if (options.open) {
      const { spawn } = requireChildProcess()
      const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open'
      const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url]
      spawn(command, args, { detached: true, stdio: 'ignore' }).unref()
    }
  })
  const stopInputs = () => {
    if (demoTimer) {
      clearInterval(demoTimer)
      demoTimer = undefined
    }
    detachStdin?.()
    detachStdin = undefined
    tailerClosed = tailer?.close() ?? Promise.resolve()
    activeTailer = undefined
  }
  server.once('close', stopInputs)
  const shutdown = () => {
    stopInputs()
    for (const client of clients) client.end()
    void tailerClosed.finally(() => server.close())
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
  return server
}

function requireChildProcess() {
  return childProcess
}
import * as childProcess from 'node:child_process'
