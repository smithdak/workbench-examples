export function renderReleaseBoardHtml(options?: { title?: string }): string {
  const title = options?.title ?? 'Release Train Workbench'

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
      --bg-canvas: #f6f7f9;
      --bg-surface: #ffffff;
      --bg-subtle: #eef1f5;
      --text-primary: #111827;
      --text-secondary: #4b5563;
      --border: #d1d5db;
      --accent: #0f766e;
      --accent-hover: #115e59;
      --accent-text: #ffffff;
      --ok-bg: #ecfdf5;
      --ok-fg: #065f46;
      --ok-border: #6ee7b7;
      --warn-bg: #fffbeb;
      --warn-fg: #92400e;
      --warn-border: #fcd34d;
      --err-bg: #fef2f2;
      --err-fg: #991b1b;
      --err-border: #fca5a5;
      --font-sans: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;

      @media (prefers-color-scheme: dark) {
        --bg-canvas: #0e1116;
        --bg-surface: #161b22;
        --bg-subtle: #1f2630;
        --text-primary: #f3f4f6;
        --text-secondary: #9ca3af;
        --border: #30363d;
        --accent: #2dd4bf;
        --accent-hover: #5eead4;
        --accent-text: #042f2e;
        --ok-bg: #062e22;
        --ok-fg: #6ee7b7;
        --ok-border: #059669;
        --warn-bg: #332305;
        --warn-fg: #fcd34d;
        --warn-border: #b45309;
        --err-bg: #3b1114;
        --err-fg: #fca5a5;
        --err-border: #b91c1c;
      }

      @supports (color: light-dark(white, black)) {
        --bg-canvas: light-dark(#f6f7f9, #0e1116);
        --bg-surface: light-dark(#ffffff, #161b22);
        --bg-subtle: light-dark(#eef1f5, #1f2630);
        --text-primary: light-dark(#111827, #f3f4f6);
        --text-secondary: light-dark(#4b5563, #9ca3af);
        --border: light-dark(#d1d5db, #30363d);
        --accent: light-dark(#0f766e, #2dd4bf);
        --accent-hover: light-dark(#115e59, #5eead4);
        --accent-text: light-dark(#ffffff, #042f2e);
        --ok-bg: light-dark(#ecfdf5, #062e22);
        --ok-fg: light-dark(#065f46, #6ee7b7);
        --ok-border: light-dark(#6ee7b7, #059669);
        --warn-bg: light-dark(#fffbeb, #332305);
        --warn-fg: light-dark(#92400e, #fcd34d);
        --warn-border: light-dark(#fcd34d, #b45309);
        --err-bg: light-dark(#fef2f2, #3b1114);
        --err-fg: light-dark(#991b1b, #fca5a5);
        --err-border: light-dark(#fca5a5, #b91c1c);
      }

      accent-color: var(--accent);
    }

    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0;
      background: var(--bg-canvas); color: var(--text-primary);
      font-family: var(--font-sans); font-size: 15px; line-height: 1.5;
    }
    :where(a, button, input, select, textarea, [tabindex]):focus-visible {
      outline: 2px solid var(--accent); outline-offset: 2px;
    }
    .visually-hidden:where(:not(:focus-within, :active)) {
      position: absolute !important; clip-path: inset(50%) !important; overflow: hidden !important;
      width: 1px !important; height: 1px !important; margin: -1px !important; padding: 0 !important;
      border: 0 !important; white-space: nowrap !important;
    }
    .skip-link:focus {
      position: fixed; top: 12px; left: 12px; z-index: 100; padding: 8px 14px; border-radius: 6px;
      background: var(--accent); color: var(--accent-text); font-weight: 600; text-decoration: none;
    }
    .app-header {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
      gap: 12px; padding: 12px 20px; background: var(--bg-surface); border-bottom: 1px solid var(--border);
    }
    .brand { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .brand h1 { margin: 0; font-size: 1.125rem; font-weight: 700; letter-spacing: -0.02em; }
    .header-actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center;
      min-height: 36px; padding: 6px 12px; border: 1px solid var(--border); border-radius: 8px;
      background: var(--bg-surface); color: var(--text-primary);
      font-family: inherit; font-size: 0.875rem; font-weight: 500; cursor: pointer;
    }
    .btn:hover:not(:disabled) { background: var(--bg-subtle); }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-primary { background: var(--accent); border-color: var(--accent); color: var(--accent-text); }
    .btn-primary:hover:not(:disabled) { background: var(--accent-hover); border-color: var(--accent-hover); }
    .btn-sm { min-height: 30px; padding: 4px 10px; font-size: 0.8125rem; }
    .badge {
      display: inline-flex; align-items: center; padding: 2px 8px;
      border-radius: 999px; border: 1px solid var(--border);
      background: var(--bg-subtle); color: var(--text-primary);
      font-size: 0.75rem; font-weight: 600; font-variant-numeric: tabular-nums;
    }
    .badge-ok { background: var(--ok-bg); color: var(--ok-fg); border-color: var(--ok-border); }
    .badge-warn { background: var(--warn-bg); color: var(--warn-fg); border-color: var(--warn-border); }
    .badge-err { background: var(--err-bg); color: var(--err-fg); border-color: var(--err-border); }
    .alert-bar {
      margin: 12px 20px 0; padding: 10px 14px; border-radius: 8px;
      border: 1px solid var(--err-border); background: var(--err-bg); color: var(--err-fg);
      display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 0.875rem;
    }
    .alert-bar[hidden] { display: none; }
    .layout {
      display: grid; grid-template-columns: 230px minmax(0, 1fr) 390px;
      gap: 16px; padding: 16px 20px 24px; align-items: start;
    }
    @media (max-width: 1120px) {
      .layout { grid-template-columns: 210px minmax(0, 1fr); }
      .inspector-pane { grid-column: 1 / -1; }
    }
    @media (max-width: 760px) {
      .layout { grid-template-columns: 1fr; padding: 12px; }
    }
    .panel { background: var(--bg-surface); border: 1px solid var(--border); border-radius: 10px; padding: 14px; }
    .panel h2 { margin: 0 0 10px; font-size: 0.9375rem; font-weight: 700; }
    .channel-list, .thread-list, .messages-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .channel-btn {
      width: 100%; display: flex; align-items: center; justify-content: space-between;
      min-height: 36px; padding: 6px 10px; border: 1px solid transparent; border-radius: 8px;
      background: transparent; color: var(--text-primary); font-family: inherit; font-size: 0.875rem; cursor: pointer;
    }
    .channel-btn:hover { background: var(--bg-subtle); }
    .channel-btn[aria-current="true"] { background: var(--bg-subtle); border-color: var(--border); font-weight: 700; }
    .divider { height: 1px; background: var(--border); margin: 14px 0; border: 0; }
    .proof-box { display: flex; flex-direction: column; gap: 6px; font-size: 0.8125rem; color: var(--text-secondary); }
    .main-toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; gap: 10px; }
    .tab-group { display: inline-flex; border: 1px solid var(--border); border-radius: 8px; padding: 2px; background: var(--bg-subtle); }
    .tab-btn { min-height: 32px; padding: 4px 12px; border: 0; border-radius: 6px; background: transparent; color: var(--text-secondary); font-family: inherit; font-weight: 600; cursor: pointer; }
    .tab-btn[aria-selected="true"] { background: var(--bg-surface); color: var(--text-primary); }
    .thread-item {
      width: 100%; display: flex; flex-direction: column; gap: 6px; padding: 12px;
      border: 1px solid var(--border); border-radius: 8px; background: var(--bg-surface);
      color: var(--text-primary); text-align: left; font-family: inherit; cursor: pointer;
    }
    .thread-item:hover { background: var(--bg-subtle); }
    .thread-item[aria-pressed="true"] { border-color: var(--accent); background: var(--bg-subtle); }
    .thread-item-head { display: flex; justify-content: space-between; gap: 8px; }
    .thread-title { font-weight: 600; }
    .thread-meta { font-size: 0.75rem; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
    .badge-row, .stage-strip, .action-grid { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
    .stage-pill { padding: 3px 8px; border-radius: 6px; border: 1px solid var(--border); font-size: 0.75rem; font-weight: 600; color: var(--text-secondary); }
    .stage-pill[data-active="true"] { border-color: var(--accent); background: var(--accent); color: var(--accent-text); }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 0.8125rem; }
    caption { text-align: left; font-weight: 600; margin-bottom: 8px; color: var(--text-secondary); }
    th, td { padding: 8px 10px; border-bottom: 1px solid var(--border); text-align: left; }
    .message-card { padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-canvas); font-size: 0.8125rem; }
    .message-card-head { display: flex; justify-content: space-between; margin-bottom: 4px; font-weight: 600; font-size: 0.75rem; color: var(--text-secondary); }
    .field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; }
    .field label { font-size: 0.8125rem; font-weight: 600; }
    .field input[type="text"], .field select, .field textarea {
      width: 100%; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px;
      background: var(--bg-surface); color: var(--text-primary); font-family: inherit; font-size: 0.875rem;
    }
    .check-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 0.875rem; }
    dialog[open] { width: min(500px, calc(100vw - 24px)); padding: 18px; border: 1px solid var(--border); border-radius: 12px; background: var(--bg-surface); color: var(--text-primary); }
    dialog:modal { overscroll-behavior: contain; }
    dialog::backdrop { background: rgb(0 0 0 / 0.45); overflow: hidden; overscroll-behavior: contain; }
    .dialog-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
    .dialog-head h1 { margin: 0; font-size: 1.0625rem; }
    .dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
    @media (forced-colors: active) {
      .panel, .btn, .badge, .thread-item, dialog[open] { border: 1px solid CanvasText; }
    }
  </style>
</head>
<body>
  <a href="#main-heading" class="skip-link visually-hidden">Skip to main content</a>
  <header class="app-header">
    <div class="brand">
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
        <path d="M5 12h14"></path>
        <path d="M13 6l6 6-6 6"></path>
        <circle cx="5" cy="12" r="2"></circle>
      </svg>
      <h1 id="main-heading" tabindex="-1">${escapeHtml(title)}</h1>
      <span id="storage-badge" class="badge">Storage: loading</span>
      <span id="sse-badge" class="badge">Stream: connecting</span>
    </div>
    <div class="header-actions">
      <button type="button" id="btn-seed-demo" class="btn">Seed Demo</button>
      <button type="button" id="btn-run-proof" class="btn">Run Proof Check</button>
      <button type="button" id="btn-new-release" class="btn btn-primary">New Release</button>
    </div>
  </header>

  <div id="live-status" class="visually-hidden" aria-live="polite" aria-atomic="true"></div>
  <div id="error-banner" class="alert-bar" role="alert" hidden>
    <span id="error-banner-text"></span>
    <button type="button" id="btn-dismiss-error" class="btn btn-sm">Dismiss</button>
  </div>

  <div class="layout">
    <nav class="panel" aria-label="Release channels">
      <h2>Channels</h2>
      <ul id="channel-list" class="channel-list"></ul>
      <hr class="divider">
      <h2>Proof Engine</h2>
      <div id="proof-summary" class="proof-box"><span>No proof run yet.</span></div>
      <hr class="divider">
      <h2>Blueprint Rules</h2>
      <div id="blueprint-summary" class="proof-box"><span>Loading...</span></div>
    </nav>

    <main class="panel">
      <div class="main-toolbar">
        <div class="tab-group" role="tablist" aria-label="Board view">
          <button type="button" id="tab-threads" class="tab-btn" role="tab" aria-selected="true">Threads</button>
          <button type="button" id="tab-tasks" class="tab-btn" role="tab" aria-selected="false">Tasks</button>
        </div>
        <span id="view-count" class="thread-meta">0 items</span>
      </div>
      <div id="threads-view"><ul id="thread-list" class="thread-list"></ul></div>
      <div id="tasks-view" class="table-wrap" hidden>
        <table>
          <caption>Leased rollout tasks</caption>
          <thead>
            <tr>
              <th scope="col">Task</th>
              <th scope="col">Channel</th>
              <th scope="col">Status</th>
              <th scope="col">Assignee</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody id="tasks-tbody"></tbody>
        </table>
      </div>
    </main>

    <aside class="panel inspector-pane" aria-label="Release inspector">
      <h2>Release Inspector</h2>
      <div id="inspector-body" class="thread-meta">Select a release thread to inspect rollout stages, canary health, gates, and proofs.</div>
    </aside>
  </div>

  <dialog id="new-release-dialog" closedby="any" aria-labelledby="new-release-title">
    <div class="dialog-head">
      <h1 id="new-release-title">Create Release Candidate</h1>
      <button type="button" id="btn-close-dialog" class="btn btn-sm">Close</button>
    </div>
    <form id="new-release-form" method="dialog">
      <div class="field">
        <label for="rel-version">Version</label>
        <input id="rel-version" type="text" required autofocus placeholder="v2.4.0">
      </div>
      <div class="field">
        <label for="rel-kind">Release Kind</label>
        <select id="rel-kind">
          <option value="minor">minor (standard train)</option>
          <option value="major">major (standard train + prod signoff)</option>
          <option value="hotfix">hotfix (fast-track with hotfix approval)</option>
        </select>
      </div>
      <div class="field">
        <label for="rel-body">Release Notes</label>
        <textarea id="rel-body" rows="3" placeholder="Highlights and rollback criteria..."></textarea>
      </div>
      <label class="check-row" for="rel-freeze">
        <input id="rel-freeze" type="checkbox">
        <span>Release window is in freeze (requires prod signoff)</span>
      </label>
      <div class="dialog-actions">
        <button type="button" id="btn-cancel-dialog" class="btn">Cancel</button>
        <button type="submit" class="btn btn-primary" value="submit">Cut Release</button>
      </div>
    </form>
  </dialog>

  <script>
    (() => {
      const state = { snapshot: null, blueprint: null, channel: 'all', tab: 'threads', selectedThreadId: null };
      const el = {
        storageBadge: document.getElementById('storage-badge'),
        sseBadge: document.getElementById('sse-badge'),
        liveStatus: document.getElementById('live-status'),
        errorBanner: document.getElementById('error-banner'),
        errorBannerText: document.getElementById('error-banner-text'),
        btnDismissError: document.getElementById('btn-dismiss-error'),
        btnSeedDemo: document.getElementById('btn-seed-demo'),
        btnRunProof: document.getElementById('btn-run-proof'),
        btnNewRelease: document.getElementById('btn-new-release'),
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
        dialog: document.getElementById('new-release-dialog'),
        dialogForm: document.getElementById('new-release-form'),
        btnCloseDialog: document.getElementById('btn-close-dialog'),
        btnCancelDialog: document.getElementById('btn-cancel-dialog'),
        relVersion: document.getElementById('rel-version'),
        relKind: document.getElementById('rel-kind'),
        relBody: document.getElementById('rel-body'),
        relFreeze: document.getElementById('rel-freeze'),
      };

      const makeBadge = (text, variant) => {
        const span = document.createElement('span');
        span.className = 'badge' + (variant ? ' badge-' + variant : '');
        span.textContent = text;
        return span;
      };
      const showError = (msg) => { el.errorBannerText.textContent = msg; el.errorBanner.hidden = false; };
      const clearError = () => { el.errorBanner.hidden = true; el.errorBannerText.textContent = ''; };
      const announce = (msg) => { el.liveStatus.textContent = msg; };

      async function apiFetch(url, options) {
        const res = await fetch(url, { headers: { 'content-type': 'application/json' }, ...options });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || data.error || ('HTTP ' + res.status));
        return data;
      }

      async function refreshSnapshot() {
        const data = await apiFetch('/api/snapshot');
        state.snapshot = data.snapshot;
        state.blueprint = data.blueprint;
        if (!state.selectedThreadId && state.snapshot.threads.length > 0) {
          state.selectedThreadId = state.snapshot.threads[0].id;
        }
        render();
      }

      function getReleaseActions(labels) {
        const track = labels['release.track'];
        const stage = labels['release.stage'];
        const gate = labels['release.gate'];
        if (!stage || stage === 'end') return [];
        if (gate === 'hotfix_approval') return [{ label: 'Approve Hotfix', event: { type: 'approve_hotfix' }, primary: true }];
        if (gate === 'prod_signoff') return [
          { label: 'Approve Prod Signoff', event: { type: 'approve_prod' }, primary: true },
          { label: 'Trigger Rollback', event: { type: 'trigger_rollback' }, primary: false },
        ];
        if (gate === 'rollback_review') return [{ label: 'Confirm Rollback -> End', event: { type: 'confirm_rollback' }, primary: true }];
        if (stage === 'candidate') {
          if (track === 'hotfix') return [
            { label: 'Run & Record Proof', runProof: true, primary: false },
            { label: 'Start Canary', event: { type: 'start_canary' }, primary: true },
          ];
          return [{ label: 'Deploy to Staging', event: { type: 'deploy_staging' }, primary: true }];
        }
        if (stage === 'staging') return [
          { label: 'Run & Record Proof', runProof: true, primary: false },
          { label: 'Start Canary', event: { type: 'start_canary' }, primary: true },
          { label: 'Trigger Rollback', event: { type: 'trigger_rollback' }, primary: false },
        ];
        if (stage === 'canary') return [
          { label: 'Canary Healthy: Yes', event: { type: 'record_canary_health', canaryHealthy: true }, primary: false },
          { label: 'Canary Unhealthy -> Rollback', event: { type: 'record_canary_health', canaryHealthy: false }, primary: false },
          { label: 'Promote to Prod', event: { type: 'promote_to_prod' }, primary: true },
        ];
        if (stage === 'prod') return [
          { label: 'Finalize Release -> End', event: { type: 'finalize_release' }, primary: true },
          { label: 'Trigger Rollback', event: { type: 'trigger_rollback' }, primary: false },
        ];
        return [];
      }

      function render() {
        const snap = state.snapshot;
        if (!snap) return;
        el.storageBadge.textContent = 'Storage: ' + snap.mode;

        const channels = ['all', ...snap.channels];
        el.channelList.replaceChildren(...channels.map((ch) => {
          const li = document.createElement('li');
          const btn = document.createElement('button');
          btn.type = 'button'; btn.className = 'channel-btn';
          btn.setAttribute('aria-current', String(state.channel === ch));
          const count = ch === 'all' ? snap.threads.length : snap.threads.filter((t) => t.channel === ch).length;
          const label = document.createElement('span'); label.textContent = ch === 'all' ? 'All channels' : ch;
          btn.append(label, makeBadge(String(count)));
          btn.addEventListener('click', () => { state.channel = ch; render(); });
          li.append(btn);
          return li;
        }));

        if (snap.latestProof) {
          const p = snap.latestProof;
          const s = document.createElement('span');
          s.textContent = 'Checks: ' + p.totalChecks + ' (seed ' + p.seed + ')';
          el.proofSummary.replaceChildren(makeBadge(p.passed ? 'PASS' : 'FAIL', p.passed ? 'ok' : 'err'), s);
        }

        if (state.blueprint && state.blueprint.validation) {
          const v = state.blueprint.validation;
          const s = document.createElement('span');
          s.textContent = v.summary.tracks + ' tracks / ' + v.summary.stages + ' stages / ' + v.summary.gates + ' gates';
          el.blueprintSummary.replaceChildren(makeBadge(v.valid ? 'VALID: ' + v.summary.name : 'INVALID', v.valid ? 'ok' : 'err'), s);
        }

        el.tabThreads.setAttribute('aria-selected', String(state.tab === 'threads'));
        el.tabTasks.setAttribute('aria-selected', String(state.tab === 'tasks'));
        el.threadsView.hidden = state.tab !== 'threads';
        el.tasksView.hidden = state.tab !== 'tasks';

        const visibleThreads = snap.threads.filter((t) => state.channel === 'all' || t.channel === state.channel);
        const visibleTasks = snap.tasks.filter((t) => state.channel === 'all' || t.channel === state.channel);
        el.viewCount.textContent = (state.tab === 'threads' ? visibleThreads.length + ' threads' : visibleTasks.length + ' tasks');

        el.threadList.replaceChildren(...(visibleThreads.length === 0 ? [(() => {
          const li = document.createElement('li'); li.className = 'thread-meta';
          li.textContent = 'No threads yet. Click Seed Demo or New Release.';
          return li;
        })()] : visibleThreads.map((t) => {
          const li = document.createElement('li');
          const btn = document.createElement('button');
          btn.type = 'button'; btn.className = 'thread-item';
          btn.setAttribute('aria-pressed', String(state.selectedThreadId === t.id));
          const head = document.createElement('div'); head.className = 'thread-item-head';
          const title = document.createElement('span'); title.className = 'thread-title'; title.textContent = t.title;
          const meta = document.createElement('span'); meta.className = 'thread-meta'; meta.textContent = '#' + t.channel + ' / ' + t.id;
          head.append(title, meta);
          const row = document.createElement('div'); row.className = 'badge-row';
          if (t.labels['release.kind']) row.append(makeBadge(t.labels['release.kind']));
          if (t.labels['release.stage']) row.append(makeBadge('stage: ' + t.labels['release.stage'], t.labels['release.outcome'] === 'shipped' ? 'ok' : t.labels['release.outcome'] === 'rolled_back' ? 'err' : undefined));
          if (t.labels['release.gate']) row.append(makeBadge('gate: ' + t.labels['release.gate'], 'warn'));
          if (t.labels['proof.status']) row.append(makeBadge('proof: ' + t.labels['proof.status'], t.labels['proof.status'] === 'passed' ? 'ok' : undefined));
          btn.append(head, row);
          btn.addEventListener('click', () => { state.selectedThreadId = t.id; render(); });
          li.append(btn);
          return li;
        })));

        el.tasksTbody.replaceChildren(...visibleTasks.map((task) => {
          const tr = document.createElement('tr');
          const c1 = document.createElement('td'); c1.textContent = task.title;
          const c2 = document.createElement('td'); c2.textContent = task.channel;
          const c3 = document.createElement('td'); c3.append(makeBadge(task.status, task.status === 'completed' ? 'ok' : task.status === 'blocked' ? 'warn' : undefined));
          const c4 = document.createElement('td'); c4.textContent = task.assignee || 'unassigned';
          const c5 = document.createElement('td');
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'btn btn-sm'; b.textContent = 'Inspect';
          b.addEventListener('click', () => { state.selectedThreadId = task.threadId; render(); });
          c5.append(b);
          tr.append(c1, c2, c3, c4, c5);
          return tr;
        }));

        const thread = snap.threads.find((t) => t.id === state.selectedThreadId);
        if (!thread) {
          const p = document.createElement('p'); p.className = 'thread-meta';
          p.textContent = 'Select a release thread to inspect rollout stages.';
          el.inspectorBody.replaceChildren(p);
          return;
        }
        const frag = document.createDocumentFragment();
        const h3 = document.createElement('h3'); h3.style.margin = '0 0 6px'; h3.textContent = thread.title;
        frag.append(h3);

        const track = thread.labels['release.track'];
        const curStage = thread.labels['release.stage'];
        if (track && curStage) {
          const stages = track === 'hotfix' ? ['candidate', 'canary', 'prod', 'end'] : ['candidate', 'staging', 'canary', 'prod', 'end'];
          const strip = document.createElement('div'); strip.className = 'stage-strip';
          for (const st of stages) {
            const pill = document.createElement('span'); pill.className = 'stage-pill';
            pill.dataset.active = String(st === curStage); pill.textContent = st;
            strip.append(pill);
          }
          frag.append(strip);
        }

        const actions = getReleaseActions(thread.labels);
        if (actions.length > 0) {
          const grid = document.createElement('div'); grid.className = 'action-grid';
          for (const act of actions) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = act.primary ? 'btn btn-sm btn-primary' : 'btn btn-sm';
            btn.textContent = act.label;
            btn.addEventListener('click', async () => {
              clearError();
              try {
                if (act.runProof) {
                  await apiFetch('/api/proofs/run', { method: 'POST', body: JSON.stringify({ threadId: thread.id }) });
                  announce('Release proof recorded.');
                } else {
                  const res = await apiFetch('/api/threads/' + encodeURIComponent(thread.id) + '/events', {
                    method: 'POST',
                    body: JSON.stringify({ event: act.event, actor: 'deployer' }),
                  });
                  if (!res.result.accepted) showError('Rejected (' + res.result.reason + ') at stage=' + res.result.state.stage);
                  else announce('Moved release to ' + res.result.state.stage);
                }
                await refreshSnapshot();
              } catch (err) { showError(err.message); }
            });
            grid.append(btn);
          }
          frag.append(grid);
        }

        const list = document.createElement('ul'); list.className = 'messages-list';
        for (const m of (snap.messagesByThread[thread.id] || [])) {
          const li = document.createElement('li'); li.className = 'message-card';
          const mh = document.createElement('div'); mh.className = 'message-card-head';
          const a = document.createElement('span'); a.textContent = m.author;
          const ts = document.createElement('span'); ts.textContent = m.createdAt.slice(11, 19) + 'Z';
          mh.append(a, ts);
          const bd = document.createElement('div'); bd.textContent = m.body;
          li.append(mh, bd); list.append(li);
        }
        frag.append(list);
        el.inspectorBody.replaceChildren(frag);
      }

      if (!('closedBy' in HTMLDialogElement.prototype)) {
        const outside = (e, d) => {
          const r = d.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        let pressedOutside = false;
        el.dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, el.dialog); });
        el.dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, el.dialog)) el.dialog.close(); });
      }
      el.dialog.addEventListener('close', () => { el.dialog.returnValue = ''; });
      el.btnNewRelease.addEventListener('click', () => { el.dialogForm.reset(); el.dialog.showModal(); });
      el.btnCloseDialog.addEventListener('click', () => el.dialog.close('cancel'));
      el.btnCancelDialog.addEventListener('click', () => el.dialog.close('cancel'));
      el.dialogForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        clearError();
        const ver = el.relVersion.value.trim();
        try {
          const res = await apiFetch('/api/threads', {
            method: 'POST',
            body: JSON.stringify({
              channel: 'releases',
              title: 'Release ' + ver + ' (' + el.relKind.value + ')',
              body: el.relBody.value.trim(),
              author: 'release-ui',
              labels: {
                'release.version': ver,
                'release.kind': el.relKind.value,
                'release.during_freeze': String(el.relFreeze.checked),
              },
            }),
          });
          state.selectedThreadId = res.thread.id;
          el.dialog.close('submit');
          await refreshSnapshot();
        } catch (err) { showError(err.message); }
      });

      el.btnSeedDemo.addEventListener('click', async () => {
        clearError();
        try { await apiFetch('/api/demo/seed', { method: 'POST', body: '{}' }); await refreshSnapshot(); }
        catch (err) { showError(err.message); }
      });
      el.btnRunProof.addEventListener('click', async () => {
        clearError();
        try {
          await apiFetch('/api/proofs/run', { method: 'POST', body: JSON.stringify(state.selectedThreadId ? { threadId: state.selectedThreadId } : {}) });
          await refreshSnapshot();
        } catch (err) { showError(err.message); }
      });
      el.btnDismissError.addEventListener('click', clearError);
      el.tabThreads.addEventListener('click', () => { state.tab = 'threads'; render(); });
      el.tabTasks.addEventListener('click', () => { state.tab = 'tasks'; render(); });

      const es = new EventSource('/api/events');
      es.onopen = () => { el.sseBadge.textContent = 'Stream: live'; el.sseBadge.className = 'badge badge-ok'; };
      es.onmessage = () => { void refreshSnapshot(); };
      es.onerror = () => { el.sseBadge.textContent = 'Stream: reconnecting'; el.sseBadge.className = 'badge badge-warn'; };

      void refreshSnapshot().catch((err) => showError(err.message));
    })();
  </script>
</body>
</html>`
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
