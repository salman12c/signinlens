<script lang="ts">
  /**
   * One tab per person, "All users" first. Tabs that don't fit fade out at the right edge and are
   * reached through a searchable list of everyone; a person picked there moves to the front.
   */
  import { tick, untrack } from 'svelte';
  import { dismiss } from './dismiss';
  import Icon from './Icon.svelte';
  import type { Person } from './people';

  interface Props {
    people: Person[];
    total: number;
    /** Selected person's key, or null for everyone. */
    selected: number | null;
    onmap: () => void;
  }
  let { people, total, selected = $bindable(), onmap }: Props = $props();

  /** More than ever fit on a screen; the rest are only in the list. */
  const RENDERED = 40;
  const LISTED = 200;

  let nav = $state<HTMLElement | null>(null);
  let list = $state<HTMLElement | null>(null);
  let search = $state<HTMLInputElement | null>(null);
  let options = $state<HTMLElement | null>(null);
  /** People picked from the list, latest first. */
  let picked = $state<number[]>([]);
  let fits = $state(RENDERED);
  let open = $state(false);
  let query = $state('');

  const ordered = $derived([
    ...picked.flatMap((k) => people.find((p) => p.key === k) ?? []),
    ...people.filter((p) => !picked.includes(p.key)),
  ]);
  const tabs = $derived(ordered.slice(0, RENDERED));
  const more = $derived(people.length - Math.min(fits, tabs.length));
  const matches = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return q ? people.filter((p) => `${p.name} ${p.id}`.toLowerCase().includes(q)) : people;
  });
  const about = (p: Person) =>
    `${p.name === p.id ? p.name : `${p.name} (${p.id})`}, ${p.count} ${p.count === 1 ? 'finding' : 'findings'}${p.top ? `, highest ${p.top}` : ''}`;

  /** How many people's tabs are fully visible, leaving room for the button when needed. */
  function measure() {
    if (!nav || !list) return;
    const mapButton = selected === null ? 0 : 130;
    const room = nav.clientWidth - mapButton;
    const start = list.getBoundingClientRect().left;
    const ends = [...list.querySelectorAll('[role=tab]')].map(
      (t) => t.getBoundingClientRect().right - start,
    );
    const everyone = (ends.at(-1) ?? 0) <= room && people.length <= RENDERED;
    const limit = everyone ? Infinity : room - 110;
    fits = Math.max(0, ends.filter((e) => e <= limit).length - 1);
  }
  $effect(() => {
    void [people, selected, picked];
    untrack(measure);
  });
  $effect(() => {
    if (!nav) return;
    const o = new ResizeObserver(measure);
    o.observe(nav);
    return () => o.disconnect();
  });

  /** Arrow keys, Home and End move along the visible tabs. */
  function tabKey(e: KeyboardEvent) {
    const keys = [null, ...tabs.slice(0, fits).map((p) => p.key)];
    const at = keys.indexOf(selected);
    const to = {
      ArrowRight: (at + 1) % keys.length,
      ArrowLeft: (at - 1 + keys.length) % keys.length,
      Home: 0,
      End: keys.length - 1,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    selected = keys[to]!;
    void tick().then(() => list?.querySelector<HTMLElement>('[aria-selected=true]')?.focus());
  }

  async function toggle() {
    open = !open;
    query = '';
    if (open) {
      await tick();
      search?.focus();
    }
  }

  async function pick(key: number) {
    picked = [key, ...picked.filter((k) => k !== key)];
    selected = key;
    open = false;
    await tick();
    list?.querySelector<HTMLElement>('[aria-selected=true]')?.focus();
  }

  function optionKey(e: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step || !options) return;
    e.preventDefault();
    const all = [...options.querySelectorAll<HTMLElement>('[role=option]')];
    const next = all.indexOf(document.activeElement as HTMLElement) + step;
    if (next < 0) search?.focus();
    else all[Math.min(next, all.length - 1)]?.focus();
  }
</script>

