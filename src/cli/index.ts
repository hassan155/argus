#!/usr/bin/env node
import { startServer } from '../server/server.ts'

const args = new Set(process.argv.slice(2))
if (!args.has('--demo')) {
  console.error('Milestone 1 currently supports demo mode. Run: npm run demo')
  process.exitCode = 2
} else {
  startServer({ demo: true, open: !args.has('--no-open') })
}
