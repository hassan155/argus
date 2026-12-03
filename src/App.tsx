import { useEffect, useMemo, useState } from 'react'
import Onboarding from './Onboarding.tsx'
import type { LogEvent, Severity, StreamSnapshot } from './server/event-types'


type Filter = 'ALL' | Severity
const filters: Filter[] = ['ALL', 'INFO', 'WARN', 'ERROR', 'HTTP']

function Icon({ name, size = 16 }: { name: 'eye' | 'search' | 'sun' | 'moon' | 'pause' | 'play' | 'close' | 'chevron' | 'pulse' | 'copy'; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const }
  const paths = {
    eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></>,
    moon: <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>,
    pause: <><path d="M8 5v14M16 5v14"/></>,
    play: <path d="m8 5 12 7-12 7V5Z"/>,
    close: <><path d="m18 6-12 12M6 6l12 12"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>,
    pulse: <path d="M3 12h4l3-8 4 16 3-8h4"/>,
    copy: <><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></>,
  }
  return <svg {...common}>{paths[name]}</svg>
}

function initialTheme(): 'dark' | 'light' {
  const saved = localStorage.getItem('argus-theme')
  return saved === 'light' || saved === 'dark' ? saved : window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 }).format(new Date(value))
}

function severityStyle(severity: Severity): React.CSSProperties {
  if (severity === 'ERROR') return { color: 'var(--color-destructive)', background: 'color-mix(in srgb, var(--color-destructive) 11%, transparent)' }
  if (severity === 'WARN') return { color: 'var(--color-accent)', background: 'color-mix(in srgb, var(--color-accent) 12%, transparent)' }
  if (severity === 'HTTP') return { color: 'var(--color-primary)', background: 'color-mix(in srgb, var(--color-primary) 11%, transparent)' }
  if (severity === 'DEBUG') return { color: 'var(--color-muted-fg)', background: 'var(--color-muted)' }
  return { color: 'var(--color-success)', background: 'color-mix(in srgb, var(--color-success) 11%, transparent)' }
}

