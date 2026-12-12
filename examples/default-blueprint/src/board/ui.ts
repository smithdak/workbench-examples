export function renderBoardHtml(options?: { title?: string }): string {
  const title = options?.title ?? 'Workbench Board'

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      color-scheme: light dark;

      --bg-canvas-light: #f6f7f9;
      --bg-surface-light: #ffffff;
      --bg-subtle-light: #eef1f5;
      --text-primary-light: #111827;
      --text-secondary-light: #4b5563;
      --border-light: #d1d5db;
      --accent-light: #1d4ed8;
      --accent-hover-light: #1e40af;
      --accent-text-light: #ffffff;
      --ok-bg-light: #ecfdf5;
      --ok-fg-light: #065f46;
      --ok-border-light: #6ee7b7;
      --warn-bg-light: #fffbeb;
      --warn-fg-light: #92400e;
      --warn-border-light: #fcd34d;
      --err-bg-light: #fef2f2;
      --err-fg-light: #991b1b;
      --err-border-light: #fca5a5;

      --bg-canvas-dark: #0e1116;
      --bg-surface-dark: #161b22;
      --bg-subtle-dark: #1f2630;
      --text-primary-dark: #f3f4f6;
      --text-secondary-dark: #9ca3af;
      --border-dark: #30363d;
      --accent-dark: #60a5fa;
      --accent-hover-dark: #93c5fd;
      --accent-text-dark: #0b1220;
      --ok-bg-dark: #062e22;
      --ok-fg-dark: #6ee7b7;
      --ok-border-dark: #059669;
      --warn-bg-dark: #332305;
      --warn-fg-dark: #fcd34d;
      --warn-border-dark: #b45309;
      --err-bg-dark: #3b1114;
      --err-fg-dark: #fca5a5;
      --err-border-dark: #b91c1c;

      --bg-canvas: var(--bg-canvas-light);
      --bg-surface: var(--bg-surface-light);
      --bg-subtle: var(--bg-subtle-light);
      --text-primary: var(--text-primary-light);
      --text-secondary: var(--text-secondary-light);
      --border: var(--border-light);
      --accent: var(--accent-light);
      --accent-hover: var(--accent-hover-light);
      --accent-text: var(--accent-text-light);
      --ok-bg: var(--ok-bg-light);
      --ok-fg: var(--ok-fg-light);
      --ok-border: var(--ok-border-light);
      --warn-bg: var(--warn-bg-light);
      --warn-fg: var(--warn-fg-light);
      --warn-border: var(--warn-border-light);
      --err-bg: var(--err-bg-light);
      --err-fg: var(--err-fg-light);
      --err-border: var(--err-border-light);

      --scrollbar-track: var(--bg-subtle);
      --scrollbar-thumb: #9ca3af;
      --radius: 10px;
      --font-sans: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      --font-mono: ui-monospace, "Cascadia Code", "Fira Code", Menlo, Consolas, monospace;

      @media (prefers-color-scheme: dark) {
        --bg-canvas: var(--bg-canvas-dark);
        --bg-surface: var(--bg-surface-dark);
        --bg-subtle: var(--bg-subtle-dark);
        --text-primary: var(--text-primary-dark);
        --text-secondary: var(--text-secondary-dark);
        --border: var(--border-dark);
        --accent: var(--accent-dark);
        --accent-hover: var(--accent-hover-dark);
        --accent-text: var(--accent-text-dark);
        --ok-bg: var(--ok-bg-dark);
        --ok-fg: var(--ok-fg-dark);
        --ok-border: var(--ok-border-dark);
        --warn-bg: var(--warn-bg-dark);
        --warn-fg: var(--warn-fg-dark);
        --warn-border: var(--warn-border-dark);
        --err-bg: var(--err-bg-dark);
        --err-fg: var(--err-fg-dark);
        --err-border: var(--err-border-dark);
        --scrollbar-thumb: #4b5563;
      }

      @supports (color: light-dark(white, black)) {
        --bg-canvas: light-dark(var(--bg-canvas-light), var(--bg-canvas-dark));
        --bg-surface: light-dark(var(--bg-surface-light), var(--bg-surface-dark));
        --bg-subtle: light-dark(var(--bg-subtle-light), var(--bg-subtle-dark));
        --text-primary: light-dark(var(--text-primary-light), var(--text-primary-dark));
        --text-secondary: light-dark(var(--text-secondary-light), var(--text-secondary-dark));
        --border: light-dark(var(--border-light), var(--border-dark));
        --accent: light-dark(var(--accent-light), var(--accent-dark));
        --accent-hover: light-dark(var(--accent-hover-light), var(--accent-hover-dark));
        --accent-text: light-dark(var(--accent-text-light), var(--accent-text-dark));
        --ok-bg: light-dark(var(--ok-bg-light), var(--ok-bg-dark));
        --ok-fg: light-dark(var(--ok-fg-light), var(--ok-fg-dark));
        --ok-border: light-dark(var(--ok-border-light), var(--ok-border-dark));
        --warn-bg: light-dark(var(--warn-bg-light), var(--warn-bg-dark));
        --warn-fg: light-dark(var(--warn-fg-light), var(--warn-fg-dark));
        --warn-border: light-dark(var(--warn-border-light), var(--warn-border-dark));
        --err-bg: light-dark(var(--err-bg-light), var(--err-bg-dark));
        --err-fg: light-dark(var(--err-fg-light), var(--err-fg-dark));
        --err-border: light-dark(var(--err-border-light), var(--err-border-dark));
      }

      accent-color: var(--accent);
      scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg-canvas);
      color: var(--text-primary);
      font-family: var(--font-sans);
      font-size: 15px;
      line-height: 1.5;
    }

    ::selection {
      background: var(--accent);
      color: var(--accent-text);
    }

    :where(a, button, input, select, textarea, [tabindex]):focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .visually-hidden:where(:not(:focus-within, :active)) {
      position: absolute !important;
      clip-path: inset(50%) !important;
      overflow: hidden !important;
      width: 1px !important;
      height: 1px !important;
      margin: -1px !important;
      padding: 0 !important;
      border: 0 !important;
      white-space: nowrap !important;
    }

    .skip-link:focus {
      position: fixed;
      top: 12px;
      left: 12px;
      z-index: 100;
      padding: 8px 14px;
      border-radius: 6px;
      background: var(--accent);
      color: var(--accent-text);
      font-weight: 600;
      text-decoration: none;
    }

    .app-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 20px;
      background: var(--bg-surface);
      border-bottom: 1px solid var(--border);
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .brand h1 {
      margin: 0;
      font-size: 1.125rem;
      font-weight: 700;
      letter-spacing: -0.02em;
    }

    .header-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }

    .header-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-height: 36px;
      padding: 6px 12px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg-surface);
      color: var(--text-primary);
      font-family: inherit;
      font-size: 0.875rem;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 150ms ease, border-color 150ms ease;
    }

    .btn:hover:not(:disabled) {
      background: var(--bg-subtle);
    }

    .btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .btn-primary {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-text);
    }

    .btn-primary:hover:not(:disabled) {
      background: var(--accent-hover);
      border-color: var(--accent-hover);
    }

    .btn-sm {
      min-height: 30px;
      padding: 4px 10px;
      font-size: 0.8125rem;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--bg-subtle);
      color: var(--text-primary);
      font-size: 0.75rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .badge-ok {
      background: var(--ok-bg);
      color: var(--ok-fg);
      border-color: var(--ok-border);
    }

    .badge-warn {
      background: var(--warn-bg);
      color: var(--warn-fg);
      border-color: var(--warn-border);
    }

    .badge-err {
      background: var(--err-bg);
      color: var(--err-fg);
      border-color: var(--err-border);
    }

    .alert-bar {
      margin: 12px 20px 0;
      padding: 10px 14px;
      border-radius: 8px;
      border: 1px solid var(--err-border);
      background: var(--err-bg);
      color: var(--err-fg);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-size: 0.875rem;
    }

    .alert-bar[hidden] {
      display: none;
    }

    .layout {
      display: grid;
      grid-template-columns: 230px minmax(0, 1fr) 390px;
      gap: 16px;
      padding: 16px 20px 24px;
      align-items: start;
    }

    @media (max-width: 1120px) {
      .layout {
        grid-template-columns: 210px minmax(0, 1fr);
      }
      .inspector-pane {
        grid-column: 1 / -1;
      }
    }

    @media (max-width: 760px) {
      .layout {
        grid-template-columns: 1fr;
        padding: 12px;
      }
    }

    .panel {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 14px;
    }

    .panel h2 {
      margin: 0 0 10px;
      font-size: 0.9375rem;
      font-weight: 700;
      letter-spacing: -0.01em;
    }

    .channel-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .channel-btn {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: 36px;
      padding: 6px 10px;
      border: 1px solid transparent;
      border-radius: 8px;
      background: transparent;
      color: var(--text-primary);
      font-family: inherit;
      font-size: 0.875rem;
      font-weight: 500;
      cursor: pointer;
      text-align: left;
    }

    .channel-btn:hover {
      background: var(--bg-subtle);
    }

    .channel-btn[aria-current="true"] {
      background: var(--bg-subtle);
      border-color: var(--border);
      font-weight: 700;
    }

    .divider {
      height: 1px;
      background: var(--border);
      margin: 14px 0;
      border: 0;
    }

    .proof-box {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 0.8125rem;
      color: var(--text-secondary);
    }

    .proof-box strong {
      color: var(--text-primary);
    }

    .main-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 12px;
    }

    .tab-group {
      display: inline-flex;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 2px;
      background: var(--bg-subtle);
    }

    .tab-btn {
      min-height: 32px;
      padding: 4px 12px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--text-secondary);
      font-family: inherit;
      font-size: 0.875rem;
      font-weight: 600;
      cursor: pointer;
    }

    .tab-btn[aria-selected="true"] {
      background: var(--bg-surface);
      color: var(--text-primary);
    }

    .thread-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .thread-item {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 12px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg-surface);
      color: var(--text-primary);
      text-align: left;
      font-family: inherit;
      cursor: pointer;
    }

    .thread-item:hover {
      background: var(--bg-subtle);
    }

    .thread-item[aria-pressed="true"] {
      border-color: var(--accent);
      background: var(--bg-subtle);
    }

    .thread-item-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }

    .thread-title {
      font-weight: 600;
      font-size: 0.9375rem;
    }

    .thread-meta {
      font-size: 0.75rem;
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
    }

    .badge-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .table-wrap {
      overflow-x: auto;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.8125rem;
    }

    caption {
      text-align: left;
      font-weight: 600;
      margin-bottom: 8px;
      color: var(--text-secondary);
    }

    th, td {
      padding: 8px 10px;
      border-bottom: 1px solid var(--border);
      text-align: left;
      vertical-align: top;
    }

    th {
      color: var(--text-secondary);
      font-weight: 600;
    }

    .inspector-empty {
      padding: 18px 8px;
      color: var(--text-secondary);
      font-size: 0.875rem;
    }

    .stage-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 10px 0;
    }

    .stage-pill {
      padding: 3px 8px;
      border-radius: 6px;
      border: 1px solid var(--border);
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--text-secondary);
    }

    .stage-pill[data-active="true"] {
      border-color: var(--accent);
      background: var(--accent);
      color: var(--accent-text);
    }

    .action-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 10px 0;
    }

    .messages-list {
      list-style: none;
      margin: 10px 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 280px;
      overflow-y: auto;
    }

    .message-card {
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg-canvas);
      font-size: 0.8125rem;
    }

    .message-card-head {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 4px;
      font-weight: 600;
      font-size: 0.75rem;
      color: var(--text-secondary);
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-bottom: 10px;
    }

    .field label {
      font-size: 0.8125rem;
      font-weight: 600;
    }

    .field input[type="text"],
    .field input[type="number"],
    .field select,
    .field textarea {
      width: 100%;
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg-surface);
      color: var(--text-primary);
      font-family: inherit;
      font-size: 0.875rem;
    }

    .check-row {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
      font-size: 0.875rem;
    }

    dialog[open] {
      width: min(500px, calc(100vw - 24px));
      padding: 18px;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--bg-surface);
      color: var(--text-primary);
    }

    dialog:modal {
      overscroll-behavior: contain;
    }

    dialog::backdrop {
      background: rgb(0 0 0 / 0.45);
      overflow: hidden;
      overscroll-behavior: contain;
    }

    .dialog-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
    }

    .dialog-head h1 {
      margin: 0;
      font-size: 1.0625rem;
      font-weight: 700;
    }

    .dialog-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 14px;
    }

    .mono {
      font-family: var(--font-mono);
      font-size: 0.8125rem;
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        transition: none !important;
        animation: none !important;
      }
    }

    @media (forced-colors: active) {
      .panel, .btn, .badge, .thread-item, dialog[open] {
        border: 1px solid CanvasText;
      }
      .btn-primary, .stage-pill[data-active="true"] {
        border: 2px solid Highlight;
      }
    }
  </style>
