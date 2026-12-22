<script lang="ts">
  /** Left pane: the files, what they allow, the trusted networks and the age of the network data. */
  import type { Progress } from '../core/pipeline';
  import { columnsFound } from '../core/schema/check-file';
  import type { CoverageReport, Slot } from '../core/schema/coverage';
  import type { LoadSummary } from '../worker/protocol';
  import type { LoadOutcome } from '../worker/client';
  import { EDITION } from '../edition';
  import { dataDate } from './data-info';
  import { tagOf, type AddedFile } from './files';
  import { day, num, plural } from './format';
  import Icon from './Icon.svelte';

  interface Props {
    files: AddedFile[];
    redact: boolean;
    running: boolean;
    progress: Progress | null;
    outcome: LoadOutcome | null;
    done: LoadSummary | null;
    coverage: CoverageReport | null;
    ruleCount: number;
    /** The trusted networks text in use. */
    trusted: string;
    onadd: (files: File[]) => void;
    onremove: (id: number) => void;
    onslot: (id: number, slot: Slot) => void;
    ontrusted: (text: string) => void;
    oncancel: () => void;
    onrerun: () => void;
  }
  let p: Props = $props();

  const PLACEHOLDER = '198.51.100.0/28   # office\nAS62044';

  let over = $state(false);
  let draft = $state('');

  const waiting = $derived(
    !p.running &&
      p.files.some((f) => f.state === 'ok' && f.kind !== 'rangePack') &&
      !p.files.some((f) => f.state === 'ok' && f.kind === 'signins' && f.slot === 'interactive'),
  );
  const percent = $derived(
    p.progress && p.progress.bytesTotal > 0
      ? Math.min(100, Math.round((p.progress.bytesRead / p.progress.bytesTotal) * 100))
      : 0,
  );
  const off = $derived(p.done?.findings.disabled ?? []);
  const notes = $derived(
    [
      ...(p.coverage?.files.flatMap((f) => f.issues.map((i) => i.message)) ?? []),
      ...(p.coverage?.capabilities.flatMap((c) => (c.reason ? [c.reason] : [])) ?? []),
    ].map(hideNames),
  );
  const fatal = $derived(p.done?.files.filter((f) => f.fatal) ?? []);
  const entries = $derived(p.done?.allowlistEntries ?? 0);
  /** Messages can quote a file name. */
  function hideNames(text: string): string {
    if (!p.redact) return text;
    return p.files.reduce((t, f, i) => t.replaceAll(f.file.name, `File ${i + 1}`), text);
  }
  const longDate = (d: string) => `${day(Date.parse(d))} ${d.slice(0, 4)}`;
  /** File names can carry names of people or tenants, so redaction hides them as well. */
  const shown = (f: AddedFile, i: number) => (p.redact ? `File ${i + 1}` : f.file.name);
</script>

