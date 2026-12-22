<script lang="ts" module>
  import worldMap from 'virtual:sil-map';
  import { parseShapes } from '../core/map/view';

  /** Outlines are read once, on the first map. */
  let shapes: ReturnType<typeof parseShapes> | null = null;
</script>

<script lang="ts">
  /**
   * Where one person's sign-ins came from, in time order. The map is drawn from outlines inside
   * the page; nothing is fetched. No place is marked as anyone's usual one.
   */
  import { project, type Point } from '../core/map/projection';
  import { cropTo, landDots, leg, spread, toView, VIEW } from '../core/map/view';
  import type { Travel, TravelLocation } from '../core/report/travel';
  import type { AnalysisClient } from '../worker/client';
  import { capital, dates, dayTime, num, placeName, plural, when } from './format';
  import Icon from './Icon.svelte';

  interface Props {
    client: AnalysisClient;
    /** Person's position in the user list. */
    user: number;
    name: string;
    redact: boolean;
    onclose: () => void;
  }
  let { client, user, name, redact, onclose }: Props = $props();

  let dialog = $state<HTMLDialogElement | null>(null);
  let travel = $state<Travel | null>(null);
  let error = $state<string | null>(null);
  let active = $state<number | null>(null);

  $effect(() => dialog?.showModal());
  $effect(() => {
    const query = { kind: 'travel', user, redact } as const;
    let stale = false;
    client
      .query(query)
      .then((r) => {
        if (!stale) travel = r.travel;
      })
      .catch((e: unknown) => {
        if (!stale) error = e instanceof Error ? e.message : String(e);
      });
    return () => {
      stale = true;
    };
  });

  const total = (l: TravelLocation) => l.interactive + l.nonInteractive;
  const pct = ([x, y]: Point) => ({
    left: `${(x / VIEW.width) * 100}%`,
    top: `${(y / VIEW.height) * 100}%`,
  });

  const map = $derived.by(() => {
    if (!travel?.locations.length) return null;
    const { locations, stops } = travel;
    const points = locations.map((l) => project(l.lat, l.lon));
    const crop = cropTo(points);
    const at = spread(
      points.map((p) => toView(crop, p)),
      26,
    );
    const dots = landDots(
      (shapes ??= parseShapes(worldMap.countries)),
      crop,
      new Set(locations.flatMap((l) => l.country ?? [])),
    );
    // Repeated trips share a line, which then carries every stop number.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local to this computation
    const legs = new Map<string, { path: string; mid: Point; stops: number[] }>();
    for (let i = 1; i < stops.length; i++) {
      const [a, b] = [stops[i - 1]!.location, stops[i]!.location];
      const key = `${a}>${b}`;
      const known = legs.get(key);
      if (known) known.stops.push(i + 1);
      else legs.set(key, { ...leg(at[a]!, at[b]!), stops: [i + 1] });
    }
    const most = Math.max(...locations.map(total));
    // The legend takes the first corner without a location under it.
    const corner =
      (
        [
          ['bl', 0, 1],
          ['br', 1, 1],
          ['tl', 0, 0],
          ['tr', 1, 0],
        ] as const
      ).find(
        ([, right, bottom]) =>
          !at.some(
            ([x, y]) =>
              (right ? x > VIEW.width - 235 : x < 235) &&
              (bottom ? y > VIEW.height - 150 : y < 150),
          ),
      )?.[0] ?? 'bl';
    return {
      dots,
      legs: [...legs.values()],
      arcs: [...legs.values()].map((l) => l.path).join(''),
      corner,
      locations: locations.map((l, i) => ({
        ...l,
        at: at[i]!,
        size: Math.round(9 + Math.sqrt(total(l) / most) * 15),
      })),
    };
  });

  const network = (l: TravelLocation) => {
    const n = l.networks[0];
    if (!n) return 'Unknown network';
    const asn = n.asn !== null && !n.name.startsWith('AS') ? ` · AS${n.asn}` : '';
    const more = l.networks.length - 1;
    return `${n.name}${asn}${more ? ` and ${more} more` : ''}`;
  };
  const type = (l: TravelLocation) => capital(l.networks[0]?.type ?? 'network type not known');
  const ips = (l: TravelLocation) =>
    l.ips.length
      ? l.ips.slice(0, 2).join(', ') + (l.ips.length > 2 ? ` and ${l.ips.length - 2} more` : '')
      : 'No IP address';
  const place = (l: TravelLocation) =>
    placeName(l.place, l.country) + (l.countryOnly ? ' (city not placed)' : '');
  const split = (l: TravelLocation) =>
    [
      l.interactive && l.nonInteractive
        ? `${num(l.interactive)} interactive, ${num(l.nonInteractive)} non-interactive`
        : '',
      l.failed ? `${num(l.failed)} failed` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  const spoken = (l: TravelLocation) =>
    `${place(l)}. ${network(l)}, ${type(l)}. ${ips(l)}. ${plural(total(l), 'sign-in')}${split(l) ? ` (${split(l)})` : ''}, ${when(l.first, l.last)} UTC.`;
  const seq = (stops: number[]) =>
    stops.length > 3 ? `${stops.slice(0, 2).join(' ')} +${stops.length - 2}` : stops.join(' ');
  const tip = $derived(active === null ? null : (map?.locations[active] ?? null));
</script>

<!-- A press on the backdrop lands on the dialog itself; keyboard users have Escape and the button. -->
<dialog
  bind:this={dialog}
  aria-labelledby="map-h"
  {onclose}
  onclick={(e) => {
    if (e.target === dialog) dialog?.close();
  }}
  data-testid="travel-map"
>
  <div class="frame">
    <header>
      <Icon name="globe" />
      <div class="titles">
        <h2 id="map-h" class="cut">Sign-in locations · {name}</h2>
        {#if travel}
          <p class="mono num xs dim">
            {plural(travel.signIns, 'sign-in')} · {plural(travel.locations.length, 'location')} · {dates(
              travel.first,
              travel.last,
            )} · UTC
          </p>
        {/if}
      </div>
      <button
        type="button"
        class="close"
        aria-label="Close travel map"
        onclick={() => dialog?.close()}
        data-testid="map-close"
      >
        <Icon name="x" />
      </button>
    </header>

    {#if error}
      <p class="none" role="alert">{error}</p>
    {:else if travel && !map}
      <p class="none">The export gives no location for these sign-ins.</p>
    {:else if map}
      <div class="map">
        <svg viewBox="0 0 {VIEW.width} {VIEW.height}" aria-hidden="true">
          <defs>
            <filter id="arc-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" />
            </filter>
          </defs>
          <path class="land" d={map.dots.land} />
          <path class="land hl" d={map.dots.highlighted} data-testid="map-highlight" />
          {#if map.arcs}
            <path class="arc glow" d={map.arcs} filter="url(#arc-glow)" />
            <path class="arc" d={map.arcs} />
            <path class="arc flow" d={map.arcs} />
          {/if}
        </svg>
        {#each map.legs as l (l.path)}
          <span
            class="seq"
            aria-hidden="true"
            style:left={pct(l.mid).left}
            style:top={pct(l.mid).top}
          >
            {seq(l.stops)}
          </span>
        {/each}
        {#each map.locations as l, i (l.id)}
          <button
            type="button"
            class={['loc', l.shape, { active: active === i }]}
            aria-label={spoken(l)}
            style:left={pct(l.at).left}
            style:top={pct(l.at).top}
            style:--d="{l.size}px"
            style:--hit="{Math.max(28, l.size + 10)}px"
            onmouseenter={() => (active = i)}
            onmouseleave={() => (active = null)}
            onfocus={() => (active = i)}
            onblur={() => (active = null)}
            onclick={() => (active = i)}
            data-testid="map-location"
          >
            <span></span>
          </button>
        {/each}
        {#if tip}
          <div
            class={['tip', { left: tip.at[0] > 560, below: tip.at[1] < 170 }]}
            aria-hidden="true"
            style:left={pct(tip.at).left}
            style:top={pct(tip.at).top}
            data-testid="map-tip"
          >
            <div class="tip-head">
              <strong>{place(tip)}</strong>
              <span class="mono num xs hot">{plural(total(tip), 'sign-in')}</span>
            </div>
            <span class="sm">{network(tip)}</span>
            <span class="sm hot">{type(tip)}</span>
            <span class="mono xs dim">{ips(tip)}</span>
            <span class="mono num xs dim">{when(tip.first, tip.last)} UTC</span>
            {#if split(tip)}<span class="mono num xs dim">{split(tip)}</span>{/if}
          </div>
        {/if}
        <div class="legend xs dim {map.corner}">
          <span><i class="k fixed"></i>Broadband, office or not known</span>
          <span><i class="k ring"></i>VPN, proxy or hosting</span>
          <span><i class="k diamond"></i>Mobile network</span>
          <span class="order"><i class="k line"></i>Order of sign-ins · bigger = more</span>
        </div>
      </div>
      <ol class="stops" aria-label="Stops in time order" data-testid="map-stops">
        {#each travel?.stops ?? [] as s, i (i)}
          <li>
            <button
              type="button"
              class={{ active: active === s.location }}
              onmouseenter={() => (active = s.location)}
              onmouseleave={() => (active = null)}
              onfocus={() => (active = s.location)}
              onblur={() => (active = null)}
            >
              <span class="mono hot">{i + 1}</span>
              {travel?.locations[s.location]?.place}
              <span class="mono num dim">{dayTime(s.time)}</span>
            </button>
          </li>
        {/each}
      </ol>
    {:else}
      <p class="none">Working out the locations…</p>
    {/if}
    <p class="note xs dim">
      <Icon name="info" size={13} />Location comes from the IP address and may be wrong.{travel?.unplaced
        ? ` ${plural(travel.unplaced, 'sign-in')} without a location left out.`
        : ''}
    </p>
  </div>
</dialog>

<style>
  dialog {
    width: min(920px, calc(100vw - 32px));
    max-width: none;
    max-height: calc(100vh - 32px);
    margin: auto;
    padding: 0;
    border: 1px solid var(--map-line);
    border-radius: 12px;
    background: var(--map-panel);
    color: var(--map-text);
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
    --focus: #fff;
  }
  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px 12px 18px;
    border-bottom: 1px solid var(--map-line);
  }
  header > :global(.ic) {
    color: var(--map-hl);
  }
  .titles {
    min-width: 0;
  }
  h2 {
    font-size: var(--fs-lg);
  }
  .dim {
    color: var(--map-muted);
  }
  .hot {
    color: var(--map-hl-2);
  }
  .close {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    flex: none;
    margin-left: auto;
    border: 1px solid var(--map-line);
    border-radius: 8px;
    background: transparent;
    cursor: pointer;
  }
  .close:hover {
    background: var(--map-line);
  }
  .map {
    position: relative;
    background-color: var(--map-bg);
    background-image: radial-gradient(rgba(255, 255, 255, 0.07) 1px, transparent 1.3px);
    background-size: 14px 14px;
  }
  .map > svg {
    display: block;
    width: 100%;
    height: auto;
  }
  path {
    fill: none;
    stroke-linecap: round;
  }
  .land {
    stroke: var(--map-land);
    stroke-width: 3.1;
  }
  .land.hl {
    stroke: var(--map-hl);
    stroke-width: 3.3;
    opacity: 0.85;
  }
  .arc {
    stroke: var(--map-hl);
    stroke-width: 1.2;
    opacity: 0.45;
  }
  .arc.glow {
    stroke-width: 4;
  }
  .arc.flow {
    stroke: var(--map-hl-2);
    stroke-width: 1.8;
    stroke-dasharray: 3 6;
    opacity: 1;
    animation: flow 2.6s linear infinite;
  }
  @keyframes flow {
    to {
      stroke-dashoffset: -36;
    }
  }
  .seq {
    position: absolute;
    transform: translate(-50%, -50%);
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 999px;
    border: 1px solid rgba(255, 138, 61, 0.6);
    background: var(--map-bg);
    color: var(--map-hl-2);
    font: 600 10px/14px var(--mono);
    text-align: center;
    white-space: nowrap;
    pointer-events: none;
  }
  .loc {
    position: absolute;
    display: grid;
    place-items: center;
    width: var(--hit);
    height: var(--hit);
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    transform: translate(-50%, -50%);
    cursor: pointer;
  }
  .loc:focus-visible {
    border-radius: 50%;
  }
  .loc span {
    width: var(--d);
    height: var(--d);
    transition: scale 0.12s;
  }
  .loc.active {
    z-index: 2;
  }
  .loc.active span {
    scale: 1.2;
  }
  .fixed span {
    border-radius: 50%;
    background: var(--map-hl);
    box-shadow:
      0 0 0 1px var(--map-hl-2) inset,
      0 0 14px 4px rgba(255, 138, 61, 0.55),
      0 0 34px 10px rgba(255, 138, 61, 0.18);
  }
  .ring span {
    display: grid;
    place-items: center;
    border-radius: 50%;
    border: 2px dashed var(--map-hl);
    background: rgba(10, 11, 13, 0.6);
    box-shadow: 0 0 14px 3px rgba(255, 138, 61, 0.4);
  }
  .ring span::after {
    content: '';
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: var(--map-hl);
  }
  .diamond span {
    width: calc(var(--d) * 0.78);
    height: calc(var(--d) * 0.78);
    rotate: 45deg;
    border-radius: 2px;
    background: var(--map-hl);
    box-shadow: 0 0 12px 4px rgba(255, 138, 61, 0.5);
  }
  .tip {
    position: absolute;
    z-index: 5;
    width: 260px;
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px solid rgba(255, 138, 61, 0.45);
    background: rgba(16, 18, 21, 0.96);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    transform: translate(20px, calc(-100% + 12px));
    pointer-events: none;
    overflow-wrap: anywhere;
  }
  .tip.left {
    transform: translate(calc(-100% - 20px), calc(-100% + 12px));
  }
  .tip.below {
    transform: translate(20px, -12px);
  }
  .tip.left.below {
    transform: translate(calc(-100% - 20px), -12px);
  }
  .tip-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  .tip-head span {
    white-space: nowrap;
  }
  .legend {
    position: absolute;
    display: grid;
    gap: 6px;
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px solid var(--map-line);
    background: rgba(10, 11, 13, 0.82);
  }
  .bl,
  .br {
    bottom: 12px;
  }
  .tl,
  .tr {
    top: 12px;
  }
  .bl,
  .tl {
    left: 12px;
  }
  .br,
  .tr {
    right: 12px;
  }
  .legend span {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .legend .order {
    padding-top: 5px;
    border-top: 1px solid var(--map-line);
  }
  .k {
    width: 10px;
    height: 10px;
    margin: 0 2px;
    flex: none;
  }
  .k.fixed {
    border-radius: 50%;
    background: var(--map-hl);
    box-shadow: 0 0 8px rgba(255, 138, 61, 0.7);
  }
  .k.ring {
    border-radius: 50%;
    border: 1.5px dashed var(--map-hl);
  }
  .k.diamond {
    width: 8px;
    height: 8px;
    margin: 0 3px;
    rotate: 45deg;
    border-radius: 1px;
    background: var(--map-hl);
  }
  .k.line {
    width: 14px;
    height: 0;
    margin: 0;
    border-top: 1.5px dashed var(--map-hl-2);
  }
  .stops {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-height: 108px;
    overflow: auto;
    padding: 10px 14px;
    border-top: 1px solid var(--map-line);
  }
  .stops button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 9px;
    border-radius: 999px;
    border: 1px solid var(--map-line);
    background: transparent;
    font-size: var(--fs-xs);
    cursor: default;
  }
  .stops button.active {
    border-color: var(--map-hl);
  }
  .none {
    padding: 60px 20px;
    text-align: center;
  }
  .note {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 14px 12px;
  }
  .none + .note {
    padding-top: 12px;
  }
  @media (max-width: 640px) {
    .legend {
      position: static;
      border-width: 1px 0 0;
      border-radius: 0;
    }
    .tip {
      display: none;
    }
  }
</style>
