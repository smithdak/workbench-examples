# Security Policy

## Supported Versions

Security fixes and verification updates are applied to the `main` branch (`1.x` series) across all three standalone examples (`default-blueprint`, `incident-response`, `release-train`).

| Version / Branch | Supported |
| --- | --- |
| `main` (`1.x`) | Yes |
| Older snapshots | No |

---

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues.**

Report suspected vulnerabilities privately using GitHub Security Advisories:

- **[Open a Private Security Advisory](https://github.com/smithdak/workbench-examples/security/advisories/new)**

If your report also affects the core starter template, please note that in the advisory or submit to [`smithdak/workbench`](https://github.com/smithdak/workbench/security/advisories/new).

Please include:

- Affected example (`default-blueprint`, `incident-response`, `release-train`, or root scripts)
- Steps to reproduce or a minimal proof-of-concept
- Potential impact (e.g., local HTTP handler, SQLite store, Web Board UI, or verification pipeline)

You should receive an acknowledgment within **72 hours** and status updates as a fix is validated against `npm run verify`.

---

## Local-First Threat Model Notes

Each example in `workbench-examples` is designed as a **local-first, zero-runtime-dependency** reference application:

- **Loopback binding by default:** All three Board HTTP + SSE servers bind to `127.0.0.1` (`HOST=127.0.0.1`) unless explicitly overridden via `HOST` or `start*BoardServer({ host })`. They do not implement multi-tenant authentication or TLS termination; place a reverse proxy with authentication in front of any non-loopback deployment.
- **Safe DOM rendering:** The self-contained Web Board UIs (`src/board/ui.ts`) construct elements with `document.createElement` and `textContent` rather than injecting untrusted HTML strings.
- **Zero external runtime dependencies:** Production builds require no third-party npm packages, minimizing supply-chain exposure (`node:http`, `node:sqlite`, `node:crypto`).
- **Static SVG hygiene:** Documentation assets under `assets/` contain pure inline SVG primitives with zero `<style>`, `<script>`, `<foreignObject>`, event handlers, or external network requests.
