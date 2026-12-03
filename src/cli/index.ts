#!/usr/bin/env node
import { startServer } from '../server/server.ts'
import { cliUsage, parseCliArgs } from './options.ts'

try {
  const options = parseCliArgs(process.argv.slice(2))
  startServer({
    demo: options.mode === 'demo',
    stdin: options.mode === 'stdin',
    tailPath: options.mode === 'tail' ? options.filePath : undefined,
    open: options.open,
  })
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  console.error(cliUsage)
  process.exitCode = 2
}
