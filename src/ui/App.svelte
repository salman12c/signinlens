<script lang="ts">
  /**
   * SignInLens: one bar, three panes. Input on the left, findings in the middle, the selected
   * finding on the right. Every value shown comes from the worker, already redacted when the
   * Redact switch is on.
   */
  import { onMount } from 'svelte';
  import { BUILD_INFO, EDITION } from '../edition';
  import { LIMITS_NOTICE_SHORT } from '../core/report/notice';
  import { AnalysisClient, type LoadOutcome } from '../worker/client';
  import type { CoverageReport, Slot } from '../core/schema/coverage';
  import type { Progress } from '../core/pipeline';
  import type { Finding } from '../core/rules/types';
  import type { Severity } from '../core/rules/scoring';
  import FindingDetail from './FindingDetail.svelte';
  import Verify from './Verify.svelte';
  import { label, saveText, utc, utcRange } from './format';
  import { STALE_AFTER_DAYS, dataAgeDays, dataDate } from './data-info';

  const client = new AnalysisClient();
  const dataAge = dataAgeDays();
  const releases = `https://github.com/${BUILD_INFO.sourceRepo}/releases/latest`;
  const SEV_ORDER: Severity[] = ['high', 'medium', 'low', 'info'];

  let workerStatus = $state<'starting' | 'ready' | 'failed'>('starting');
  let selected = $state<Record<Slot, File[]>>({ interactive: [], noninteractive: [] });
  let dragOver = $state<Slot | null>(null);
  let allowlistFile = $state<File | null>(null);
  let rangePackFile = $state<File | null>(null);
  let running = $state(false);
  let progress = $state<Progress | null>(null);
  let coverage = $state<CoverageReport | null>(null);
  let outcome = $state<LoadOutcome | null>(null);
  let redact = $state(false);
  let findings = $state<Finding[]>([]);
  let selectedId = $state<string | null>(null);
  let filter = $state('');
  let show = $state<Record<Severity, boolean>>({
    high: true,
    medium: true,
    low: true,
    info: false,
  });
  let view = $state<'findings' | 'verify'>('findings');
  let exportError = $state<string | null>(null);

  const done = $derived(outcome?.status === 'done' ? outcome.summary : null);

  // Findings come from the worker already redacted when redaction is on.
  $effect(() => {
    const on = redact;
    if (outcome?.status !== 'done') return;
    let stale = false;
    client
      .query({ kind: 'findings', redact: on })
      .then((r) => {
        if (stale) return;
        findings = r.findings;
        if (!selectedId || !r.findings.some((f) => f.id === selectedId)) {
          selectedId =
            r.findings.find((f) => f.severity !== 'info')?.id ?? r.findings[0]?.id ?? null;
        }
      })
      .catch(() => {
        if (!stale) findings = [];
      });
    return () => {
      stale = true;
    };
  });

  const visible = $derived.by(() => {
    const q = filter.trim().toLowerCase();
    return findings.filter(
      (f) =>
        show[f.severity] &&
        (!q ||
          [f.title, f.summary, f.ruleId, f.user ?? '', ...f.users].some((s) =>
            s.toLowerCase().includes(q),
          )),
    );
  });
  const current = $derived(findings.find((f) => f.id === selectedId) ?? null);

  async function download(format: 'markdown' | 'csv') {
    exportError = null;
    try {
      const r = await client.query({ kind: 'export', format, redact });
      saveText(r.filename, r.mime, r.text);
    } catch (err) {
      exportError = err instanceof Error ? err.message : String(err);
    }
  }

  onMount(() => {
    client.ping().then((ok) => (workerStatus = ok ? 'ready' : 'failed'));
  });

  function choose(slot: Slot, event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    selected[slot] = [...(input.files ?? [])];
  }

  function drop(slot: Slot, event: DragEvent) {
    event.preventDefault();
    dragOver = null;
    const files = [...(event.dataTransfer?.files ?? [])];
    if (files.length) selected[slot] = files;
  }

  async function analyse() {
    running = true;
    outcome = null;
    findings = [];
    selectedId = null;
    coverage = null;
    progress = null;
    view = 'findings';
    const files = (['interactive', 'noninteractive'] as const).flatMap((slot) =>
      selected[slot].map((file) => ({ name: file.name, slot, file })),
    );
    const extras = {
      allowlist: allowlistFile ? await allowlistFile.text() : undefined,
      rangePack: rangePackFile && EDITION === 'full' ? await rangePackFile.text() : undefined,
    };
    outcome = await client.load(
      files,
      {
        onCoverage: (c) => (coverage = c),
        onProgress: (p) => (progress = p),
      },
      extras,
    );
    running = false;
  }

  /** Arrow keys move through the findings list. */
  function listKey(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const i = visible.findIndex((f) => f.id === selectedId);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const next = visible[Math.max(0, Math.min(visible.length - 1, i + step))];
    if (!next) return;
    selectedId = next.id;
    view = 'findings';
    document.getElementById(`f-${next.id}`)?.focus();
  }

  const percent = $derived(
    progress && progress.bytesTotal > 0
      ? Math.min(100, Math.round((progress.bytesRead / progress.bytesTotal) * 100))
      : 0,
  );
  const canAnalyse = $derived(selected.interactive.length > 0 && !running);
  const issues = $derived(coverage ? coverage.files.flatMap((f) => f.issues) : []);
  const degraded = $derived(
    coverage ? coverage.capabilities.filter((c) => c.status !== 'available') : [],
  );
  const SLOTS: { slot: Slot; title: string; hint: string }[] = [
    {
      slot: 'interactive',
      title: 'Interactive sign-ins',
      hint: 'Required. InteractiveSignIns_….csv, plus its AuthDetails file if you have it.',
    },
    {
      slot: 'noninteractive',
      title: 'Non-interactive sign-ins',
      hint: 'Optional. Adds token reuse and session checks.',
    },
  ];
