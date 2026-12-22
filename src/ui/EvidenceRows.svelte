<script lang="ts">
  /**
   * The sign-ins a finding rests on, oldest first. Interactive rows open their plain-English
   * explanation; non-interactive rows stand for many token requests from one network.
   */
  import type { AnalysisClient } from '../worker/client';
  import type { TimelineRow } from '../worker/protocol';
  import type { Narrative } from '../core/explain/narrative';
  import { clock, day, num, plural } from './format';

  interface Props {
    client: AnalysisClient;
    rows: TimelineRow[];
    redact: boolean;
    multiUser: boolean;
  }
  let { client, rows, redact, multiUser }: Props = $props();

  const LIMIT = 100;
  let showAll = $state(false);
  let open = $state<number | null>(null);
  let narrative = $state<Narrative | null>(null);

  $effect(() => {
    const record = open;
    const on = redact;
    narrative = null;
    if (record === null) return;
    let stale = false;
    client
      .query({ kind: 'narrative', record, redact: on })
      .then((r) => {
        if (!stale) narrative = r.narrative;
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  });

  const shown = $derived(showAll ? rows : rows.slice(0, LIMIT));
  const spansDays = $derived(new Set(rows.map((r) => r.time !== null && day(r.time))).size > 1);
</script>

<div class="sec">
  <h4 class="lbl">Rows behind this finding · <span class="num">{num(rows.length)}</span></h4>
  <div class="scroll">
    <table data-testid="timeline">
      <thead>
        <tr>
          <th scope="col">Time</th>
          <th scope="col">IP</th>
          <th scope="col">Network</th>
          <th scope="col">Place</th>
          <th scope="col">Result</th>
        </tr>
      </thead>
      <tbody>
        {#each shown as r, i (i)}
          <tr class={{ flagged: r.flagged }}>
            <td class="mono num">
              {#if r.time !== null && spansDays}<span class="muted">{day(r.time)}</span><br />{/if}
              {#if r.record !== null}
                <button
                  type="button"
                  class="link"
                  title="Explain this sign-in"
                  aria-expanded={open === r.record}
                  onclick={() => (open = open === r.record ? null : r.record)}
                  data-testid="timeline-open"
                >
                  {r.time === null ? 'unknown' : clock(r.time, true)}
                </button>
              {:else if r.time !== null}
                {clock(r.time)}{r.last !== null && r.last - r.time >= 60_000
                  ? `–${clock(r.last)}`
                  : ''}
              {/if}
            </td>
            <td class="mono ip">
              <span class={{ whole: (r.ip?.length ?? 0) < 16 }}>{r.ip ?? '—'}</span>
              {#if multiUser}<br /><span class="muted">{r.user ?? '—'}</span>{/if}
            </td>
            <td>
              {r.network ?? '—'}
              {#if r.networkType}<br /><span class="muted">{r.networkType}</span>{/if}
            </td>
            <td>{r.place ?? '—'}</td>
            <td>
              <span class={{ ok: r.result === 'success', fail: r.result === 'failure' }}>
                {r.kind === 'noninteractive'
                  ? plural(r.count, 'token request')
                  : r.result}{r.errorCode ? ` (${r.errorCode})` : ''}
              </span>
              {#if r.app}<br /><span class="muted">{r.app}</span>{/if}
            </td>
          </tr>
          {#if r.record !== null && r.record === open}
            <tr>
              <td colspan="5" class="card" data-testid="narrative">
                {#if narrative}
                  <p>{narrative.text}</p>
                  {#each narrative.notInExport as s, j (j)}<p class="muted">{s}</p>{/each}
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
    <button type="button" class="btn small all" onclick={() => (showAll = true)}>
      Show all {num(rows.length)}
    </button>
  {/if}
</div>

<style>
  .scroll {
    overflow-x: auto;
  }
  table {
    width: 100%;
    min-width: 380px;
    border-collapse: collapse;
    font-size: var(--fs-sm);
  }
  th,
  td {
    text-align: left;
    padding: 6px 8px;
    border-bottom: 1px solid var(--line);
    vertical-align: top;
  }
  th {
    padding: 5px 8px;
    font-size: var(--fs-xs);
    font-weight: 600;
    color: var(--muted);
  }
  tbody tr:last-child td {
    border-bottom: 0;
  }
  .flagged td {
    background: color-mix(in srgb, var(--sev-high) 8%, transparent);
  }
  .flagged td:first-child {
    box-shadow: inset 3px 0 0 var(--sev-high);
  }
  .whole,
  td.num {
    white-space: nowrap;
  }
  .ip {
    overflow-wrap: anywhere;
  }
  .ok {
    color: var(--ok);
  }
  .fail {
    color: var(--fail);
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
    font: inherit;
    cursor: pointer;
  }
  .card {
    background: var(--pane-2);
    line-height: 1.55;
  }
  .card p + p {
    margin-top: 6px;
  }
  .all {
    align-self: flex-start;
  }
</style>
