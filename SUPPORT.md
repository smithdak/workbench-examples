# Support & Troubleshooting

Need help running, verifying, or customizing one of the `workbench-examples` apps? Start with the walkthrough and common fixes below before opening a question.

---

## Documentation First

- **[Getting Started Walkthrough](docs/GETTING_STARTED.md)** — Install, `npm run verify`, REST/SSE `curl` commands, and SQLite inspection
- **[Architectural Comparison](docs/COMPARISON.md)** — How `default-blueprint`, `incident-response`, and `release-train` differ
- **[Core Workbench Repository](https://github.com/smithdak/workbench)** — Blank starter template and core architecture documentation

---

## Common Issues & Fixes

### 1. `node:sqlite` Cannot Be Found or `engines` Warning
- **Cause:** Node.js version is older than `22.18.0`.
- **Fix:** Check `node -v` and upgrade to **Node.js `>=22.18.0`**, which ships built-in `node:sqlite` (`DatabaseSync`) and `--env-file-if-exists` without any native addons.

### 2. `EADDRINUSE` Port Conflict (`4100`, `4101`, or `4102`)
- **Cause:** Another Board server or local process is already listening on the default port (`4100` for `default-blueprint`, `4101` for `incident-response`, `4102` for `release-train`).
- **Fix:** Override `PORT` (or `HOST`) at launch time or in `.env`:
  ```bash
  PORT=4201 npm run serve:incident
  ```
  ```powershell
  $env:PORT=4201; npm run serve:incident
  ```

### 3. `ERR_MODULE_NOT_FOUND` When Running `board:serve`
- **Cause:** `dist/` has not been compiled yet after cloning or cleaning.
- **Fix:** Use `npm run serve:<default|incident|release>` from the root or `npm run board:start` inside any example directory, both of which compile TypeScript (`npm run build`) before starting the server.

### 4. Resetting Local `.workbench/` SQLite State
- **Cause:** Previous demo threads or tasks remain persisted in `.workbench/board.sqlite` inside an example directory.
- **Fix:** Stop the running Board server (`Ctrl+C`), remove the `.workbench/` directory inside that example (`rm -rf examples/<name>/.workbench`), or run ephemerally in memory:
  ```bash
  WORKBENCH_STORAGE=memory npm run serve:default
  ```

### 5. `npm run check:self-owned` Fails After Editing an Example
- **Cause:** A file inside `examples/<name>/` imported a module outside its own directory or introduced a forbidden vendor reference.
- **Fix:** Keep every example strictly self-contained (zero relative imports escaping `examples/<name>/`, zero cross-workspace imports) and re-run `npm run check:self-owned`.

---

## Asking Questions or Reporting Bugs

- Ask usage or customization questions via the **[Question issue form](https://github.com/smithdak/workbench-examples/issues/new?template=question.yml)**
- Report reproducible defects via the **[Bug Report issue form](https://github.com/smithdak/workbench-examples/issues/new?template=bug_report.yml)**
- For security vulnerabilities, see **[SECURITY.md](SECURITY.md)** (do not file public issues)
