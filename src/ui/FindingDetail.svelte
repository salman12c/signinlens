<script lang="ts">
  /** Right pane: one finding, top to bottom in the order it is read. */
  import type { Finding } from '../core/rules/types';
  import { SEVERITY_BASE } from '../core/rules/scoring';
  import type { AnalysisClient } from '../worker/client';
  import type { TimelineRow } from '../worker/protocol';
  import { copyText } from './clipboard';
  import EvidenceRows from './EvidenceRows.svelte';
  import { capital, dayTime, plural, when } from './format';
  import Icon from './Icon.svelte';
  import Kql from './Kql.svelte';
  import { SEVERITY_LABEL } from './people';
  import SessionLanes from './SessionLanes.svelte';

  interface Props {
    finding: Finding;
    client: AnalysisClient;
    redact: boolean;
    /** Display name for a user ID. */
    nameOf: (id: string) => string;
    /** With someone selected, a finding about many people lists that person's rows only. */
    only: string | null;
    onmap: (userId: string) => void;
  }
  let { finding, client, redact, nameOf, only, onmap }: Props = $props();

  let rows = $state<TimelineRow[]>([]);
  let session = $state<TimelineRow[] | null>(null);
  /** Which finding `rows` belongs to, so one finding never shows another's rows. */
  let rowsFor = $state('');
  let error = $state<string | null>(null);
  let copied = $state<'idle' | 'ok' | 'failed'>('idle');
  const wanted = $derived(`${finding.id}|${redact}`);

  $effect(() => {
    const want = wanted;
    const query = { kind: 'timeline', findingId: finding.id, redact } as const;
    let stale = false;
    error = null;
    client
      .query(query)
      .then((r) => {
        if (!stale) [rows, session, rowsFor] = [r.rows, r.session, want];
      })
      .catch((e: unknown) => {
        if (!stale) error = e instanceof Error ? e.message : String(e);
      });
    return () => {
      stale = true;
    };
  });

  const ready = $derived(rowsFor === wanted);
  const listed = $derived(
    only !== null && finding.users.length > 1 ? rows.filter((r) => r.user === only) : rows,
  );
  const who = $derived(
    finding.user !== null
      ? nameOf(finding.user)
      : finding.users.length === 1
        ? nameOf(finding.users[0]!)
        : `${finding.users.length} people`,
  );
  const trip = $derived.by(() => {
    if (finding.ruleId !== 'SIL-008' || !ready || rows.length < 2) return null;
    const of = (l: string) => finding.evidence.find((e) => e.label === l)?.value ?? '';
    return {
      ends: [rows[0]!, rows.at(-1)!] as const,
      distance: of('Distance').replace(/ \(.*/, ''),
      time: of('Time between'),
      speed: of('Implied speed'),
    };
  });
  const sign = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);

  async function copy() {
    const text = [
      `${SEVERITY_LABEL[finding.severity]} ${finding.score} · ${finding.ruleId} ${finding.title}`,
      `${who} · ${when(finding.first, finding.last)} UTC · confidence ${finding.confidence}`,
      '',
      finding.explanation,
    ].join('\n');
    copied = (await copyText(text)) ? 'ok' : 'failed';
    setTimeout(() => (copied = 'idle'), 1800);
  }
</script>

<div class="pane-head">
  <h2 id="det-h" class="lbl">Details</h2>
  <span class="mono xs muted">{finding.ruleId}</span>
  <button type="button" class="btn ghost small right" onclick={copy} data-testid="copy-summary">
    <Icon name={copied === 'ok' ? 'check' : 'copy'} size={13} />
    <span aria-live="polite">
      {copied === 'ok' ? 'Copied' : copied === 'failed' ? 'Copy blocked' : 'Copy summary'}
    </span>
  </button>
