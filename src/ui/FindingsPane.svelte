<script lang="ts">
  /** Middle pane: search, severity switches and the list of findings. */
  import type { Finding } from '../core/rules/types';
  import type { Severity } from '../core/rules/scoring';
  import { plural, when } from './format';
  import Icon from './Icon.svelte';
  import { SEV_ORDER, SEVERITY_LABEL, type Person } from './people';

  interface Props {
    loaded: boolean;
    /** Findings for the selected person, before search and severity. */
    findings: Finding[];
    visible: Finding[];
    selectedId: string | null;
    query: string;
    show: Record<Severity, boolean>;
    /** Set when the logs hold one person: their name goes here instead of in tabs. */
    person: Person | null;
    /** Name per user ID, when rows name the person. */
    names: ReadonlyMap<string, string> | null;
    onselect: (id: string) => void;
    onmap: () => void;
  }
  let {
    loaded,
    findings,
    visible,
    selectedId,
    query = $bindable(),
    show = $bindable(),
    person,
    names,
    onselect,
    onmap,
  }: Props = $props();

  const counts = $derived.by(() => {
    const c: Record<Severity, number> = { high: 0, medium: 0, low: 0, info: 0 };
    for (const f of findings) c[f.severity]++;
    return c;
  });
  const who = (f: Finding) =>
    f.user !== null
      ? (names?.get(f.user) ?? f.user)
      : f.users.length === 1
        ? (names?.get(f.users[0]!) ?? f.users[0]!)
        : plural(f.users.length, 'person').replace('persons', 'people');
  const initials = (p: Person) =>
    p.name
      .split(/[\s.@_-]+/)
      .slice(0, 2)
      .map((s) => s.charAt(0).toUpperCase())
      .join('');

  /** Arrow keys move through the list. */
  function key(e: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const at = visible.findIndex((f) => f.id === selectedId);
    const next = visible[Math.max(0, Math.min(visible.length - 1, at + step))];
    if (!next) return;
    onselect(next.id);
    document.getElementById(`f-${next.id}`)?.focus();
  }
</script>

<section class="pane" aria-labelledby="find-h">
  <div class="pane-head">
    <h2 id="find-h" class="lbl">Findings</h2>
    {#if loaded}
      <span class="num sm muted" data-testid="finding-total">
        {visible.length === findings.length
          ? findings.length
          : `${visible.length} of ${findings.length}`}
      </span>
    {/if}
  </div>
  {#if person}
    <div class="person" data-testid="person">
      <span class="initials" aria-hidden="true">{initials(person)}</span>
      <div class="who">
        <span class="cut"><strong>{person.name}</strong></span>
        <span class="mono xs muted cut">
          {person.id === person.name ? '' : `${person.id} · `}{plural(person.count, 'finding')}
        </span>
      </div>
      <button type="button" class="btn small" onclick={onmap} data-testid="open-map">
        <Icon name="globe" />Travel map
      </button>
    </div>
  {/if}
  {#if loaded}
    <div class="filters">
      <label class="search">
        <span class="sr-only">Search findings</span>
        <Icon name="search" size={14} />
        <input
          class="field"
          type="search"
          placeholder="Search"
          bind:value={query}
          data-testid="filter"
        />
      </label>
      <div class="chips" role="group" aria-label="Severity">
        {#each SEV_ORDER as s (s)}
          <button
            type="button"
            class="chip"
            aria-pressed={show[s]}
            onclick={() => (show = { ...show, [s]: !show[s] })}
            data-testid="show-{s}"
          >
            <span class="mark" data-sev={s}></span>{SEVERITY_LABEL[s]}
            <span class="num muted" data-testid="count-{s}">{counts[s]}</span>
          </button>
        {/each}
      </div>
    </div>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <ul class="pane-body" aria-label="Findings" data-testid="findings-list" onkeydown={key}>
      {#each visible as f (f.id)}
        <li data-rule={f.ruleId} data-severity={f.severity}>
          <button
            type="button"
            id="f-{f.id}"
            aria-current={f.id === selectedId ? 'true' : undefined}
            onclick={() => onselect(f.id)}
          >
            <span class="top">
              <span class="sev" data-sev={f.severity}>
                <span class="mark" data-sev={f.severity}></span>{SEVERITY_LABEL[f.severity]}<b>
                  {f.score}
                </b>
              </span>
              <span class="mono xs muted">{f.ruleId}</span>
              <span class="mono num xs muted time">{when(f.first, f.last)}</span>
            </span>
            <span class="title">
              <strong>{f.title}</strong>
              {#if names}<span class="who-row">· {who(f)}</span>{/if}
            </span>
            <span class="summary sm muted">{f.summary}</span>
          </button>
        </li>
      {:else}
        <li class="empty muted">
          {findings.length ? 'No findings match.' : 'Nothing stood out under the rules that ran.'}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="empty muted">Findings appear here once a sign-in export is added.</p>
  {/if}
</section>

<style>
  .person {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--line);
  }
  .initials {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    flex: none;
    border-radius: 50%;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: var(--fs-sm);
    font-weight: 700;
  }
  .who {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--line);
  }
  .search {
    flex: 1 1 180px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 24px;
    padding: 0 8px;
    border-radius: 999px;
    border: 1px solid var(--line-2);
    background: none;
    font-size: var(--fs-sm);
    cursor: pointer;
  }
  .chip[aria-pressed='false'] {
    border-style: dashed;
    color: var(--muted);
    text-decoration: line-through;
  }
  ul {
    list-style: none;
    padding: 0;
  }
  li > button {
    display: flex;
    flex-direction: column;
    gap: 3px;
    width: 100%;
    padding: 9px 12px;
    border: 0;
    border-bottom: 1px solid var(--line);
    border-radius: 0;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  li > button:hover {
    background: var(--pane-2);
  }
  li > button[aria-current] {
    background: var(--sel);
    box-shadow: inset 3px 0 0 var(--accent);
  }
  li > button:focus-visible {
    outline-offset: -2px;
  }
  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 8px;
  }
  .title {
    overflow-wrap: anywhere;
  }
  .who-row {
    color: var(--text-2);
  }
  .summary {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .time {
    margin-left: auto;
    white-space: nowrap;
  }
  .empty {
    padding: 28px;
    text-align: center;
  }
</style>
