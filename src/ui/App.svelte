<script lang="ts">
  /**
   * Temporary loader screen (phase 4). It exercises the worker pipeline end to end: file
   * selection per slot, coverage, progress, cancel and a load summary. The real landing,
   * overview and findings views replace it in phase 9.
   */
  import { onMount } from 'svelte';
  import { BUILD_INFO, EDITION } from '../edition';
  import { AnalysisClient, type LoadOutcome } from '../worker/client';
  import type { CoverageReport, Slot } from '../core/schema/coverage';
  import type { Progress } from '../core/pipeline';
  import type { Finding } from '../core/rules/types';

  const client = new AnalysisClient();
  let workerStatus = $state<'starting' | 'ready' | 'failed'>('starting');
  let selected = $state<Record<Slot, File[]>>({ interactive: [], noninteractive: [] });
  let running = $state(false);
  let progress = $state<Progress | null>(null);
  let coverage = $state<CoverageReport | null>(null);
  let outcome = $state<LoadOutcome | null>(null);
  let redact = $state(false);
  let findings = $state<Finding[]>([]);
  let exportError = $state<string | null>(null);

  // Findings are fetched from the worker already redacted when redaction is on.
  $effect(() => {
    const on = redact;
    if (outcome?.status !== 'done') return;
    client
      .query({ kind: 'findings', redact: on })
      .then((r) => (findings = r.findings))
      .catch(() => (findings = []));
  });

  async function download(format: 'markdown' | 'csv') {
    exportError = null;
    try {
      const r = await client.query({ kind: 'export', format, redact });
      // A Blob URL is local to this page: nothing is uploaded.
      const url = URL.createObjectURL(new Blob([r.text], { type: r.mime }));
      const a = document.createElement('a');
      a.href = url;
      a.download = r.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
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

  async function analyse() {
    running = true;
    outcome = null;
    findings = [];
    coverage = null;
    progress = null;
    const files = (['interactive', 'noninteractive'] as const).flatMap((slot) =>
      selected[slot].map((file) => ({ name: file.name, slot, file })),
    );
    outcome = await client.load(files, {
      onCoverage: (c) => (coverage = c),
      onProgress: (p) => (progress = p),
    });
    running = false;
  }

  const percent = $derived(
    progress && progress.bytesTotal > 0
      ? Math.min(100, Math.round((progress.bytesRead / progress.bytesTotal) * 100))
      : 0,
  );
  const canAnalyse = $derived(selected.interactive.length > 0 && !running);
</script>

<main>
  <header>
    <h1>SignInLens <span class="edition">{EDITION}</span></h1>
    <p class="tagline">
      Microsoft's Sign-in diagnostic tells you why a user couldn't log in. SignInLens tells you
      whether the person who did log in should have.
    </p>
  </header>

  <section class="card">
    <h2>Load exports</h2>
    <div class="slots">
      <label>
        <span class="label">Interactive sign-ins (required)</span>
        <input
          type="file"
          accept=".csv,text/csv"
          multiple
          data-testid="file-interactive"
          onchange={(e) => choose('interactive', e)}
        />
        <span class="hint">
          InteractiveSignIns_….csv, plus its AuthDetails file if you have it.
        </span>
      </label>
      <label>
        <span class="label">Non-interactive sign-ins (optional)</span>
        <input
          type="file"
          accept=".csv,text/csv"
          multiple
          data-testid="file-noninteractive"
          onchange={(e) => choose('noninteractive', e)}
        />
        <span class="hint">Adds token-reuse and session checks.</span>
      </label>
    </div>
    <div class="actions">
      <button type="button" onclick={analyse} disabled={!canAnalyse} data-testid="analyse">
        Analyse
      </button>
      {#if running}
        <button
          type="button"
          class="secondary"
          onclick={() => client.cancel()}
          data-testid="cancel"
        >
          Cancel
        </button>
      {/if}
    </div>

    {#if running}
      <div class="progress" aria-live="polite">
        <progress max="100" value={percent} data-testid="progress"></progress>
        <span>
          {progress
            ? `${progress.fileName} (${progress.fileIndex + 1}/${progress.fileCount}) · ${progress.rows.toLocaleString()} rows`
            : 'Reading headers…'}
        </span>
      </div>
    {/if}

    {#if outcome}
      <div class="outcome" data-testid="outcome" data-status={outcome.status}>
        {#if outcome.status === 'done'}
          Loaded <strong data-testid="interactive-rows">{outcome.summary.interactiveRows}</strong>
          interactive and
          <strong data-testid="noninteractive-rows">{outcome.summary.nonInteractiveRows}</strong>
          non-interactive sign-ins for {outcome.summary.users} users in {outcome.summary.elapsedMs} ms.
          <span data-testid="network-classes">
            Networks: {Object.entries(outcome.summary.networkClasses)
              .map(([k, v]) => `${k} ${v}`)
              .join(', ')}
          </span>
          <span data-testid="correlation">
            {outcome.summary.correlation.sessions} sessions; {outcome.summary.correlation
              .joinedSummaries} of {outcome.summary.correlation.nonInteractiveSummaries} non-interactive
            groups joined; {outcome.summary.correlation.divergentSummaries} on a different network.
          </span>
          <span data-testid="finding-counts">
            Findings: {outcome.summary.findings.counts.high} high, {outcome.summary.findings.counts
              .medium} medium, {outcome.summary.findings.counts.low} low, {outcome.summary.findings
              .counts.info} info.
          </span>
          <div class="exports">
            <label>
              <input type="checkbox" bind:checked={redact} data-testid="redact" />
              Redact names and IPs
            </label>
            {#if redact}<strong data-testid="redaction-on">Redaction on</strong>{/if}
            <button
              type="button"
              onclick={() => download('markdown')}
              data-testid="export-markdown"
            >
              Markdown report
            </button>
            <button type="button" onclick={() => download('csv')} data-testid="export-csv">
              Findings CSV
            </button>
            {#if exportError}<span role="alert">{exportError}</span>{/if}
          </div>
          <ol data-testid="top-findings">
            {#each findings.slice(0, 5) as f (f.id)}
              <li data-rule={f.ruleId} data-severity={f.severity}>
                {f.ruleId} ({f.severity}): {f.summary}
              </li>
            {/each}
          </ol>
          {#if outcome.summary.findings.disabled.length}
            <ul data-testid="disabled-rules">
              {#each outcome.summary.findings.disabled as d (d.ruleId)}
                <li>{d.ruleId} off: {d.reason}</li>
              {/each}
            </ul>
          {/if}
        {:else if outcome.status === 'cancelled'}
          Cancelled. Nothing was kept.
        {:else}
          Couldn't load the files: {outcome.message}
        {/if}
      </div>
    {/if}
  </section>

  {#if coverage}
    <section class="card" data-testid="coverage">
      <h2>Column coverage</h2>
      <ul class="issues">
        {#each coverage.files.flatMap((f) => f.issues) as issue, i (i)}
          <li class={issue.level}>{issue.message}</li>
        {/each}
      </ul>
      <p>
        {coverage.present.length} of {coverage.present.length + coverage.missing.length} known columns
        found{coverage.unrecognised.length
          ? `; ${coverage.unrecognised.length} unrecognised (ignored)`
          : ''}.
      </p>
      <ul class="caps">
        {#each coverage.capabilities.filter((c) => c.status !== 'available') as cap (cap.id)}
          <li class={cap.status}>{cap.reason}</li>
        {/each}
      </ul>
    </section>
  {/if}

  <footer class="muted">
    <p>Your files never leave this tab. Not affiliated with or endorsed by Microsoft.</p>
    <p>
      Analysis worker: <strong data-testid="worker-status">{workerStatus}</strong> · commit
      <code>{BUILD_INFO.commit.slice(0, 12)}</code>
    </p>
  </footer>
</main>

<style>
  main {
    max-width: 960px;
    margin: 0 auto;
    padding: 2rem 1.25rem;
  }
  h1 {
    margin: 0 0 0.25rem;
    font-size: 1.75rem;
  }
  h2 {
    margin: 0 0 0.75rem;
    font-size: 1.1rem;
  }
  .edition {
    font-size: 0.8rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--accent);
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 0.1rem 0.6rem;
    vertical-align: middle;
  }
  .tagline {
    color: var(--text-muted);
    margin: 0 0 1.5rem;
  }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 1rem 1.25rem;
    margin-bottom: 1rem;
  }
  .slots {
    display: grid;
    gap: 1rem;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .label {
    font-weight: 600;
  }
  .hint,
  .muted {
    color: var(--text-muted);
    font-size: 0.85rem;
  }
  .actions {
    margin-top: 1rem;
    display: flex;
    gap: 0.5rem;
  }
  button {
    font: inherit;
    padding: 0.45rem 1rem;
    border-radius: 6px;
    border: 1px solid var(--accent);
    background: var(--accent);
    color: var(--bg);
    cursor: pointer;
  }
  button.secondary {
    background: transparent;
    color: var(--text);
    border-color: var(--border);
  }
  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .progress {
    margin-top: 1rem;
    display: flex;
    gap: 0.75rem;
    align-items: center;
  }
  progress {
    flex: 1;
  }
  .issues,
  .caps {
    padding-left: 1.2rem;
  }
  .error {
    color: var(--high);
  }
  .warning,
  .degraded {
    color: var(--warn);
  }
  .disabled {
    color: var(--text-muted);
  }
  footer {
    margin-top: 2rem;
  }
</style>
