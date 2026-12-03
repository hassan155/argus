import assert from 'node:assert/strict'
import test from 'node:test'
import { createEventExport, initialEventStream, rateHistory, reduceEventStream } from '../src/dashboard-utils.ts'
import { normalizeLogRecord } from '../src/server/ingest.ts'

function event(message: string, timestamp = '2026-01-01T00:00:00.000Z') {
  return normalizeLogRecord({ timestamp, message })
}

test('stream reducer keeps live events ordered and bounded', () => {
  let state = initialEventStream
  for (const message of ['one', 'two', 'three']) {
    state = reduceEventStream(state, { type: 'log', event: event(message) }, 2)
  }
  assert.deepEqual(state.events.map((item) => item.message), ['two', 'three'])
  assert.deepEqual(state.pending, [])
})

test('paused events preserve their order and report overflow', () => {
  let state = reduceEventStream(initialEventStream, { type: 'log', event: event('visible') })
  state = reduceEventStream(state, { type: 'setPaused', paused: true })
  state = reduceEventStream(state, { type: 'log', event: event('pending one') }, 1)
  state = reduceEventStream(state, { type: 'log', event: event('pending two') }, 1)
  assert.equal(state.events[0].message, 'visible')
  assert.equal(state.pending[0].message, 'pending two')
  assert.equal(state.dropped, 1)
  state = reduceEventStream(state, { type: 'setPaused', paused: false }, 2)
  assert.deepEqual(state.events.map((item) => item.message), ['visible', 'pending two'])
  assert.equal(state.pending.length, 0)
  assert.equal(state.dropped, 1)
  assert.equal(state.paused, false)
})

test('snapshots replace the displayed window and clear resets stream state', () => {
  const state = reduceEventStream(initialEventStream, {
    type: 'snapshot', snapshot: { events: [event('one'), event('two')], clients: 1, uptime: 0 },
  }, 1)
  assert.deepEqual(state.events.map((item) => item.message), ['two'])
  assert.deepEqual(reduceEventStream(state, { type: 'clear' }), initialEventStream)
})

test('paused snapshots keep buffered events and cumulative overflow count', () => {
  let state = reduceEventStream(initialEventStream, { type: 'setPaused', paused: true })
  state = reduceEventStream(state, { type: 'log', event: event('pending') }, 0)
  state = reduceEventStream(state, {
    type: 'snapshot', snapshot: { events: [event('snapshot')], connectedAt: new Date().toISOString() },
  }, 1)
  assert.deepEqual(state.events.map((item) => item.message), ['snapshot'])
  assert.equal(state.pending.length, 0)
  assert.equal(state.dropped, 1)
  state = reduceEventStream(state, { type: 'setPaused', paused: false }, 1)
  assert.deepEqual(state.events.map((item) => item.message), ['snapshot'])
  assert.equal(state.dropped, 1)
})

test('rate history reports actual events in chronological fixed buckets', () => {
  const now = Date.parse('2026-01-01T00:00:10.000Z')
  const events = [
    event('previous second', new Date(now - 2_000).toISOString()),
    event('current second', new Date(now - 1_000).toISOString()),
    event('current second again', new Date(now - 500).toISOString()),
  ]
  assert.deepEqual(rateHistory(events, now, 2), [1, 2])
  assert.deepEqual(rateHistory(events, now, 0), [])
})

test('JSON export preserves active filters and includes a sharing reminder', () => {
  const exported = JSON.parse(createEventExport([event('example')], 'ERROR', 'database'))
  assert.equal(exported.application, 'Argus')
  assert.deepEqual(exported.filters, { severity: 'ERROR', query: 'database' })
  assert.equal(exported.events[0].message, 'example')
  assert.match(exported.privacy, /Review downloaded logs before sharing/)
  assert.ok(!Number.isNaN(Date.parse(exported.exportedAt)))
})
