#!/usr/bin/env node
import { startServer } from '../server/server.ts'

const args = new Set(process.argv.slice(2))
const stdinMode = args.has('--stdin')
const demoMode = args.has('--demo')
if (!stdinMode && !demoMode) {
  console.error('Choose a mode: npm run demo or node --experimental-strip-types src/cli/index.ts --stdin')
  process.exitCode = 2
} else {
  startServer({ demo: demoMode, stdin: stdinMode, open: !args.has('--no-open') })
}