</div>
<article class="pane-body" data-testid="finding-detail" data-rule={finding.ruleId}>
  <div class="sec">
    <div class="line">
      <span class="sev" data-sev={finding.severity}>
        <span class="mark" data-sev={finding.severity}></span>{SEVERITY_LABEL[finding.severity]}<b>
          {finding.score}
        </b>
      </span>
      <span class="sm muted">Confidence {finding.confidence}</span>
    </div>
    <h3>{finding.title}</h3>
    <p class="mono num xs muted who">{who} · {when(finding.first, finding.last)} UTC</p>
  </div>

  <div class="sec">
    <h4 class="lbl">What the logs show</h4>
    <p class="text">{finding.explanation}</p>
    {#if finding.confidenceNote}<p class="sm muted">{finding.confidenceNote}</p>{/if}
  </div>

  {#if ready && session}<SessionLanes rows={session} />{/if}

  {#if trip}
    <div class="sec" data-testid="route">
      <h4 class="lbl">Route</h4>
      <div class="route">
        {#each trip.ends as end, i (i)}
          <div class={{ to: i === 1 }}>
            <strong>{end.place ?? 'Unknown place'}</strong>
            <span class="mono num xs muted">
              {end.time === null ? '' : dayTime(end.time)} · {end.ip ?? 'no IP'}
            </span>
            <span class="xs muted">
              {end.network ?? 'Unknown network'}{end.networkType ? ` · ${end.networkType}` : ''}
            </span>
          </div>
          {#if i === 0}
            <div class="between mono num xs">
              <span>{trip.distance}</span>
              <svg width="72" height="10" viewBox="0 0 72 10" aria-hidden="true">
                <path
                  d="M1 5h68M64 1l5 4-5 4"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-dasharray="3 3"
                />
              </svg>
              <span>{trip.time}</span>
            </div>
          {/if}
        {/each}
      </div>
      <p class="xs muted">
        Average speed needed: {trip.speed}. Both locations come from IP addresses.
      </p>
      <button
        type="button"
        class="btn small start"
        onclick={() => finding.user && onmap(finding.user)}
        data-testid="route-map"
      >
        <Icon name="globe" />Travel map
      </button>
    </div>
  {/if}

  <div class="sec" data-testid="score">
    <h4 class="lbl">Why this score</h4>
    <dl class="score sm">
      <div>
        <dt>Base, {finding.baseSeverity} severity rule</dt>
        <dd>{SEVERITY_BASE[finding.baseSeverity]}</dd>
      </div>
      {#each finding.modifiers as m (m.id)}
        <div class={m.weight > 0 ? 'up' : 'down'}>
          <dt>{m.label}</dt>
          <dd>{sign(m.weight)}</dd>
        </div>
      {/each}
      <div class="total">
        <dt>Total (0–100)</dt>
        <dd>{finding.score}</dd>
      </div>
    </dl>
  </div>

  {#if finding.falsePositives.length}
    <div class="sec">
      <h4 class="lbl">Other explanations that fit</h4>
      <ul class="sm">
        {#each finding.falsePositives as fp, i (i)}<li>{capital(fp)}</li>{/each}
      </ul>
    </div>
  {/if}

  {#if error}
    <p class="sec" role="alert">{error}</p>
  {:else if ready && listed.length}
    {#key finding.id}
      <EvidenceRows
        {client}
        rows={listed}
        {redact}
        multiUser={finding.users.length > 1 && only === null}
      />
    {/key}
  {/if}
  {#if ready && only !== null && listed.length < rows.length}
    <p class="sec xs muted">
      This finding covers {plural(finding.users.length, 'account')} and {plural(
        rows.length,
        'row',
      )}; the rows above are this person's.
    </p>
  {/if}

  {#key finding.id}<Kql {finding} redacted={redact} />{/key}
</article>

<style>
  .right {
    margin-left: auto;
  }
  .line {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  h3 {
    font-size: var(--fs-xl);
    line-height: 1.25;
    letter-spacing: -0.01em;
  }
  .who {
    overflow-wrap: anywhere;
  }
  .text {
    max-width: 78ch;
    font-size: 14px;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .route,
  .score {
    max-width: 680px;
  }
  .route {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: 10px;
  }
  .route > div {
    display: flex;
    flex-direction: column;
    overflow-wrap: anywhere;
  }
  .route .to {
    text-align: right;
  }
  .route .between {
    align-items: center;
    gap: 2px;
    max-width: 96px;
    text-align: center;
    color: var(--sev-high);
  }
  .start {
    align-self: flex-start;
  }
  .score > div {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    padding: 4px 0;
    border-bottom: 1px dashed var(--line);
  }
  .score dd {
    font-family: var(--mono);
    font-weight: 600;
  }
  .up {
    color: var(--sev-high);
  }
  .down {
    color: var(--ok);
  }
  .score .total {
    border: 0;
    font-weight: 700;
  }
  ul {
    padding-left: 16px;
    display: grid;
    gap: 4px;
    color: var(--text-2);
  }
</style>
