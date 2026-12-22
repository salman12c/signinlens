<script lang="ts">
  /** Mini timeline of one session, one lane per network. The table below holds the same facts. */
  import type { TimelineRow } from '../worker/protocol';
  import { layoutLanes } from './lanes';

  let { rows }: { rows: TimelineRow[] } = $props();
  const l = $derived(layoutLanes(rows));
</script>

{#if l}
  <div class="sec" data-testid="lanes">
    <h4 class="lbl">Same session, by network</h4>
    <div
      class="chart"
      role="img"
      aria-label="{l.range} UTC. {l.lanes
        .map((x) => `${x.name}${x.flagged ? ' (different network)' : ''}`)
        .join(', ')}. {l.split?.text ?? ''}"
    >
      <div class="lane">
        <span class="name xs">Interactive</span>
        {#each l.signIns as at, i (i)}<span class="dot" style:left="{at}%"></span>{/each}
      </div>
      {#each l.lanes as lane, i (i)}
        <div class={['lane', { other: lane.flagged }]}>
          <span class="name xs" title="{lane.name}{lane.type ? ` · ${lane.type}` : ''}">
            <span class="key"></span><span class="cut">{lane.name}</span>
          </span>
          {#each lane.spans as s, j (j)}
            <span class="span" style:left="{s.left}%" style:width="{s.width}%"></span>
          {/each}
        </div>
      {/each}
      {#if l.split}
        <div class="split-area"><span class="split" style:left="{l.split.at}%"></span></div>
      {/if}
      <div class="axis mono num">
        {#each l.ticks as t (t.at)}<span style:left="{t.at}%">{t.text}</span>{/each}
      </div>
    </div>
    {#if l.split}<p class="xs muted">Dashed line: {l.split.text}.</p>{/if}
  </div>
{/if}

<style>
  .chart {
    position: relative;
    padding: 0 14px 0 96px;
  }
  .lane {
    --c: var(--net-same);
    position: relative;
    height: 30px;
    border-bottom: 1px solid var(--line);
  }
  .lane.other {
    --c: var(--net-other);
    background: color-mix(in srgb, var(--net-other) 6%, transparent);
  }
  .name {
    position: absolute;
    left: -96px;
    width: 90px;
    height: 30px;
    display: flex;
    align-items: center;
    gap: 6px;
    font-weight: 600;
  }
  .key {
    width: 8px;
    height: 8px;
    flex: none;
    border-radius: 2px;
    background: var(--c);
  }
  .dot {
    position: absolute;
    top: 8px;
    width: 14px;
    height: 14px;
    margin-left: -7px;
    border-radius: 50%;
    background: var(--ok);
    border: 2px solid var(--pane);
  }
  .span {
    position: absolute;
    top: 8px;
    height: 14px;
    min-width: 3px;
    border-radius: 3px;
    border: 1px solid var(--c);
    background: color-mix(in srgb, var(--c) 16%, transparent);
  }
  .other .span {
    background: repeating-linear-gradient(
      135deg,
      color-mix(in srgb, var(--c) 30%, transparent) 0 5px,
      transparent 5px 10px
    );
  }
  .split-area {
    position: absolute;
    left: 96px;
    right: 14px;
    top: -4px;
    bottom: 18px;
  }
  .split {
    position: absolute;
    top: 0;
    bottom: 0;
    border-left: 2px dashed var(--sev-high);
  }
  .axis {
    position: relative;
    height: 18px;
    font-size: 10px;
    color: var(--muted);
  }
  .axis span {
    position: absolute;
    top: 4px;
    transform: translateX(-50%);
    white-space: nowrap;
  }
</style>