<section class="pane" aria-labelledby="files-h">
  <div class="pane-head">
    <h2 id="files-h" class="lbl">Files</h2>
    <span class="badge num right">{p.files.length}</span>
  </div>
  <div class="pane-body">
    <label
      class={['drop', { over }]}
      ondragover={(e) => {
        e.preventDefault();
        over = true;
      }}
      ondragleave={() => (over = false)}
      ondrop={(e) => {
        e.preventDefault();
        over = false;
        p.onadd([...(e.dataTransfer?.files ?? [])]);
      }}
    >
      <span class="line">
        <Icon name="upload" />
        <span>Drop CSV exports or <span class="browse">browse</span></span>
      </span>
      <span class="xs" id="drop-hint" data-testid="drop-hint">
        Interactive, non-interactive, AuthDetails.<br />
        Multiple files and users are fine.
      </span>
      <input
        type="file"
        class="sr-only"
        multiple
        accept=".csv,.txt,text/csv,text/plain"
        aria-label="Add sign-in CSV files"
        aria-describedby="drop-hint"
        data-testid="add-files"
        onchange={(e) => {
          p.onadd([...(e.currentTarget.files ?? [])]);
          e.currentTarget.value = '';
        }}
      />
    </label>

    {#if p.files.length}
      <ul class="files" data-testid="files">
        {#each p.files as f, i (f.id)}
          <li class={{ bad: f.state === 'bad' }} data-state={f.state}>
            <div class="row">
              <Icon name={f.state === 'bad' ? 'fileX' : 'file'} size={14} />
              <span class="mono xs cut grow" title={shown(f, i)}>{shown(f, i)}</span>
              <button
                type="button"
                class="btn ghost remove"
                aria-label="Remove {shown(f, i)}"
                onclick={() => p.onremove(f.id)}
              >
                <Icon name="x" size={13} />
              </button>
            </div>
            {#if f.state === 'ok'}
              <div class="row meta xs muted">
                {#if f.named}
                  <span class="badge" data-testid="file-tag">{tagOf(f)}</span>
                {:else}
                  <select
                    aria-label="Type of {shown(f, i)}"
                    title="The file name doesn't say which export this is, and both have the same columns."
                    value={f.slot}
                    onchange={(e) => p.onslot(f.id, e.currentTarget.value as Slot)}
                    data-testid="file-slot"
                  >
                    <option value="interactive">
                      {f.kind === 'authDetails' ? 'AuthDetails, interactive' : 'Interactive'}
                    </option>
                    <option value="noninteractive">
                      {f.kind === 'authDetails' ? 'AuthDetails, non-int.' : 'Non-interactive'}
                    </option>
                  </select>
                {/if}
                {#if f.kind === 'rangePack' && p.done?.rangePack}
                  <span class="mono num" data-testid="rangepack">
                    {plural(p.done.rangePack.entries, 'range')}{p.done.rangePack.rejected
                      ? `, ${p.done.rangePack.rejected} unreadable`
                      : ''}
                  </span>
                {:else if f.rows !== null}
                  <span class="mono num" data-testid="file-rows">{plural(f.rows, 'row')}</span>
                {/if}
              </div>
              {#if !f.named}
                <p class="xs muted why" data-testid="file-unnamed">
                  The file name doesn't say which type this is.
                </p>
              {/if}
            {:else if f.state === 'bad'}
              <p class="xs why" role="alert" data-testid="file-error">
                <strong>Not a sign-in export.</strong>
                {f.reason ?? ''}
                {#if f.columns.length}
                  {p.redact
                    ? plural(f.columns.length, 'column') + ' found.'
                    : columnsFound(f.columns)}
                {/if}
              </p>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    <div
      class="state sm"
      data-testid="outcome"
      data-status={p.running ? 'running' : (p.outcome?.status ?? 'idle')}
      aria-live="polite"
    >
      {#if p.running}
        <progress max="100" value={percent} aria-label="Reading files" data-testid="progress"
        ></progress>
        <div class="row">
          <span class="xs muted num grow">
            {p.progress ? `${num(p.progress.rows)} rows read` : 'Reading headers…'}
          </span>
          <button type="button" class="btn small" onclick={() => p.oncancel()} data-testid="cancel">
            Cancel
          </button>
        </div>
      {:else if p.outcome?.status === 'cancelled'}
        <div class="row">
          <span class="grow">Cancelled. Nothing was kept.</span>
          <button type="button" class="btn small" onclick={() => p.onrerun()}>Read again</button>
        </div>
      {:else if p.outcome?.status === 'error'}
        <p role="alert">Couldn't read the files: {hideNames(p.outcome.message)}</p>
      {:else if waiting}
        <p class="muted">Findings need an interactive sign-ins export.</p>
      {/if}
      {#each fatal as f (f.fileName)}
        <p role="alert">
          {p.redact ? 'A file' : f.fileName} wasn't read to the end: {hideNames(f.fatal ?? '')}
        </p>
      {/each}
    </div>

    {#if p.done}
      <div class="sec top" data-testid="coverage">
        <h3 class="lbl">Coverage</h3>
        <p class="sm">
          <strong class="num" data-testid="rules-on">
            {p.ruleCount - off.length} of {p.ruleCount}
          </strong>
          <span class="muted">rules on</span>
        </p>
        {#each off as d (d.ruleId)}
          <p class="xs muted" data-testid="rule-off">
            <span class="mono">{d.ruleId}</span> is off ({d.title}): {d.reason}
          </p>
        {/each}
        {#each notes as n, i (i)}<p class="xs muted">{n}</p>{/each}
      </div>
    {/if}

    <details class="sec" ontoggle={() => (draft = p.trusted)}>
      <summary class="sm" data-testid="trusted-toggle">
        <strong>Trusted networks</strong>
        <span class="muted" data-testid="trusted-count">
          · {entries === 1 ? '1 entry' : `${entries} entries`}{p.done?.allowlistRejected
            ? `, ${p.done.allowlistRejected} unreadable`
            : ''}
        </span>
      </summary>
      <p class="xs muted gap">
        Sign-ins from these ASNs, ranges or addresses score 40 lower. One per line.
      </p>
      {#if p.redact}
        <p class="xs muted">The list is hidden while redaction is on.</p>
      {:else}
        <textarea
          class="mono xs"
          aria-label="Trusted networks"
          spellcheck="false"
          rows="4"
          placeholder={PLACEHOLDER}
          bind:value={draft}
          data-testid="trusted"></textarea>
        {#if draft !== p.trusted}
          <button
            type="button"
            class="btn small gap"
            onclick={() => p.ontrusted(draft)}
            data-testid="trusted-apply"
          >
            Apply
          </button>
        {/if}
      {/if}
    </details>

    <div class="sec last">
      <h3 class="lbl">Network data</h3>
      <p class="xs muted">
        Bundled {dataDate ? longDate(dataDate) : 'date unknown'}. {EDITION === 'full'
          ? 'IP owner, network type and approximate location, all inside the page.'
          : 'Network type and approximate location, all inside the page.'}
      </p>
    </div>
  </div>
</section>

<style>
  .right {
    margin-left: auto;
  }
  .grow {
    flex: 1;
  }
  .drop {
    display: grid;
    justify-items: center;
    gap: 6px;
    position: relative;
    padding: 12px 2px;
    margin: 10px;
    border-radius: var(--r);
    border: 1.5px dashed var(--line-2);
    color: var(--muted);
    font-size: var(--fs-sm);
    text-align: center;
    cursor: pointer;
  }
  .line {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .drop.over,
  .drop:hover {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .drop:focus-within {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }
  .browse {
    color: var(--accent);
    text-decoration: underline;
  }
  .files {
    list-style: none;
    padding: 0 10px 10px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
  }
  .files li {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
    padding: 6px 6px 8px 10px;
    border-radius: var(--r);
    border: 1px solid var(--line);
  }
  .files li.bad {
    border-color: var(--fail);
    background: var(--err-bg);
  }
  .files li > .row > :global(.ic) {
    color: var(--muted);
  }
  .files li.bad > .row > :global(.ic),
  .why strong {
    color: var(--fail);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .meta,
  .why {
    padding-left: 22px;
  }
  .why {
    overflow-wrap: anywhere;
  }
  .remove {
    height: 22px;
    padding: 0 3px;
  }
  select {
    max-width: 130px;
    height: 20px;
    font-size: var(--fs-xs);
    border: 1px solid var(--line-2);
    border-radius: var(--r-sm);
    background: var(--pane);
  }
  .state {
    display: grid;
    gap: 6px;
    padding: 0 12px;
  }
  .state:has(> *) {
    padding-bottom: 12px;
  }
  progress {
    width: 100%;
    height: 6px;
    accent-color: var(--accent);
  }
  .sec {
    padding: 12px;
  }
  .sec.top {
    border-top: 1px solid var(--line);
  }
  details.sec {
    display: block;
    border-top: 1px solid var(--line);
  }
  .sec.top + details.sec {
    border-top: 0;
  }
  summary {
    cursor: pointer;
  }
  .gap {
    margin: 8px 0 6px;
  }
  textarea {
    display: block;
    width: 100%;
    resize: vertical;
    padding: 8px;
    border-radius: var(--r);
    border: 1px solid var(--line-2);
    background: var(--pane-2);
    white-space: pre;
  }
  .last {
    border-bottom: 0;
  }
</style>
