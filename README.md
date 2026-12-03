# Argus

**All-seeing local log & HTTP traffic inspector**

Argus is an early-stage, local-only event-stream dashboard for exploring application and HTTP-style events in a browser. It runs on your machine, keeps a bounded in-memory event history, and streams updates to the UI over Server-Sent Events (SSE).

> **Project status:** early development. The CLI supports demo events, NDJSON ingestion from stdin, and NDJSON file tailing. Reverse proxy capture, pluggable parsers, request replay, persistent storage, and production npm packaging are not implemented yet.

## What works today

- Local demo server and responsive event-stream dashboard.
- Live demo events with INFO, WARN, ERROR, DEBUG, and HTTP examples.
- NDJSON ingestion from stdin or a tailed file, including recursive sensitive-field redaction.
- File append following, truncation/replacement recovery, and ingestion diagnostics.
- In-memory event history capped at 2,000 entries.
- SSE stream at `/api/events` and health endpoint at `/api/health`.
- Event search, severity filters, pause/resume, filtered JSON export, and light/dark themes.
- No cloud service or external database is required at runtime.

The server binds to `127.0.0.1` and defaults to port `4321`. Override the port with `ARGUS_PORT`.

## Run locally

Requirements: Node.js 22.6+ (the CLI uses Node's built-in TypeScript type stripping) and npm.

```sh
git clone https://github.com/hassan155/argus.git
cd argus
npm install
npm run demo
```

Each CLI command builds the dashboard, starts the local server, and opens the browser. Visit [http://127.0.0.1:4321](http://127.0.0.1:4321) if it does not open automatically. Add `--no-open` after the npm separator to leave the browser closed:

```sh
npm run demo -- --no-open
ARGUS_PORT=5000 npm run demo
```

Choose exactly one input mode for each Argus server: `--demo`, `--stdin`, or `--tail <path>`.

## Stream NDJSON from stdin

Start stdin mode:

```sh
npm run stdin
```

In another terminal, write newline-delimited JSON to that process, or pipe a file directly when starting Argus:

```sh
cat app.ndjson | npm run stdin
```

Try valid, nested-sensitive, and malformed records:

```sh
printf '%s\n' \
  '{"severity":"INFO","source":"my-app","message":"Application ready"}' \
  '{"message":"Nested example","details":{"password":"example-only"}}' \
  '{bad json}' | npm run stdin -- --no-open
```

Each non-empty line must be a JSON object. Argus normalizes common event fields and places unrecognized fields in `details`. Malformed records are reported and skipped without stopping later input. A line longer than 1 MiB is discarded, and ingestion resumes at the next newline. Chunk boundaries and UTF-8 characters split across chunks are handled by the reader. End-of-input and input cleanup flush a final valid record even when it has no trailing newline.

## Follow an NDJSON file

Read the existing file and follow appended records:

```sh
npm run tail -- app.ndjson
```

To choose a port and skip opening a browser:

```sh
ARGUS_PORT=5000 npm run tail -- /absolute/path/app.ndjson --no-open
```

The tailer waits for a missing file to appear, polls for new data, and starts from the beginning after file replacement or truncation. File-derived events use a source such as `file:app.ndjson`. Stop Argus with Ctrl+C; a final unterminated record is flushed during input cleanup.

`/api/health` reports the retained event count. In tail mode, its `tail` object also reports accepted events, malformed lines, skipped oversized lines, and detected truncations or replacements.

## Redaction and sharing

Password, token, secret, authorization, cookie, API/private/access key, and related sensitive field names are matched case-insensitively. Their values are recursively replaced with `[REDACTED]` before an ingested event enters the in-memory history or SSE stream. The same redaction boundary is also applied when an event is published.

This is key-based redaction, not complete log sanitization. Secrets embedded in free-text messages or stored under unrecognized field names may remain visible. Clearing the dashboard only clears browser state; it does not erase the server buffer. Export downloads the currently filtered, retained events without an additional sanitization pass. Always review logs and exports before sharing them, and do not use real credentials in samples or tests.

## Frontend development

For Vite hot reload:

```sh
npm run dev
```

Vite proxies `/api` to `127.0.0.1:$ARGUS_PORT` (port `4321` by default). If no backend responds there, the Vite plugin starts a demo backend automatically. To develop against stdin or file events, start that backend first, then run `npm run dev` in another terminal with the same `ARGUS_PORT`. The standalone `npm run stdin` and `npm run tail -- <path>` commands serve the production build directly and do not need Vite.

## Checks

```sh
npm test
npm run build
npm run lint
```

The Node.js suite covers CLI argument validation, NDJSON normalization, chunk boundaries, malformed and oversized records, UTF-8 decoding, final-record flushing, recursive redaction, real SSE connections, file appends and truncation, dashboard metrics and filtering, bounded pause/resume state, and filtered exports. Oxlint currently reports two existing React purity warnings for `Date.now()` state initialization in `src/App.tsx`; it exits successfully with no lint errors.

These checks do not constitute broad browser, integration, or security coverage. Argus has no authentication and is intended for local use only; do not expose its listener to a shared or public network.

## Architecture

```text
┌──────────────────────────┐   Server-Sent Events   ┌─────────────────────┐
│ Demo / stdin / file input│ ─────────────────────▶ │ React dashboard     │
│ Redact → normalize       │                        │ search / filters    │
│ Node HTTP + memory buffer│ ◀────── HTTP ───────── │ event details/export│
└──────────────────────────┘                        └─────────────────────┘
             │
             └── 127.0.0.1:4321 (configurable with ARGUS_PORT)
```

The backend and browser app are TypeScript. Server code lives in `src/server/`, CLI parsing and startup live in `src/cli/`, and the Vite/React dashboard is in `src/`. The NDJSON reader, redaction, tailing, dashboard state, and metrics utilities are separate modules with focused tests in `tests/`.

## Contributing

Issues and pull requests are welcome. Describe the behavior you observed, the change you propose, and the verification you ran. Keep changes modular and unit-testable, run the checks above, and keep proposals aligned with the current early-development scope. Do not include real credentials, private logs, or sensitive request data in issues or test fixtures.

## License

Argus is distributed under the MIT License; see [LICENSE](LICENSE).
