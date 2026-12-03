import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseCliArgs } from '../src/cli/options.ts'

describe('CLI arguments', () => {
  it('parses file tailing and browser preferences', () => {
    assert.deepEqual(parseCliArgs(['--tail', './logs/app.ndjson', '--no-open']), { mode: 'tail', filePath: './logs/app.ndjson', open: false })
    assert.deepEqual(parseCliArgs(['--tail=app.ndjson']), { mode: 'tail', filePath: 'app.ndjson', open: true })
  })

  it('preserves the existing demo and stdin modes', () => {
    assert.deepEqual(parseCliArgs(['--demo']), { mode: 'demo', open: true })
    assert.deepEqual(parseCliArgs(['--stdin', '--no-open']), { mode: 'stdin', open: false })
  })

  it('rejects missing paths and conflicting input modes', () => {
    assert.throws(() => parseCliArgs(['--tail']), /--tail requires a file path/)
    assert.throws(() => parseCliArgs(['--stdin', '--tail', 'app.ndjson']), /Choose only one input mode/)
    assert.throws(() => parseCliArgs([]), /Choose an input mode/)
  })

  it('rejects unknown arguments', () => {
    assert.throws(() => parseCliArgs(['--demo', '--wat']), /Unknown argument: --wat/)
  })
})
