import { useState } from 'react'
import { onboardingSample, onboardingStatus } from './onboarding'

type OnboardingProps = {
  connected: boolean
}

export default function Onboarding({ connected }: OnboardingProps) {
  const [copied, setCopied] = useState(false)

  async function copySample() {
    await navigator.clipboard.writeText(onboardingSample)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <section className="onboarding" aria-labelledby="onboarding-title">
      <div className="onboarding-heading">
        <span className={`live-dot ${connected ? '' : 'offline'}`} />
        <div>
          <div className="eyebrow">{onboardingStatus(connected)}</div>
          <h2 id="onboarding-title">See your first events in Argus</h2>
          <p>Choose a quick demo or stream newline-delimited JSON from your app.</p>
        </div>
      </div>
      <div className="onboarding-options">
        <article>
          <span className="onboarding-step">01 · QUICK TOUR</span>
          <h3>Explore sample events</h3>
          <p>Start the built-in local demo to see the dashboard in action.</p>
          <code>npm run demo</code>
        </article>
        <article>
          <span className="onboarding-step">02 · YOUR LOGS</span>
          <h3>Stream your own data</h3>
          <p>Pipe one JSON event per line, or follow a growing log file.</p>
          <code>cat app.ndjson | npm run stdin</code>
          <code>npm run tail -- app.ndjson</code>
          <div className="sample-line"><code>{onboardingSample}</code><button type="button" className="copy-button" onClick={copySample}>{copied ? 'Copied' : 'Copy sample'}</button></div>
        </article>
      </div>
      <p className="onboarding-note">Argus runs locally. Key-based redaction catches common secret fields, but review logs before sharing them.</p>
    </section>
  )
}
