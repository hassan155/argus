import { open, stat, type FileHandle } from 'node:fs/promises'
import { basename } from 'node:path'
import type { LogEvent } from './event-types.ts'
import { createNdjsonReader, type IngestOptions } from './ingest.ts'

export interface TailOptions {
  intervalMs?: number
  maxLineLength?: number
  onDiagnostic?: IngestOptions['onDiagnostic']
}

export interface TailStats {
  events: number
  malformedLines: number
  skippedLines: number
  truncations: number
}

export interface LogTailer {
  readonly stats: TailStats
  close: () => Promise<void>
}

export function tailNdjsonFile(
  path: string,
  onEvent: (event: LogEvent) => void,
  options: TailOptions = {},
): LogTailer {
  const intervalMs = options.intervalMs ?? 100
  const stats: TailStats = { events: 0, malformedLines: 0, skippedLines: 0, truncations: 0 }
  let accounted = { events: 0, malformedLines: 0, skippedLines: 0 }
  let reader = createReader()
  let file: FileHandle | undefined
  let identity = ''
  let position = 0
  let stopped = false
  let timer: NodeJS.Timeout | undefined
  let inFlight: Promise<void> | undefined
  let closing: Promise<void> | undefined

  function createReader() {
    return createNdjsonReader(onEvent, undefined, {
      source: `file:${basename(path)}`,
      maxLineLength: options.maxLineLength,
      onDiagnostic: options.onDiagnostic,
    })
  }

  function syncStats() {
    stats.events += reader.stats.events - accounted.events
    stats.malformedLines += reader.stats.malformedLines - accounted.malformedLines
    stats.skippedLines += reader.stats.skippedLines - accounted.skippedLines
    accounted = { ...reader.stats }
  }

  function resetReader() {
    syncStats()
    reader = createReader()
    accounted = { events: 0, malformedLines: 0, skippedLines: 0 }
    position = 0
    stats.truncations += 1
  }

  async function closeFile() {
    const current = file
    file = undefined
    await current?.close()
  }

  async function poll() {
    if (stopped) return
    try {
      const info = await stat(path)
      const nextIdentity = `${info.dev}:${info.ino}`
      if (identity && (identity !== nextIdentity || info.size < position)) {
        await closeFile()
        resetReader()
      }
      identity = nextIdentity
      if (!file) file = await open(path, 'r')
      while (!stopped && position < info.size) {
        const length = Math.min(64 * 1024, info.size - position)
        const buffer = Buffer.alloc(length)
        const { bytesRead } = await file.read(buffer, 0, length, position)
        if (bytesRead === 0) break
        position += bytesRead
        reader.write(buffer.subarray(0, bytesRead))
      }
      syncStats()
    } catch (error) {
      if (!stopped && (error as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.error(`Unable to read log file: ${(error as Error).message}`)
      }
    } finally {
      if (stopped) await closeFile()
    }
  }

  const schedule = () => {
    if (stopped) return
    timer = setTimeout(() => {
      inFlight = poll().finally(() => {
        inFlight = undefined
        schedule()
      })
    }, intervalMs)
  }

  schedule()
  return {
    stats,
    close: () => {
      if (closing) return closing
      stopped = true
      if (timer) clearTimeout(timer)
      closing = (async () => {
        await inFlight
        await closeFile()
        reader.end()
        syncStats()
      })()
      return closing
    },
  }
}