</head>
<body>
  <a href="#main-heading" class="skip-link visually-hidden">Skip to main content</a>

  <header class="app-header">
    <div class="brand">
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1.5"></rect>
        <rect x="14" y="3" width="7" height="7" rx="1.5"></rect>
        <rect x="3" y="14" width="7" height="7" rx="1.5"></rect>
        <path d="M14 17.5h7"></path>
        <path d="M17.5 14v7"></path>
      </svg>
      <h1 id="main-heading" tabindex="-1">${escapeHtml(title)}</h1>
      <span id="storage-badge" class="badge">Storage: loading</span>
      <span id="sse-badge" class="badge">Stream: connecting</span>
    </div>

    <div class="header-actions">
      <button type="button" id="btn-seed-demo" class="btn">Seed Demo</button>
      <button type="button" id="btn-run-proof" class="btn">Run Proof Check</button>
      <button type="button" id="btn-new-request" class="btn btn-primary">New Request</button>
    </div>
  </header>

  <div id="live-status" class="visually-hidden" aria-live="polite" aria-atomic="true"></div>

  <div id="error-banner" class="alert-bar" role="alert" hidden>
    <span id="error-banner-text"></span>
    <button type="button" id="btn-dismiss-error" class="btn btn-sm">Dismiss</button>
  </div>

  <div class="layout">
    <nav class="panel" aria-label="Board channels">
      <h2>Channels</h2>
      <ul id="channel-list" class="channel-list"></ul>

      <hr class="divider">

      <h2>Proof Engine</h2>
      <div id="proof-summary" class="proof-box">
        <span>No proof run recorded yet.</span>
      </div>

      <hr class="divider">

      <h2>Blueprint Rules</h2>
      <div id="blueprint-summary" class="proof-box">
        <span>Loading blueprint...</span>
      </div>
    </nav>

    <main class="panel">
      <div class="main-toolbar">
        <div class="tab-group" role="tablist" aria-label="Board view">
          <button type="button" id="tab-threads" class="tab-btn" role="tab" aria-selected="true">Threads</button>
          <button type="button" id="tab-tasks" class="tab-btn" role="tab" aria-selected="false">Tasks</button>
        </div>
        <span id="view-count" class="thread-meta">0 items</span>
      </div>

      <div id="threads-view">
        <ul id="thread-list" class="thread-list"></ul>
      </div>

      <div id="tasks-view" class="table-wrap" hidden>
        <table>
          <caption>Leased tasks synchronized with blueprint stages</caption>
          <thead>
            <tr>
              <th scope="col">Task</th>
              <th scope="col">Channel</th>
              <th scope="col">Status</th>
              <th scope="col">Assignee</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody id="tasks-tbody"></tbody>
        </table>
      </div>
    </main>

    <aside class="panel inspector-pane" aria-label="Workflow inspector">
      <h2>Workflow Inspector</h2>
      <div id="inspector-body" class="inspector-empty">
        Select a thread or post a new request to inspect its blueprint stage, gate locks, proof status, and task lease.
      </div>
    </aside>
  </div>

  <dialog id="new-request-dialog" closedby="any" aria-labelledby="new-request-title">
    <div class="dialog-head">
      <h1 id="new-request-title">New Work Request</h1>
      <button type="button" id="btn-close-dialog" class="btn btn-sm">Close</button>
    </div>
    <form id="new-request-form" method="dialog">
      <div class="field">
        <label for="req-title">Title</label>
        <input id="req-title" name="title" type="text" required autofocus placeholder="Add SSE reconnect backoff">
      </div>
      <div class="field">
        <label for="req-kind">Request Kind</label>
        <select id="req-kind" name="kind">
          <option value="feature">feature</option>
          <option value="bug">bug</option>
          <option value="question">question</option>
          <option value="review">review</option>
        </select>
      </div>
      <div class="field">
        <label for="req-body">Details</label>
        <textarea id="req-body" name="body" rows="3" placeholder="Context for coordinator and builder..."></textarea>
      </div>
      <div class="field">
        <label for="req-pr">Existing PR Number (optional)</label>
        <input id="req-pr" name="pr" type="number" min="1" step="1">
      </div>
      <label class="check-row" for="req-needs-spec">
        <input id="req-needs-spec" name="needsSpec" type="checkbox">
        <span>Needs spec approval before implementation</span>
      </label>
      <label class="check-row" for="req-open-scoping">
        <input id="req-open-scoping" name="hasOpenScoping" type="checkbox">
        <span>Start with open scoping gate</span>
      </label>
      <div class="dialog-actions">
        <button type="button" id="btn-cancel-dialog" class="btn">Cancel</button>
        <button type="submit" id="btn-submit-request" class="btn btn-primary" value="submit">Post to Inbox</button>
      </div>
    </form>
  </dialog>

  <script>
    (() => {
      const state = {
        snapshot: null,
        blueprint: null,
        channel: 'all',
        tab: 'threads',
        selectedThreadId: null,
        busy: false,
      };

      const el = {
        storageBadge: document.getElementById('storage-badge'),
        sseBadge: document.getElementById('sse-badge'),
        liveStatus: document.getElementById('live-status'),
        errorBanner: document.getElementById('error-banner'),
        errorBannerText: document.getElementById('error-banner-text'),
        btnDismissError: document.getElementById('btn-dismiss-error'),
        btnSeedDemo: document.getElementById('btn-seed-demo'),
        btnRunProof: document.getElementById('btn-run-proof'),
        btnNewRequest: document.getElementById('btn-new-request'),
        channelList: document.getElementById('channel-list'),
        proofSummary: document.getElementById('proof-summary'),
        blueprintSummary: document.getElementById('blueprint-summary'),
        tabThreads: document.getElementById('tab-threads'),
        tabTasks: document.getElementById('tab-tasks'),
        threadsView: document.getElementById('threads-view'),
        tasksView: document.getElementById('tasks-view'),
        viewCount: document.getElementById('view-count'),
        threadList: document.getElementById('thread-list'),
        tasksTbody: document.getElementById('tasks-tbody'),
        inspectorBody: document.getElementById('inspector-body'),
        dialog: document.getElementById('new-request-dialog'),
        dialogForm: document.getElementById('new-request-form'),
        btnCloseDialog: document.getElementById('btn-close-dialog'),
        btnCancelDialog: document.getElementById('btn-cancel-dialog'),
        reqTitle: document.getElementById('req-title'),
        reqKind: document.getElementById('req-kind'),
        reqBody: document.getElementById('req-body'),
        reqPr: document.getElementById('req-pr'),
        reqNeedsSpec: document.getElementById('req-needs-spec'),
        reqOpenScoping: document.getElementById('req-open-scoping'),
      };

      function announce(text) {
        el.liveStatus.textContent = text;
      }

      function showError(message) {
        el.errorBannerText.textContent = message;
        el.errorBanner.hidden = false;
      }

      function clearError() {
        el.errorBanner.hidden = true;
        el.errorBannerText.textContent = '';
      }

      function makeBadge(text, variant) {
        const span = document.createElement('span');
        span.className = 'badge' + (variant ? ' badge-' + variant : '');
        span.textContent = text;
        return span;
      }

      async function apiFetch(url, options) {
        const res = await fetch(url, {
          headers: { 'content-type': 'application/json' },
          ...options,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.message || data.error || ('HTTP ' + res.status));
        }
        return data;
      }

      async function refreshSnapshot() {
        const data = await apiFetch('/api/snapshot');
        state.snapshot = data.snapshot;
        state.blueprint = data.blueprint;
        if (
          !state.selectedThreadId &&
          state.snapshot.threads.length > 0
        ) {
          state.selectedThreadId = state.snapshot.threads[0].id;
        }
        render();
      }

      function render() {
        const snap = state.snapshot;
        if (!snap) return;

        el.storageBadge.textContent = 'Storage: ' + snap.mode;

        const channels = ['all', ...snap.channels];
        const channelNodes = channels.map((ch) => {
          const li = document.createElement('li');
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'channel-btn';
          btn.setAttribute('aria-current', String(state.channel === ch));
          const count =
            ch === 'all'
              ? snap.threads.length
              : snap.threads.filter((t) => t.channel === ch).length;
          const labelSpan = document.createElement('span');
          labelSpan.textContent = ch === 'all' ? 'All channels' : ch;
          btn.append(labelSpan, makeBadge(String(count)));
          btn.addEventListener('click', () => {
            state.channel = ch;
            render();
          });
          li.append(btn);
          return li;
        });
        el.channelList.replaceChildren(...channelNodes);

        if (snap.latestProof) {
          const p = snap.latestProof;
          const statusBadge = makeBadge(
            p.passed ? 'PASS: All laws held' : 'FAIL: ' + p.failuresCount + ' failures',
            p.passed ? 'ok' : 'err',
          );
          const meta = document.createElement('span');
          meta.textContent =
            'Checks: ' + p.totalChecks + ' (seed ' + p.seed + ')';
          el.proofSummary.replaceChildren(statusBadge, meta);
        } else {
          const empty = document.createElement('span');
          empty.textContent = 'Run Proof Check to verify behavioral laws.';
          el.proofSummary.replaceChildren(empty);
        }

        if (state.blueprint && state.blueprint.validation) {
          const v = state.blueprint.validation;
          const b = makeBadge(
            v.valid ? 'VALID: ' + v.summary.name : 'INVALID',
            v.valid ? 'ok' : 'err',
          );
          const s = document.createElement('span');
          s.textContent =
            v.summary.tracks +
            ' tracks / ' +
            v.summary.stages +
            ' stages / ' +
            v.summary.gates +
            ' gates';
          el.blueprintSummary.replaceChildren(b, s);
        }

        el.tabThreads.setAttribute('aria-selected', String(state.tab === 'threads'));
        el.tabTasks.setAttribute('aria-selected', String(state.tab === 'tasks'));
        el.threadsView.hidden = state.tab !== 'threads';
        el.tasksView.hidden = state.tab !== 'tasks';

        const visibleThreads = snap.threads.filter(
          (t) => state.channel === 'all' || t.channel === state.channel,
        );
        const visibleTasks = snap.tasks.filter(
          (t) => state.channel === 'all' || t.channel === state.channel,
        );

        el.viewCount.textContent =
          state.tab === 'threads'
            ? visibleThreads.length + ' threads'
            : visibleTasks.length + ' tasks';

        renderThreads(visibleThreads);
        renderTasks(visibleTasks);
        renderInspector();
      }

      function renderThreads(threads) {
        if (threads.length === 0) {
          const empty = document.createElement('li');
          empty.className = 'inspector-empty';
          empty.textContent =
            'No threads in this channel yet. Post a new request or click Seed Demo.';
          el.threadList.replaceChildren(empty);
          return;
        }

        const nodes = threads.map((t) => {
          const li = document.createElement('li');
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'thread-item';
          btn.setAttribute('aria-pressed', String(state.selectedThreadId === t.id));

          const head = document.createElement('div');
          head.className = 'thread-item-head';
          const title = document.createElement('span');
          title.className = 'thread-title';
          title.textContent = t.title;
          const ch = document.createElement('span');
          ch.className = 'thread-meta';
          ch.textContent = '#' + t.channel + ' / ' + t.id;
          head.append(title, ch);

          const badges = document.createElement('div');
          badges.className = 'badge-row';
          if (t.labels['workflow.track']) {
            badges.append(makeBadge('track: ' + t.labels['workflow.track']));
          }
          if (t.labels['workflow.stage']) {
            badges.append(
              makeBadge(
                'stage: ' + t.labels['workflow.stage'],
                t.labels['workflow.stage'] === 'end' ? 'ok' : undefined,
              ),
            );
          }
          if (t.labels['workflow.gate']) {
            badges.append(makeBadge('gate: ' + t.labels['workflow.gate'], 'warn'));
          }
          if (t.labels['proof.status']) {
            const ps = t.labels['proof.status'];
            badges.append(
              makeBadge(
                'proof: ' + ps,
                ps === 'passed' ? 'ok' : ps === 'failed' ? 'err' : undefined,
              ),
            );
          }

          btn.append(head, badges);
          btn.addEventListener('click', () => {
            state.selectedThreadId = t.id;
            render();
          });
          li.append(btn);
          return li;
        });

        el.threadList.replaceChildren(...nodes);
      }

      function renderTasks(tasks) {
        if (tasks.length === 0) {
          const tr = document.createElement('tr');
          const td = document.createElement('td');
          td.colSpan = 5;
          td.textContent = 'No tasks in this channel.';
          tr.append(td);
          el.tasksTbody.replaceChildren(tr);
          return;
        }

        const rows = tasks.map((task) => {
          const tr = document.createElement('tr');

          const tdTitle = document.createElement('td');
          tdTitle.textContent = task.title;

          const tdCh = document.createElement('td');
          tdCh.textContent = task.channel;

          const tdStatus = document.createElement('td');
          const variant =
            task.status === 'completed'
              ? 'ok'
              : task.status === 'blocked'
                ? 'warn'
                : task.status === 'failed'
                  ? 'err'
                  : undefined;
          tdStatus.append(makeBadge(task.status, variant));

          const tdAssignee = document.createElement('td');
          tdAssignee.textContent = task.assignee || 'unassigned';

          const tdActions = document.createElement('td');
          const inspectBtn = document.createElement('button');
          inspectBtn.type = 'button';
          inspectBtn.className = 'btn btn-sm';
          inspectBtn.textContent = 'Inspect';
          inspectBtn.addEventListener('click', () => {
            state.selectedThreadId = task.threadId;
            render();
          });
          tdActions.append(inspectBtn);

          tr.append(tdTitle, tdCh, tdStatus, tdAssignee, tdActions);
          return tr;
        });

        el.tasksTbody.replaceChildren(...rows);
      }

      function getAvailableTransitions(labels) {
        const stage = labels['workflow.stage'];
        const gate = labels['workflow.gate'];
        if (!stage || stage === 'end') return [];

        const actions = [];
        if (gate === 'scoping') {
          actions.push({ label: 'Resolve Scoping', event: { type: 'resolve_scoping' }, primary: true });
        } else if (gate === 'approval') {
          actions.push({ label: 'Approve Spec', event: { type: 'approve_spec' }, primary: true });
        } else if (gate === 'handoff') {
          actions.push({ label: 'Human Merge -> End', event: { type: 'human_merge' }, primary: true });
          actions.push({ label: 'Human Close -> End', event: { type: 'human_close' }, primary: false });
        } else if (stage === 'research') {
          actions.push({ label: 'Resolve Research -> End', event: { type: 'resolve_research' }, primary: true });
          actions.push({ label: 'Escalate -> Triage', event: { type: 'escalate_to_work', needsSpec: false }, primary: false });
          actions.push({ label: 'Escalate -> Spec', event: { type: 'escalate_to_work', needsSpec: true }, primary: false });
        } else if (stage === 'triage') {
          actions.push({ label: 'Triage -> Implement', event: { type: 'triage_complete', needsSpec: false }, primary: true });
          actions.push({ label: 'Triage -> Spec', event: { type: 'triage_complete', needsSpec: true }, primary: false });
        } else if (stage === 'spec') {
          actions.push({ label: 'Submit Spec for Approval', event: { type: 'submit_spec' }, primary: true });
        } else if (stage === 'implement') {
          actions.push({
            label: 'Run & Record Proof (0 mutants)',
            event: { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
            primary: false,
            runProofFirst: true,
          });
          actions.push({
            label: 'Finish Implement -> Review',
            event: { type: 'finish_implement', skipReview: false },
            primary: true,
          });
        } else if (stage === 'review') {
          actions.push({
            label: 'Verdict: Approved',
            event: { type: 'review_verdict', reviewVerdict: 'approved' },
            primary: true,
          });
          actions.push({
            label: 'Verdict: Revision Needed',
            event: { type: 'review_verdict', reviewVerdict: 'revision_needed' },
            primary: false,
          });
        }
        return actions;
      }

      function renderInspector() {
        const snap = state.snapshot;
        if (!snap || !state.selectedThreadId) {
          const msg = document.createElement('p');
          msg.className = 'inspector-empty';
          msg.textContent = 'Select a thread to inspect workflow details.';
          el.inspectorBody.replaceChildren(msg);
          return;
        }

        const thread = snap.threads.find((t) => t.id === state.selectedThreadId);
        if (!thread) {
          const msg = document.createElement('p');
          msg.className = 'inspector-empty';
          msg.textContent = 'Selected thread is no longer present.';
          el.inspectorBody.replaceChildren(msg);
          return;
        }

        const frag = document.createDocumentFragment();

        const title = document.createElement('h3');
        title.style.margin = '0 0 4px';
        title.textContent = thread.title;
        frag.append(title);

        const sub = document.createElement('p');
        sub.className = 'thread-meta';
        sub.style.margin = '0 0 8px';
        sub.textContent =
          thread.id + ' in #' + thread.channel + ' by ' + thread.author;
        frag.append(sub);

        if (thread.body) {
          const body = document.createElement('p');
          body.style.margin = '0 0 10px';
          body.style.fontSize = '0.875rem';
          body.textContent = thread.body;
          frag.append(body);
        }

        const track = thread.labels['workflow.track'];
        const currentStage = thread.labels['workflow.stage'];
        if (track && currentStage) {
          const stages =
            track === 'research'
              ? ['research', 'end']
              : ['triage', 'spec', 'implement', 'review', 'end'];
          const strip = document.createElement('div');
          strip.className = 'stage-strip';
          for (const st of stages) {
            const pill = document.createElement('span');
            pill.className = 'stage-pill';
            pill.dataset.active = String(st === currentStage);
            pill.textContent = st;
            strip.append(pill);
          }
          frag.append(strip);
        }

        const stateRow = document.createElement('div');
        stateRow.className = 'badge-row';
        if (thread.labels['workflow.gate']) {
          stateRow.append(
            makeBadge('gate: ' + thread.labels['workflow.gate'], 'warn'),
          );
        }
        if (thread.labels['proof.status']) {
          const ps = thread.labels['proof.status'];
          stateRow.append(
            makeBadge(
              'proof: ' + ps + ' (' + (thread.labels['proof.mutants'] ?? '0') + ' gaps)',
              ps === 'passed' ? 'ok' : ps === 'failed' ? 'err' : undefined,
            ),
          );
        }
        frag.append(stateRow);

        const transitions = getAvailableTransitions(thread.labels);
        if (transitions.length > 0) {
          const grid = document.createElement('div');
          grid.className = 'action-grid';
          for (const act of transitions) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = act.primary ? 'btn btn-sm btn-primary' : 'btn btn-sm';
            btn.textContent = act.label;
            btn.addEventListener('click', async () => {
              clearError();
              try {
                if (act.runProofFirst) {
                  await apiFetch('/api/proofs/run', {
                    method: 'POST',
                    body: JSON.stringify({ threadId: thread.id }),
                  });
                  announce('Proof check passed and recorded on thread.');
                } else {
                  const res = await apiFetch(
                    '/api/threads/' + encodeURIComponent(thread.id) + '/events',
                    {
                      method: 'POST',
                      body: JSON.stringify({ event: act.event, actor: 'ui-user' }),
                    },
                  );
                  if (!res.result.accepted) {
                    showError(
                      'Transition rejected (' +
                        res.result.reason +
                        '): stage=' +
                        res.result.state.stage +
                        ', gate=' +
                        (res.result.state.activeGate ?? 'none'),
                    );
                  } else {
                    announce('Moved thread to stage ' + res.result.state.stage);
                  }
                }
                await refreshSnapshot();
              } catch (err) {
                showError(err.message);
              }
            });
            grid.append(btn);
          }
          frag.append(grid);
        }

        const linkedTask = snap.tasks.find((t) => t.threadId === thread.id);
        if (linkedTask) {
          const hr1 = document.createElement('hr');
          hr1.className = 'divider';
          frag.append(hr1);

          const taskBox = document.createElement('div');
          taskBox.className = 'proof-box';
          const taskHeader = document.createElement('strong');
          taskHeader.textContent =
            'Linked Task: ' + linkedTask.id + ' (' + linkedTask.status + ')';
          taskBox.append(taskHeader);
          if (linkedTask.blockReason) {
            const reason = document.createElement('span');
            reason.textContent =
              'Blocked [' + linkedTask.blockKind + ']: ' + linkedTask.blockReason;
            taskBox.append(reason);
          }
          if (linkedTask.result) {
            const result = document.createElement('span');
            result.textContent = 'Result: ' + linkedTask.result;
            taskBox.append(result);
          }
          frag.append(taskBox);
        }

        const hr2 = document.createElement('hr');
        hr2.className = 'divider';
        frag.append(hr2);

        const msgHeading = document.createElement('h3');
        msgHeading.style.margin = '0 0 6px';
        msgHeading.style.fontSize = '0.875rem';
        msgHeading.textContent = 'Activity Log';
        frag.append(msgHeading);

        const messages = snap.messagesByThread[thread.id] || [];
        const list = document.createElement('ul');
        list.className = 'messages-list';
        for (const m of messages) {
          const li = document.createElement('li');
          li.className = 'message-card';
          const mh = document.createElement('div');
          mh.className = 'message-card-head';
          const auth = document.createElement('span');
          auth.textContent = m.author;
          const time = document.createElement('span');
          time.textContent = m.createdAt.slice(11, 19) + 'Z';
          mh.append(auth, time);
          const body = document.createElement('div');
          body.textContent = m.body;
          li.append(mh, body);
          list.append(li);
        }
        frag.append(list);

        const replyForm = document.createElement('form');
        replyForm.className = 'field';
        const replyLabel = document.createElement('label');
        const replyId = 'reply-input-' + thread.id;
        replyLabel.setAttribute('for', replyId);
        replyLabel.textContent = 'Post Reply';
        const replyInput = document.createElement('input');
        replyInput.id = replyId;
        replyInput.type = 'text';
        replyInput.required = true;
        replyInput.placeholder = 'Add note or decision...';
        const replyBtn = document.createElement('button');
        replyBtn.type = 'submit';
        replyBtn.className = 'btn btn-sm';
        replyBtn.style.alignSelf = 'flex-start';
        replyBtn.style.marginTop = '6px';
        replyBtn.textContent = 'Send Reply';
        replyForm.append(replyLabel, replyInput, replyBtn);
        replyForm.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const text = replyInput.value.trim();
          if (!text) return;
          try {
            await apiFetch(
              '/api/threads/' + encodeURIComponent(thread.id) + '/replies',
              {
                method: 'POST',
                body: JSON.stringify({ author: 'ui-user', body: text }),
              },
            );
            replyInput.value = '';
            announce('Reply posted.');
            await refreshSnapshot();
          } catch (err) {
            showError(err.message);
          }
        });
        frag.append(replyForm);

        el.inspectorBody.replaceChildren(frag);
      }

      // Modal dialog handlers (native <dialog> + closedby fallback)
      if (!('closedBy' in HTMLDialogElement.prototype)) {
        const outside = (e, d) => {
          const r = d.getBoundingClientRect();
          return (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          );
        };
        let pressedOutside = false;
        el.dialog.addEventListener('pointerdown', (e) => {
          pressedOutside = outside(e, el.dialog);
        });
        el.dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && outside(e, el.dialog)) {
            el.dialog.close();
          }
        });
      }

      el.dialog.addEventListener('close', () => {
        el.dialog.returnValue = '';
      });

      el.btnNewRequest.addEventListener('click', () => {
        el.dialogForm.reset();
        el.dialog.showModal();
      });

      el.btnCloseDialog.addEventListener('click', () => el.dialog.close('cancel'));
      el.btnCancelDialog.addEventListener('click', () => el.dialog.close('cancel'));

      el.dialogForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        clearError();
        const title = el.reqTitle.value.trim();
        if (!title) return;

        const labels = {
          'request.kind': el.reqKind.value,
          'request.needs_spec': String(el.reqNeedsSpec.checked),
          'request.has_open_scoping': String(el.reqOpenScoping.checked),
        };
        const prVal = el.reqPr.value.trim();
        if (prVal) {
          labels['request.pr'] = prVal;
        }

        try {
          const res = await apiFetch('/api/threads', {
            method: 'POST',
            body: JSON.stringify({
              channel: 'inbox',
              title,
              body: el.reqBody.value.trim(),
              author: 'ui-user',
              labels,
            }),
          });
          state.selectedThreadId = res.thread.id;
          el.dialog.close('submit');
          announce('Request posted to inbox and routed.');
          await refreshSnapshot();
        } catch (err) {
          showError(err.message);
        }
      });

      el.btnSeedDemo.addEventListener('click', async () => {
        clearError();
        try {
          await apiFetch('/api/demo/seed', { method: 'POST', body: '{}' });
          announce('Seeded demo threads and tasks.');
          await refreshSnapshot();
        } catch (err) {
          showError(err.message);
        }
      });

      el.btnRunProof.addEventListener('click', async () => {
        clearError();
        el.btnRunProof.disabled = true;
        try {
          const payload = state.selectedThreadId
            ? { threadId: state.selectedThreadId }
            : {};
          const res = await apiFetch('/api/proofs/run', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          announce(
            res.report.passed
              ? 'Proof check passed (' + res.report.counts.totalChecks + ' checks).'
              : 'Proof check failed.',
          );
          await refreshSnapshot();
        } catch (err) {
          showError(err.message);
        } finally {
          el.btnRunProof.disabled = false;
        }
      });

      el.btnDismissError.addEventListener('click', clearError);

      el.tabThreads.addEventListener('click', () => {
        state.tab = 'threads';
        render();
      });
      el.tabTasks.addEventListener('click', () => {
        state.tab = 'tasks';
        render();
      });

      function connectEvents() {
        const es = new EventSource('/api/events');
        es.onopen = () => {
          el.sseBadge.textContent = 'Stream: live';
          el.sseBadge.className = 'badge badge-ok';
        };
        es.onmessage = () => {
          void refreshSnapshot();
        };
        es.onerror = () => {
          el.sseBadge.textContent = 'Stream: reconnecting';
          el.sseBadge.className = 'badge badge-warn';
        };
      }

      void refreshSnapshot().catch((err) => showError(err.message));
      connectEvents();
    })();
  </script>
</body>
</html>
`
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