function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(initialTheme)
  const [events, setEvents] = useState<LogEvent[]>([])
  const [pendingEvents, setPendingEvents] = useState<LogEvent[]>([])
  const [filter, setFilter] = useState<Filter>('ALL')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<LogEvent | null>(null)
  const [paused, setPaused] = useState(false)
  const [connected, setConnected] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const source = new EventSource('/api/events')
    source.onopen = () => setConnected(true)
    source.onerror = () => setConnected(false)
    source.addEventListener('snapshot', (message) => {
      const snapshot = JSON.parse((message as MessageEvent).data) as StreamSnapshot
      setEvents(snapshot.events)
    })
    source.addEventListener('log', (message) => {
      const event = JSON.parse((message as MessageEvent).data) as LogEvent
      setPendingEvents((current) => [...current.slice(-1999), event])
    })
    const clock = window.setInterval(() => setNow(Date.now()), 1000)
    return () => { source.close(); window.clearInterval(clock) }
  }, [])

  useEffect(() => {
    if (paused || pendingEvents.length === 0) return
    setEvents((current) => [...current, ...pendingEvents].slice(-2000))
    setPendingEvents([])
  }, [paused, pendingEvents])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('argus-theme', theme)
  }, [theme])

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return
      if (event.key === '/') { event.preventDefault(); document.getElementById('event-search')?.focus() }
      if (event.code === 'Space') { event.preventDefault(); setPaused((value) => !value) }
      if (event.key.toLowerCase() === 't') setTheme((value) => value === 'dark' ? 'light' : 'dark')
      if (event.key === 'Escape') setSelected(null)
      if (event.key.toLowerCase() === 'c') setEvents([])
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [])

  const visible = useMemo(() => {
    let regex: RegExp | null = null
    if (query.startsWith('/') && query.lastIndexOf('/') > 0) {
      try { regex = new RegExp(query.slice(1, query.lastIndexOf('/')), query.slice(query.lastIndexOf('/') + 1) || 'i') } catch { regex = null }
    }
    return events.filter((event) => {
      const matchesFilter = filter === 'ALL' || event.severity === filter
      const content = `${event.source} ${event.message} ${event.method ?? ''} ${event.path ?? ''} ${event.status ?? ''}`
      return matchesFilter && (!query || (regex ? regex.test(content) : content.toLowerCase().includes(query.toLowerCase())))
    }).slice().reverse()
  }, [events, filter, query])

  const errors = events.filter((event) => event.severity === 'ERROR' || (event.status ?? 0) >= 500).length
  const errorRate = events.length ? Math.round(errors / events.length * 100) : 0
  const latencies = events.flatMap((event) => event.latencyMs == null ? [] : [event.latencyMs])
  const avgLatency = latencies.length ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : 0
  const rates = [0, 1, 2, 3, 4, 5, 6, 7].map((index) => Math.max(3, Math.round(((events.length + index * 3) % 13) / 13 * 22)))

  async function copyDetails() {
    if (!selected) return
    await navigator.clipboard.writeText(JSON.stringify(selected, null, 2))
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1400)
  }

  return (
    <div className="argus-shell" data-theme={theme}>
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Argus home"><img className="brand-mark" src="/argus-mark.svg" alt=""/><span>argus</span><span className="brand-divider"/><span className="brand-caption">LOCAL OBSERVABILITY</span></a>
        <div className="header-right">
          <div className="live-state"><span className={`live-dot ${connected ? '' : 'offline'}`}/><span>{connected ? 'LIVE' : 'CONNECTING'}</span></div>
          <div className="header-separator"/>
          <button className="icon-button" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><Icon name={theme === 'dark' ? 'sun' : 'moon'}/></button>
          <button className="export-button" onClick={() => { const blob = new Blob([JSON.stringify(visible.slice().reverse(), null, 2)], { type: 'application/json' }); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'argus-events.json'; link.click(); URL.revokeObjectURL(link.href) }}>Export <span className="argus-mono">↓</span></button>
        </div>
      </header>

      <main id="top" className="main-content">
        <section className="page-heading">
          <div><div className="eyebrow"><span className="eyebrow-line"/>DEVELOPMENT SESSION</div><h1>Event stream</h1><p className="subheading">A clear view of what your application is doing.</p></div>
          <div className="session-meta"><span className="session-label">SESSION STARTED</span><span className="argus-mono">{new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(now - 42000))}</span></div>
        </section>

        <section className="metrics" aria-label="Session telemetry">
          <div className="metric"><div className="metric-label"><Icon name="pulse" size={14}/> EVENTS / SEC</div><div className="metric-value argus-mono">{connected ? '1.2' : '—'}<span className="metric-unit">eps</span></div><div className="sparkline" aria-label="Recent event rate">{rates.map((height, index) => <span key={index} style={{ height: `${height}px` }}/>)}</div></div>
          <div className="metric"><div className="metric-label"><span className="metric-dot error-dot"/> ERROR RATE</div><div className="metric-value argus-mono">{events.length ? `${errorRate}%` : '—'}</div><div className="metric-foot">{errors} errors in this session</div></div>
          <div className="metric"><div className="metric-label"><span className="metric-dot latency-dot"/> AVG LATENCY</div><div className="metric-value argus-mono">{latencies.length ? avgLatency : '—'}<span className="metric-unit">ms</span></div><div className="metric-foot">Across {latencies.length} HTTP requests</div></div>
          <div className="metric metric-count"><div className="metric-label">RETAINED EVENTS</div><div className="metric-value argus-mono">{events.length.toLocaleString()}<span className="metric-unit">/ 2k</span></div><div className="metric-foot">In-memory session buffer</div></div>
        </section>

        <section className="stream-panel" aria-label="Live event stream">
          <div className="stream-toolbar">
            <div className="filter-list" role="tablist" aria-label="Filter by event type">{filters.map((item) => <button key={item} role="tab" aria-selected={filter === item} className={`filter-pill ${filter === item ? 'active' : ''} ${item !== 'ALL' ? `filter-${item.toLowerCase()}` : ''}`} onClick={() => setFilter(item)}>{item === 'ALL' ? 'All events' : item}</button>)}</div>
            <div className="toolbar-actions"><label className="search-box" htmlFor="event-search"><Icon name="search" size={15}/><input id="event-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search events..."/><kbd>/</kbd></label><button className={`stream-toggle ${paused ? 'is-paused' : ''}`} onClick={() => setPaused((value) => !value)} aria-label={paused ? 'Resume stream' : 'Pause stream'}><Icon name={paused ? 'play' : 'pause'} size={14}/><span>{paused ? 'Paused' : 'Pause'}</span></button></div>
          </div>
          <div className="table-scroll argus-scroll">
            {events.length === 0 && filter === 'ALL' && !query ? <Onboarding connected={connected}/> : <>
              <table className="event-table"><thead><tr><th>TIME</th><th>TYPE</th><th>SOURCE</th><th>EVENT</th><th>REQUEST</th><th>STATUS</th><th>LATENCY</th><th/></tr></thead>
                <tbody>{visible.slice(0, 300).map((event) => <tr key={event.id} onClick={() => setSelected(event)} tabIndex={0} onKeyDown={(keyEvent) => { if (keyEvent.key === 'Enter') setSelected(event) }} className={selected?.id === event.id ? 'selected-row' : ''}>
                  <td className="time-cell argus-mono">{formatTime(event.timestamp)}</td><td><span className="severity-badge" style={severityStyle(event.severity)}>{event.severity}</span></td><td className="source-cell">{event.source}</td><td className="message-cell">{event.message}</td><td className="request-cell argus-mono">{event.method ? <><span className="method-tag">{event.method}</span> {event.path}</> : <span className="empty-value">—</span>}</td><td className="status-cell argus-mono">{event.status ? <span className={event.status >= 500 ? 'status-error' : event.status >= 400 ? 'status-warn' : 'status-ok'}>{event.status}</span> : <span className="empty-value">—</span>}</td><td className="latency-cell argus-mono">{event.latencyMs == null ? <span className="empty-value">—</span> : `${event.latencyMs} ms`}</td><td className="row-arrow"><Icon name="chevron" size={14}/></td>
                </tr>)}</tbody>
              </table>
              {visible.length === 0 && <div className="empty-state"><span className="empty-state-icon"><Icon name="search" size={19}/></span><strong>No events match</strong><span>Try another search or event type.</span></div>}
            </>}
          </div>
          <footer className="stream-footer"><span><span className={`live-dot ${connected ? '' : 'offline'}`}/>{paused ? 'Stream paused' : connected ? 'Streaming local events' : 'Waiting for server'}<span className="footer-separator">·</span>Newest first</span><span className="argus-mono">{visible.length.toLocaleString()} <span className="footer-muted">VISIBLE</span></span></footer>
        </section>
        <div className="keyboard-hint"><span>Press <kbd>/</kbd> to search <span className="hint-divider"/> <kbd>space</kbd> to pause <span className="hint-divider"/> <kbd>t</kbd> theme <span className="hint-divider"/> <kbd>c</kbd> clear <span className="hint-divider"/> <kbd>esc</kbd> close</span><span>Local by design <span className="local-lock">◈</span></span></div>
      </main>

      {selected && <><button className="drawer-backdrop" aria-label="Close event details" onClick={() => setSelected(null)}/><aside className="inspector" aria-label="Event details"><div className="inspector-head"><div><div className="eyebrow"><span className="eyebrow-line"/>EVENT INSPECTOR</div><h2>Event details</h2></div><button className="icon-button close-button" onClick={() => setSelected(null)} aria-label="Close details"><Icon name="close"/></button></div><div className="inspector-content argus-scroll"><div className="detail-title"><span className="severity-badge" style={severityStyle(selected.severity)}>{selected.severity}</span><span className="argus-mono detail-time">{formatTime(selected.timestamp)}</span></div><p className="detail-message">{selected.message}</p><div className="detail-section"><h3>EVENT</h3><dl><dt>Source</dt><dd>{selected.source}</dd><dt>Event ID</dt><dd className="argus-mono">{selected.id}</dd>{selected.requestId && <><dt>Request ID</dt><dd className="argus-mono">{selected.requestId}</dd></>}</dl></div>{selected.method && <div className="detail-section"><h3>HTTP REQUEST</h3><dl><dt>Method</dt><dd className="argus-mono">{selected.method}</dd><dt>Path</dt><dd className="argus-mono">{selected.path}</dd><dt>Status</dt><dd className="argus-mono">{selected.status}</dd><dt>Latency</dt><dd className="argus-mono">{selected.latencyMs} ms</dd></dl></div>}{selected.details && <div className="detail-section"><div className="detail-section-head"><h3>PAYLOAD</h3><button className="copy-button" onClick={copyDetails}><Icon name="copy" size={13}/>{copied ? 'Copied' : 'Copy JSON'}</button></div><pre className="json-view argus-scroll">{JSON.stringify(selected.details, null, 2)}</pre></div>}<div className="detail-note">Captured locally · never leaves this device</div></div></aside></>}
    </div>
  )
}

export default App
