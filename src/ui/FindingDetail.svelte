<script lang="ts">
  /** Right-hand pane: one finding, top to bottom in the order an analyst reads it. */
  import type { Finding } from '../core/rules/types';
  import { SEVERITY_BASE } from '../core/rules/scoring';
  import type { AnalysisClient } from '../worker/client';
  import Timeline from './Timeline.svelte';
  import Kql from './Kql.svelte';
  import { utcRange } from './format';

  let { finding, client, redact }: { finding: Finding; client: AnalysisClient; redact: boolean } =
    $props();

  const who = $derived(
    finding.user ?? (finding.users.length ? `${finding.users.length} users` : 'Unknown user'),
  );
  const sign = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');
</script>

<article data-testid="finding-detail" data-rule={finding.ruleId}>
  <header>
    <h2>{finding.title}: {who}</h2>
    <p class="meta">
      <span class="sev sev-{finding.severity}">{finding.severity}</span>
      <span>score <strong class="mono">{finding.score}</strong></span>
      <span>confidence {finding.confidence}</span>
      <span class="mono">{finding.ruleId}</span>
      <span>{utcRange(finding.first, finding.last)}</span>
    </p>
  </header>

  <section>
    <p class="summary">{finding.summary}</p>
    <p>{finding.explanation}</p>
    {#if finding.confidenceNote}<p class="muted">{finding.confidenceNote}</p>{/if}
  </section>

  <section aria-labelledby="ev-h">
    <h3 id="ev-h">Evidence</h3>
    <dl class="kv">
      {#each finding.evidence as e, i (i)}
        <dt>{e.label}</dt>
        <dd>{e.value}</dd>
      {/each}
    </dl>
  </section>

  <section aria-labelledby="why-h">
    <h3 id="why-h">Why this score</h3>
    <table class="score" data-testid="score">
      <tbody>
        <tr>
          <td>Base ({finding.baseSeverity})</td>
          <td class="mono num">{SEVERITY_BASE[finding.baseSeverity]}</td>
        </tr>
        {#each finding.modifiers as m (m.id)}
          <tr>
            <td>{m.label}</td>
            <td class="mono num">{sign(m.weight)}</td>
          </tr>
        {/each}
        <tr class="total">
          <td>Score → {finding.severity}</td>
          <td class="mono num">{finding.score}</td>
        </tr>
      </tbody>
    </table>
  </section>

  <section aria-labelledby="tl-h">
    <h3 id="tl-h">Sign-ins</h3>
    <p class="muted hint">Select a time to read that sign-in explained.</p>
    <Timeline {client} findingId={finding.id} {redact} multiUser={finding.users.length > 1} />
  </section>

  {#if finding.falsePositives.length}
    <section aria-labelledby="fp-h">
      <h3 id="fp-h">Could also be</h3>
      <ul>
        {#each finding.falsePositives as fp, i (i)}<li>{fp}</li>{/each}
      </ul>
    </section>
  {/if}

  <section aria-labelledby="kql-h">
    <h3 id="kql-h">Investigate</h3>
    <Kql {finding} redacted={redact} />
  </section>

  {#if finding.references.length}
    <section aria-labelledby="ref-h">
      <h3 id="ref-h">References</h3>
      <ul>
        {#each finding.references as r (r.url)}
          <li><a href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a></li>
        {/each}
      </ul>
    </section>
  {/if}
</article>

<style>
  article {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    max-width: 980px;
  }
  h2 {
    font-size: var(--fs-xl);
    line-height: 1.3;
  }
  h3 {
    font-size: var(--fs-sm);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
    margin-bottom: 6px;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    align-items: center;
    margin-top: 6px;
    color: var(--text-2);
  }
  section > p + p {
    margin-top: 6px;
  }
  .summary {
    font-size: var(--fs-lg);
  }
  .kv {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 2px 16px;
  }
  dt {
    color: var(--muted);
  }
  dd {
    overflow-wrap: anywhere;
  }
  .score {
    border-collapse: collapse;
    min-width: 320px;
  }
  .score td {
    padding: 2px 10px 2px 0;
    border-bottom: 1px solid var(--border);
  }
  .num {
    text-align: right;
  }
  .total td {
    font-weight: 700;
    border-bottom: 0;
  }
  .hint {
    margin-bottom: 6px;
    font-size: var(--fs-sm);
  }
  ul {
    padding-left: 1.2em;
  }
</style>
