import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { onboardingSample, onboardingStatus } from '../src/onboarding.ts'

describe('onboarding guidance', () => {
  it('shows connection status that matches the event stream state', () => {
    assert.equal(onboardingStatus(true), 'READY FOR YOUR EVENTS')
    assert.equal(onboardingStatus(false), 'CONNECTING TO LOCAL SERVER')
  })

  it('provides a valid single-line event sample for the copy action', () => {
    const sample = JSON.parse(onboardingSample) as Record<string, unknown>
    assert.equal(sample.severity, 'INFO')
    assert.equal(sample.source, 'my-app')
    assert.equal(sample.message, 'Application is ready')
  })
})