<nav bind:this={nav} aria-label="People in these logs" data-testid="user-tabs">
  <div
    class={['tabs', { fade: more > 0 }]}
    role="tablist"
    aria-label="Filter by person"
    tabindex="-1"
    bind:this={list}
    onkeydown={tabKey}
  >
    <button
      type="button"
      role="tab"
      aria-selected={selected === null}
      tabindex={selected === null ? 0 : -1}
      onclick={() => (selected = null)}
      data-testid="tab-all"
    >
      <span>All users</span><span class="n">{total}</span>
    </button>
    {#each tabs as p, i (p.key)}
      <button
        type="button"
        role="tab"
        aria-selected={selected === p.key}
        tabindex={selected === p.key ? 0 : -1}
        aria-hidden={i >= fits && selected !== p.key ? 'true' : undefined}
        aria-label={about(p)}
        title={p.name === p.id ? p.name : `${p.name} · ${p.id}`}
        onclick={() => (selected = p.key)}
        data-testid="tab"
      >
        {#if p.top}<span class="mark" data-sev={p.top}></span>{/if}
        <span class="cut">{p.name}</span><span class="n">{p.count}</span>
      </button>
    {/each}
  </div>
  {#if more > 0}
    <div
      class="more"
      {@attach dismiss(() => (open = false))}
      onkeydown={optionKey}
      role="presentation"
    >
      <button
        type="button"
        class="btn ghost small"
        aria-expanded={open}
        aria-haspopup="listbox"
        onclick={toggle}
        data-testid="tabs-more"
      >
        <span class="num">+{more} more</span><Icon name="chevron" size={14} />
      </button>
      {#if open}
        <div class="menu" data-testid="people">
          <label class="search">
            <span class="sr-only">Find a person</span>
            <Icon name="search" size={14} />
            <input
              class="field"
              type="search"
              placeholder="Find a person"
              bind:value={query}
              bind:this={search}
              data-testid="people-search"
            />
          </label>
          <p class="xs muted num" aria-live="polite">
            {matches.length === people.length
              ? `${people.length} people`
              : `${matches.length} of ${people.length} people`}{matches.length > LISTED
              ? ` · first ${LISTED} shown`
              : ''}
          </p>
          <div class="options" role="listbox" aria-label="People" bind:this={options}>
            {#each matches.slice(0, LISTED) as p (p.key)}
              <button
                type="button"
                role="option"
                class="menu-item"
                aria-selected={selected === p.key}
                aria-label={about(p)}
                title={p.name === p.id ? p.name : `${p.name} · ${p.id}`}
                onclick={() => pick(p.key)}
              >
                {#if p.top}<span class="mark" data-sev={p.top}></span>{:else}<span class="mark none"
                  ></span>{/if}
                <span class="cut grow">{p.name}</span><span class="n">{p.count}</span>
              </button>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  {/if}
  {#if selected !== null}
    <div class="map">
      <button type="button" class="btn small" onclick={onmap} data-testid="open-map">
        <Icon name="globe" />Travel map
      </button>
    </div>
  {/if}
</nav>

<style>
  nav {
    position: relative;
    z-index: 15;
    display: flex;
    height: 38px;
    background: var(--pane);
    border-bottom: 1px solid var(--line);
  }
  .tabs {
    display: flex;
    min-width: 0;
    flex: 1;
    overflow: hidden;
    padding-left: 4px;
  }
  .tabs.fade {
    -webkit-mask-image: linear-gradient(90deg, #000 88%, transparent);
    mask-image: linear-gradient(90deg, #000 88%, transparent);
  }
  [role='tab'] {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    flex: none;
    max-width: 220px;
    padding: 0 12px;
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    background: none;
    color: var(--muted);
    cursor: pointer;
    white-space: nowrap;
  }
  [role='tab']:hover {
    color: var(--text);
    background: var(--pane-2);
  }
  [role='tab'][aria-selected='true'] {
    color: var(--text);
    border-bottom-color: var(--accent);
    font-weight: 600;
  }
  [role='tab']:focus-visible {
    outline-offset: -3px;
  }
  .n {
    font-family: var(--mono);
    font-size: var(--fs-xs);
    font-weight: 400;
    color: var(--muted);
  }
  .more,
  .map {
    position: relative;
    display: flex;
    align-items: center;
    padding: 0 6px;
    border-left: 1px solid var(--line);
  }
  .menu {
    right: 6px;
    top: calc(100% + 4px);
    width: min(340px, 90vw);
    padding: 8px;
    display: grid;
    gap: 6px;
  }
  .options {
    max-height: 288px;
    overflow: auto;
  }
  .grow {
    flex: 1;
  }
  .mark.none {
    background: none;
  }
</style>
