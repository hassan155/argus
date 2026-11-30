# Argus

**All-seeing local log & HTTP traffic inspector**

Argus is an early-stage, local-only event stream demo for exploring application and HTTP-style events in a browser dashboard. It runs on your machine, keeps a bounded in-memory event history, and streams updates to the UI over Server-Sent Events.

> **Project status:** early development. The current CLI supports demo mode only. Stdin capture, file tailing, reverse proxy capture, pluggable parsers, request replay, and production npm packaging are not implemented yet. The three current tests cover demo event generation only.

## What works today

- Local demo server and responsive event-stream dashboard.
- Live demo events, with INFO, WARN, ERROR, DEBUG, and HTTP examples.
- In-memory event history capped at 2,000 entries.
- SSE stream at `/api/events` and health endpoint at `/api/health`.
- Event search, severity filters, pause/resume, export, and light/dark themes in the dashboard.
- No cloud service or external database is required at runtime.

The server binds to `127.0.0.1` and defaults to port `4321`. Override the port with `ARGUS_PORT`.

## Run locally

Requirements: Node.js 22.6+ (the CLI uses Node's built-in TypeScript type stripping) and npm.

```sh
git clone https://github.com/<owner>/argus.git
cd argus
npm install
npm run demo
```

The demo command builds the dashboard, starts the local server, and opens the browser. Visit [http://127.0.0.1:4321](http://127.0.0.1:4321) if it does not open automatically. To use a different port:

```sh
ARGUS_PORT=5000 npm run demo
```

For frontend-only development with Vite hot reload:

```sh
npm run dev
```

The backend demo server is not started by `npm run dev`; use `npm run demo` to exercise the live stream.

## Checks

```sh
npm test
npm run build
npm run lint
```

The current test suite has three Node.js tests for demo event generation. Oxlint currently reports two React warnings; it exits successfully with no lint errors. These checks do not constitute broad integration or security coverage.

## Architecture

```text
┌────────────────────┐       Server-Sent Events       ┌─────────────────────┐
│ Demo event producer│ ─────────────────────────────▶ │ React dashboard     │
│ Node.js HTTP server│ ◀──────── HTTP requests ────── │ search / filters    │
│ in-memory buffer   │       health / static UI       │ event details/export│
└────────────────────┘                                  └─────────────────────┘
          │
          └── 127.0.0.1:4321 (configurable with ARGUS_PORT)
```

The backend and browser app are TypeScript. Server code lives in `src/server/`, the CLI entry point is `src/cli/`, and the Vite/React dashboard is in `src/`. Demo event generation is in `src/server/demo.ts` and its tests are in `tests/`.

## Contributing

Issues and pull requests are welcome. Please describe the behavior you observed, the change you propose, and any verification you ran. Start with the existing scripts above, and keep proposals aligned with the current early-development scope. Please do not include real credentials, private logs, or sensitive request data in issues or test fixtures.

## License

Argus is distributed under the MIT License; see [LICENSE](LICENSE).
