# AGENTS.md — OmniDex Contributor & Agent Guidelines

OmniDex is a lightweight, high-performance BitTorrent DHT crawler, metadata indexer, and Torznab bridge written in Go and embedded SQLite (FTS5).

---

## 1. Context Pointers & Architecture Docs

Consult these authoritative documents when working in corresponding areas:

- [GLOSSARY.md](GLOSSARY.md) — Canonical domain terms (Core Engine, Dense Table, Visual Cards, Focus Ring, Systemd Service Manager, Directory Migrator, Self-Updater).
- [docs/adr/0001-unified-logging-and-crash-capture.md](docs/adr/0001-unified-logging-and-crash-capture.md) — Logging multi-writer, log ring buffer, sanitizer, and runtime panic capture via `debug.SetCrashOutput`.
- [docs/adr/0002-deep-core-coordinator-engine.md](docs/adr/0002-deep-core-coordinator-engine.md) — Core coordinator boundary (`internal/core.Engine`) isolating domain runtime from transport handlers.
- [docs/adr/0003-zero-build-vanilla-ui-architecture.md](docs/adr/0003-zero-build-vanilla-ui-architecture.md) — Zero-build frontend mandate: vanilla JS/CSS embedded via `embed.FS`.
- [.agents/rules/torznab-standards.md](.agents/rules/torznab-standards.md) — Torznab XML compliance (`application/rss+xml`), HTTP download enclosure URLs, and SPA hash deep-linking (`/#<infohash>`).

---

## 2. Environment & Verification

OmniDex compiles cleanly to a single static binary without external C runtime dependencies.

### Build & Test Commands

- **Environment Requirement**: Go 1.22+ and `CGO_ENABLED=0` (pure-Go SQLite via `modernc.org/sqlite`).
- **Run all unit tests**:
  - *PowerShell (Windows)*: `$env:CGO_ENABLED="0"; go test ./...`
  - *Bash (Linux/macOS)*: `CGO_ENABLED=0 go test ./...`
- **Fast compile check**:
  - *PowerShell*: `$env:CGO_ENABLED="0"; go build -o omnidex.exe .`
  - *Bash*: `CGO_ENABLED=0 go build -o omnidex .`
- **Frontend syntax validation**:
  - `node -c web/static/js/app.js`

> [!IMPORTANT]
> **PowerShell Syntax Gotcha**: In PowerShell sessions, do not chain inline environment variable assignments with `&&` (e.g. `$env:VAR="val" && command` fails with `ParserError`). Separate statements using `;` or configure `$env:CGO_ENABLED = "0"` first.

---

## 3. Core Architectural Guardrails

### Zero-Build Frontend (Non-Negotiable)
- All web assets live in `web/static/` and are embedded directly into the Go executable via `//go:embed`.
- Do not introduce `npm`, `package.json`, Node.js build pipelines, Webpack, Vite, or external JS/CSS dependencies.
- Use vanilla ES6+ JavaScript, CSS custom properties, native DOM APIs, and flex/grid layouts.
- Always provide a textarea fallback using `document.execCommand('copy')` for clipboard interactions (`copyTextToClipboard`) to ensure clipboard operations succeed on plain HTTP origins (`http://127.0.0.1:8686/` or LAN IPs).

### Deep Module Seam (`internal/core.Engine`)
- Subsystems (DHT crawler, ingester, scraper, spam filter, metadata deduplication, database) are orchestrated by `internal/core.Engine`.
- Transport layers (`main.go` for HTTP/Torznab routes and `internal/cli` for supervisor commands) talk to `core.Engine` through public lifecycle and operations methods.
- Do not introduce naked cross-subsystem dependencies inside HTTP handlers.

### Torznab / RSS Standards
- Torznab routes must return `application/rss+xml; charset=utf-8`.
- In RSS items, set `<link>` and `<enclosure url="...">` to the HTTP proxy endpoint (`${baseURL}/download/${infoHash}`) and provide `<torznab:attr name="magneturl" value="...">`.
- The `/download/<infohash>` endpoint must 302-redirect automated clients (Sonarr, Radarr, Prowlarr) directly to the magnet link, while returning a browser launcher page for human user agents.

### Process Management CLI (`internal/cli`)
- Daemon supervisor commands (`service install|uninstall|start|stop|status`) manage user-level systemd units on Linux.
- Updater downloads matching GitHub assets with self-replacement and rollback.
- Migrator stops services, triggers SQLite WAL checkpoints, moves directories, and updates service units.

---

## 4. Git & Release Workflow

- **Branching**: Active development happens on `dev`. Merge to `main` only for tagged releases.
- **Commit Messages**: Follow Conventional Commits (`feat:`, `fix:`, `chore:`, `refactor:`, `docs:`).
- **Remote Pushing**: Never push branches or tags to `origin` unless explicitly requested by the user.
- **Releases**: Bumping the version requires updating `const Version` in `main.go`, `CHANGELOG.md`, `README.md`, UI badges in `web/static/index.html` and `web/static/settings.html`, and test assertions in `internal/cli/cli_test.go` and `internal/logger/logger_test.go`.