</script>

<div class="app">
  <header class="bar">
    <span class="brand">SignInLens</span>
    <span class="edition" title="Edition">{EDITION}</span>
    <span class="tagline muted">Entra ID sign-in exports, explained. Offline.</span>
    <span class="spacer"></span>
    {#if done}
      <label class={['redact', { on: redact }]}>
        <input type="checkbox" bind:checked={redact} data-testid="redact" />
        Redact names and IPs
      </label>
      {#if redact}<span class="redact-on" data-testid="redaction-on">Pseudonyms on</span>{/if}
      <button type="button" onclick={() => download('markdown')} data-testid="export-markdown">
        Export report (.md)
      </button>
      <button type="button" onclick={() => download('csv')} data-testid="export-csv">
        Export findings (.csv)
      </button>
    {/if}
    <button
      type="button"
      aria-pressed={view === 'verify'}
      onclick={() => (view = view === 'verify' ? 'findings' : 'verify')}
      data-testid="verify-toggle"
    >
      Verify
    </button>
  </header>
  <div class="notices">
    {#if dataAge !== null && dataAge > STALE_AFTER_DAYS}
      <p class="stale-bar" role="status" data-testid="stale">
        This build's network data is from {dataDate}, {dataAge} days ago. VPN, hosting and Tor matches
        may be out of date.
        <a href={releases} target="_blank" rel="noopener noreferrer">Get the latest release</a>.
      </p>
    {/if}
    {#if exportError}<p class="error-bar" role="alert">{exportError}</p>{/if}
  </div>

  <div class="panes">
    <section class="pane input" aria-labelledby="in-h">
      <h1 class="pane-h" id="in-h">Input</h1>
      <div class="pane-body">
        {#each SLOTS as s (s.slot)}
          <label
            class={['slot', { over: dragOver === s.slot, has: selected[s.slot].length > 0 }]}
            ondragover={(e) => {
              e.preventDefault();
              dragOver = s.slot;
            }}
            ondragleave={() => (dragOver = null)}
            ondrop={(e) => drop(s.slot, e)}
          >
            <span class="slot-title">{s.title}</span>
            <span class="muted small">{s.hint}</span>
            <input
              type="file"
              accept=".csv,text/csv"
              multiple
              data-testid="file-{s.slot}"
              onchange={(e) => choose(s.slot, e)}
            />
            {#if selected[s.slot].length}
              <ul class="files small">
                {#each selected[s.slot] as f, i (i)}<li class="mono">{f.name}</li>{/each}
              </ul>
            {:else}
              <span class="muted small">Drop CSV files here or choose them.</span>
            {/if}
          </label>
        {/each}

        <details class="extras small">
          <summary>Optional lists</summary>
          <label class="extra">
            <span class="slot-title">Your known networks</span>
            <span class="muted">
              Corporate VPN or proxy egress: one ASN (AS62044), CIDR or IP per line. Matching
              sign-ins score lower; they are not hidden.
            </span>
            <input
              type="file"
              accept=".txt,.csv,text/plain,text/csv"
              data-testid="file-allowlist"
              onchange={(e) => (allowlistFile = e.currentTarget.files?.[0] ?? null)}
            />
          </label>
          {#if EDITION === 'full'}
            <label class="extra">
              <span class="slot-title">Range pack</span>
              <span class="muted">
                Cloud, Apple Private Relay and VPN ranges that can't be bundled for licence reasons.
                Build it on your machine with <code>pnpm range-pack</code>.
              </span>
              <input
                type="file"
                accept=".txt,text/plain"
                data-testid="file-rangepack"
                onchange={(e) => (rangePackFile = e.currentTarget.files?.[0] ?? null)}
              />
            </label>
          {/if}
        </details>

        <div class="actions">
          <button
            type="button"
            class="primary"
            onclick={analyse}
            disabled={!canAnalyse}
            data-testid="analyse"
          >
            Analyse
          </button>
          {#if running}
            <button type="button" onclick={() => client.cancel()} data-testid="cancel">
              Cancel
            </button>
          {/if}
        </div>

        {#if running}
          <div class="progress" aria-live="polite">
            <progress max="100" value={percent} data-testid="progress"></progress>
            <span class="small muted">
              {progress
                ? `${progress.fileName} (${progress.fileIndex + 1}/${progress.fileCount}) · ${progress.rows.toLocaleString()} rows`
                : 'Reading headers…'}
            </span>
          </div>
        {/if}

        {#if outcome}
          <div class="outcome" data-testid="outcome" data-status={outcome.status}>
            {#if done}
              <dl class="kv small">
                <dt>Interactive</dt>
                <dd><span data-testid="interactive-rows">{done.interactiveRows}</span> sign-ins</dd>
                <dt>Non-interactive</dt>
                <dd>
                  <span data-testid="noninteractive-rows">{done.nonInteractiveRows}</span> requests
                </dd>
                <dt>Users</dt>
                <dd>{done.users}</dd>
                <dt>Period</dt>
                <dd>{utcRange(done.first, done.last)}</dd>
                <dt>Sessions</dt>
                <dd data-testid="correlation">
                  {done.correlation.sessions} sessions; {done.correlation.joinedSummaries} of {done
                    .correlation.nonInteractiveSummaries} non-interactive groups joined; {done
                    .correlation.divergentSummaries} on a different network.
                </dd>
                <dt>Networks</dt>
                <dd data-testid="network-classes">
                  {Object.entries(done.networkClasses)
                    .sort((a, b) => b[1] - a[1])
                    .map(([k, v]) => `${k} ${v}`)
                    .join(', ')}
                </dd>
                {#if done.allowlistEntries || done.allowlistRejected}
                  <dt>Known networks</dt>
                  <dd data-testid="allowlist-summary">
                    {done.allowlistEntries} entries{done.allowlistRejected
                      ? `, ${done.allowlistRejected} unreadable lines ignored`
                      : ''}
                  </dd>
                {/if}
                {#if done.rangePack}
                  <dt>Range pack</dt>
                  <dd data-testid="rangepack-summary">
                    {done.rangePack.entries} ranges{done.rangePack.date
                      ? ` from ${done.rangePack.date}`
                      : ''}{done.rangePack.rejected
                      ? `, ${done.rangePack.rejected} unreadable lines ignored`
                      : ''}
                  </dd>
                {/if}
                <dt>Took</dt>
                <dd>{(done.elapsedMs / 1000).toFixed(1)} s</dd>
              </dl>
            {:else if outcome.status === 'cancelled'}
              <p>Cancelled. Nothing was kept.</p>
            {:else if outcome.status === 'error'}
              <p role="alert">Couldn't load the files: {outcome.message}</p>
            {/if}
          </div>
        {/if}

        {#if coverage}
          <div class="coverage small" data-testid="coverage">
            <p>
              {coverage.present.length} of {coverage.present.length + coverage.missing.length} known columns
              found{coverage.unrecognised.length
                ? `; ${coverage.unrecognised.length} unrecognised (ignored)`
                : ''}.
            </p>
            {#if issues.length}
              <ul>
                {#each issues as issue, i (i)}<li class={issue.level}>{issue.message}</li>{/each}
              </ul>
            {/if}
            {#if degraded.length}
              <ul>
                {#each degraded as cap (cap.id)}<li class={cap.status}>{cap.reason}</li>{/each}
              </ul>
            {/if}
          </div>
        {/if}

        {#if done?.findings.disabled.length}
          <div class="small disabled-rules" data-testid="disabled-rules">
            <p>Checks that couldn't run:</p>
            <ul>
              {#each done.findings.disabled as d (d.ruleId)}
                <li><span class="mono">{d.ruleId}</span> {d.title}: {d.reason}</li>
              {/each}
            </ul>
          </div>
        {/if}
      </div>
    </section>

    <section class="pane list" aria-labelledby="list-h">
      <h1 class="pane-h" id="list-h">
        Findings
        {#if done}
          <span class="counts" data-testid="finding-counts">
            {SEV_ORDER.map((s) => `${done.findings.counts[s]} ${s}`).join(' · ')}
          </span>
        {/if}
      </h1>
      {#if done}
        <div class="filters">
          <input
            type="search"
            placeholder="Filter by user, rule or text"
            aria-label="Filter findings"
            bind:value={filter}
            data-testid="filter"
          />
          <div class="sevs" role="group" aria-label="Severities shown">
            {#each SEV_ORDER as s (s)}
              <label>
                <input type="checkbox" bind:checked={show[s]} data-testid="show-{s}" />
                {s}
              </label>
            {/each}
          </div>
        </div>
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <ul class="findings" data-testid="findings-list" onkeydown={listKey}>
          {#each visible as f (f.id)}
            <li data-rule={f.ruleId} data-severity={f.severity}>
              <button
                type="button"
                id="f-{f.id}"
                class={{ active: f.id === selectedId && view === 'findings' }}
                aria-current={f.id === selectedId ? 'true' : undefined}
                onclick={() => {
                  selectedId = f.id;
                  view = 'findings';
                }}
              >
                <span class="line1">
                  <span class="sev sev-{f.severity}">{f.severity}</span>
                  <span class="title">{f.title}</span>
                  <span class="score mono">{f.score}</span>
                </span>
                <span class="line2 muted">
                  {f.user ?? `${f.users.length} users`} · {utc(f.first)}
                  {#if f.network?.class}· {label(f.network.class)}{/if}
                </span>
              </button>
            </li>
          {:else}
            <li class="empty muted">
              {findings.length ? 'No findings match the filter.' : 'Nothing stood out.'}
            </li>
          {/each}
        </ul>
      {:else}
        <p class="pane-body muted">Load an interactive sign-in export to see findings.</p>
      {/if}
    </section>

    <section class="pane detail" aria-label="Details">
      <div class="pane-body detail-body">
        {#if view === 'verify'}
          <Verify />
        {:else if current}
          <FindingDetail finding={current} {client} {redact} />
        {:else}
          <div class="intro">
            <h2>What the sign-in log can tell you</h2>
            <p>
              Export sign-ins from the Entra admin center (Sign-in logs → Download → CSV), add the
              files on the left and press Analyse. SignInLens explains each sign-in in plain
              English, flags the ones that look out of place, and gives you a query to dig further
              in Sentinel or Defender.
            </p>
            <p class="muted">
              Your files are read in this tab and never leave it. Nothing is uploaded or stored.
            </p>
          </div>
        {/if}
      </div>
    </section>
  </div>

  <footer class="status small muted">
    <span>Runs entirely in this tab. Nothing is uploaded or stored.</span>
    <span data-testid="limits-notice">{LIMITS_NOTICE_SHORT}</span>
    <span>Not affiliated with or endorsed by Microsoft.</span>
    <span class="spacer"></span>
    <span>worker <span data-testid="worker-status">{workerStatus}</span></span>
    <span class="mono">{BUILD_INFO.tag ?? BUILD_INFO.commit.slice(0, 12)}</span>
  </footer>
</div>

<style>
  .app {
    display: grid;
    grid-template-rows: auto auto 1fr auto;
    height: 100vh;
  }
  .bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 12px;
    padding: 6px 12px;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }
  .brand {
    font-weight: 700;
    font-size: var(--fs-lg);
  }
  .edition {
    font-family: var(--mono);
    font-size: var(--fs-xs);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--accent);
    border: 1px solid var(--accent);
    border-radius: 2px;
    padding: 0 5px;
  }
  .spacer {
    flex: 1;
  }
  .redact {
    display: flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
  }
  .redact.on {
    color: var(--redact);
    font-weight: 600;
  }
  .redact-on {
    font-size: var(--fs-xs);
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--redact);
    border: 1px solid var(--redact);
    border-radius: 2px;
    padding: 0 5px;
  }
  .stale-bar {
    padding: 4px 12px;
    color: var(--warn);
    background: var(--sev-medium-bg);
    border-bottom: 1px solid var(--border);
  }
  .error-bar {
    padding: 4px 12px;
    color: var(--fail);
    background: var(--sev-high-bg);
  }
  .panes {
    display: grid;
    grid-template-columns: minmax(240px, 300px) minmax(300px, 400px) minmax(0, 1fr);
    min-height: 0;
  }
  .pane {
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
    border-right: 1px solid var(--border);
    background: var(--surface);
  }
  .pane.detail {
    background: var(--bg);
    border-right: 0;
  }
  .pane-h {
    display: flex;
    align-items: baseline;
    gap: 10px;
    font-size: var(--fs-sm);
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    padding: 6px 12px;
    border-bottom: 1px solid var(--border);
    background: var(--sunken);
  }
  .counts {
    font-weight: 400;
    text-transform: none;
    letter-spacing: 0;
    color: var(--muted);
  }
  .pane-body {
    padding: 12px;
    overflow: auto;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    align-content: start;
  }
  .detail-body {
    padding: 16px 20px 40px;
    height: 100%;
  }
  .small {
    font-size: var(--fs-sm);
  }
  .slot {
    display: grid;
    gap: 4px;
    padding: 10px;
    border: 1px dashed var(--border-strong);
    border-radius: 3px;
    cursor: pointer;
  }
  .slot.over {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .slot.has {
    border-style: solid;
  }
  .slot-title {
    font-weight: 600;
  }
  .slot input {
    font-size: var(--fs-sm);
    max-width: 100%;
  }
  .files {
    list-style: none;
    padding: 0;
    overflow-wrap: anywhere;
  }
  .extras summary {
    cursor: pointer;
    color: var(--text-2);
  }
  .extra {
    display: grid;
    gap: 3px;
    margin-top: 8px;
  }
  .extra input {
    max-width: 100%;
  }
  .actions {
    display: flex;
    gap: 8px;
  }
  .progress {
    display: grid;
    gap: 4px;
  }
  progress {
    width: 100%;
  }
  .kv {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 2px 10px;
  }
  dd {
    overflow-wrap: anywhere;
  }
  dt {
    color: var(--muted);
  }
  .coverage ul,
  .disabled-rules ul {
    padding-left: 1.1em;
    margin-top: 4px;
  }
  .error {
    color: var(--fail);
  }
  .warning,
  .degraded {
    color: var(--warn);
  }
  .disabled {
    color: var(--muted);
  }
  .filters {
    display: grid;
    gap: 6px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--border);
  }
  .sevs {
    display: flex;
    gap: 12px;
    font-size: var(--fs-sm);
  }
  .sevs label {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .findings {
    list-style: none;
    padding: 0;
    overflow: auto;
    flex: 1;
  }
  .findings button {
    display: grid;
    gap: 1px;
    width: 100%;
    text-align: left;
    border: 0;
    border-bottom: 1px solid var(--border);
    border-left: 3px solid transparent;
    border-radius: 0;
    background: none;
    padding: 6px 10px 6px 9px;
  }
  .findings button:hover {
    background: var(--sunken);
  }
  .findings button.active {
    background: var(--accent-soft);
    border-left-color: var(--accent);
  }
  .line1 {
    min-width: 0;
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .title {
    flex: 1;
    min-width: 0;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .score {
    color: var(--muted);
  }
  .line2 {
    font-size: var(--fs-sm);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding-left: calc(4.6em + 16px);
  }
  .empty {
    padding: 12px;
  }
  .intro {
    max-width: 64ch;
    display: grid;
    gap: 10px;
    margin-top: 8vh;
  }
  .intro h2 {
    font-size: var(--fs-xl);
  }
  .status {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    padding: 4px 12px;
    border-top: 1px solid var(--border);
    background: var(--surface);
  }
  @media (max-width: 960px) {
    .app {
      height: auto;
      min-height: 100vh;
    }
    .panes {
      grid-template-columns: 1fr;
    }
    .pane {
      border-right: 0;
      border-bottom: 1px solid var(--border);
    }
    .findings {
      max-height: 50vh;
    }
    .tagline {
      display: none;
    }
  }
</style>
