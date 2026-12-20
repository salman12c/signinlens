<script lang="ts">
  /**
   * The sign-ins a finding rests on, oldest first. Interactive rows open their plain-English
   * card; non-interactive rows summarise many token requests from one network.
   */
  import type { AnalysisClient } from '../worker/client';
  import type { TimelineRow } from '../worker/protocol';
  import type { Narrative } from '../core/explain/narrative';
  import { label, utc } from './format';

  let {
    client,
    findingId,
    redact,
    multiUser,
  }: { client: AnalysisClient; findingId: string; redact: boolean; multiUser: boolean } = $props();

  let rows = $state<TimelineRow[]>([]);
  let error = $state<string | null>(null);
  let open = $state<number | null>(null);
  let narrative = $state<Narrative | null>(null);
  const LIMIT = 200;
  let showAll = $state(false);

  $effect(() => {
    const id = findingId;
    const on = redact;
    let stale = false;
    error = null;
    client
      .query({ kind: 'timeline', findingId: id, redact: on })
      .then((r) => {
        if (!stale) rows = r.rows;
      })
      .catch((e: unknown) => {
        if (!stale) error = e instanceof Error ? e.message : String(e);
      });
    return () => {
      stale = true;
    };
  });

  // Reset the open card when the finding changes; refetch it when redaction changes.
  $effect(() => {
    void findingId;
    open = null;
    showAll = false;
  });
  $effect(() => {
    const rec = open;
    const on = redact;
    narrative = null;
    if (rec === null) return;
    let stale = false;
    client
      .query({ kind: 'narrative', record: rec, redact: on })
      .then((r) => {
        if (!stale) narrative = r.narrative;
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  });

  const shown = $derived(showAll ? rows : rows.slice(0, LIMIT));
  const cols = $derived(multiUser ? 7 : 6);
</script>

{#if error}
  <p role="alert">{error}</p>
{:else if rows.length === 0}
  <p class="muted">No individual sign-ins are attached to this finding.</p>
{:else}
  <div class="scroll">
    <table data-testid="timeline">
      <thead>
        <tr>
          <th scope="col">Time (UTC)</th>
          {#if multiUser}<th scope="col">User</th>{/if}
          <th scope="col">App</th>
          <th scope="col">IP</th>
          <th scope="col">Network</th>
          <th scope="col">Place</th>
          <th scope="col">Result</th>
        </tr>
      </thead>
      <tbody>
        {#each shown as r, i (i)}
          <tr
            class={{
              ni: r.kind === 'noninteractive',
              open: r.record !== null && r.record === open,
            }}
          >
            <td class="mono nowrap">
              {#if r.record !== null}
                <button
                  type="button"
                  class="link"
                  aria-expanded={open === r.record}
                  onclick={() => (open = open === r.record ? null : r.record)}
                  data-testid="timeline-open"
                >
                  {utc(r.time, true)}
                </button>
              {:else}
                {utc(r.time)}{r.last !== null && r.last !== r.time
                  ? ` → ${utc(r.last).slice(11)}`
                  : ''}
                <span class="muted">· {r.count} token request{r.count === 1 ? '' : 's'}</span>
              {/if}
            </td>
            {#if multiUser}<td>{r.user ?? '—'}</td>{/if}
            <td>{r.app ?? '—'}</td>
            <td class="mono nowrap">{r.ip ?? '—'}</td>
            <td>
              {r.network ?? '—'}
              {#if r.networkClass}<span class="muted"> · {label(r.networkClass)}</span>{/if}
            </td>
            <td>{r.place ?? '—'}</td>
            <td class={{ fail: r.result === 'failure' }}>
              {r.result}{r.errorCode ? ` (${r.errorCode})` : ''}
            </td>
          </tr>
          {#if r.record !== null && r.record === open}
            <tr class="card-row">
              <td colspan={cols}>
                {#if narrative}
                  <div class="card" data-testid="narrative">
                    <p class="headline">{narrative.headline}</p>
                    <p>{narrative.text}</p>
                    {#if narrative.notInExport.length}
                      <p class="muted nie">Not in the export:</p>
                      <ul class="muted">
                        {#each narrative.notInExport as s, j (j)}<li>{s}</li>{/each}
                      </ul>
                    {/if}
                  </div>
                {:else}
                  <p class="muted">Explaining…</p>
                {/if}
              </td>
            </tr>
          {/if}
        {/each}
      </tbody>
    </table>
  </div>
  {#if rows.length > LIMIT && !showAll}
    <button type="button" onclick={() => (showAll = true)}>Show all {rows.length}</button>
  {/if}
{/if}

<style>
  .scroll {
    overflow-x: auto;
    border: 1px solid var(--border);
  }
  table {
    border-collapse: collapse;
    width: 100%;
    font-size: var(--fs-sm);
  }
  th,
  td {
    text-align: left;
    padding: 3px 8px;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }
  th {
    background: var(--sunken);
    font-weight: 600;
    white-space: nowrap;
  }
  .nowrap {
    white-space: nowrap;
  }
  tr.ni td {
    color: var(--text-2);
    background: var(--sunken);
  }
  tr.open td {
    background: var(--accent-soft);
  }
  .fail {
    color: var(--fail);
  }
  button.link {
    border: 0;
    background: none;
    padding: 0;
    min-height: 0;
    color: var(--accent);
    text-decoration: underline;
    font: inherit;
  }
  .card-row td {
    background: var(--surface);
    padding: 10px 12px;
  }
  .card {
    max-width: 72ch;
    display: grid;
    gap: 6px;
    font-size: var(--fs);
  }
  .headline {
    font-weight: 600;
  }
  .nie {
    margin-top: 2px;
  }
  ul {
    padding-left: 1.2em;
  }
</style>
