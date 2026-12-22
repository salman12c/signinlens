<script lang="ts">
  /** The one bar: what this is, what is loaded, and the switches that apply to everything. */
  import { EDITION } from '../edition';
  import { dismiss } from './dismiss';
  import Icon from './Icon.svelte';
  import Logo from './Logo.svelte';

  interface Props {
    summary: string;
    redact: boolean;
    theme: 'light' | 'dark';
    /** Name of the person the exports are limited to. */
    person: string | null;
    canExport: boolean;
    onexport: (kind: 'markdown' | 'csv' | 'share') => void;
  }
  let {
    summary,
    redact = $bindable(),
    theme = $bindable(),
    person,
    canExport,
    onexport,
  }: Props = $props();

  let open = $state(false);
  const EXPORTS = [
    {
      kind: 'markdown',
      icon: 'markdown',
      title: 'Markdown report',
      text: 'Findings, explanations and rows.',
    },
    { kind: 'csv', icon: 'csv', title: 'Findings CSV', text: 'One row per finding.' },
    {
      kind: 'share',
      icon: 'shield',
      title: 'Share-safe report',
      text: 'Markdown with names and IPs redacted.',
    },
  ] as const;
  const themeLabel = $derived(`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
</script>

<header>
  <Logo />
  <h1>SignInLens</h1>
  <span class="badge" data-testid="edition">{EDITION === 'full' ? 'Full' : 'Lite'}</span>
  <span class="summary mono num sm muted cut" data-testid="file-summary" title={summary}>
    {summary}
  </span>
  <div class="right">
    <span
      class="offline sm muted"
      title="Nothing leaves this tab. The page itself blocks network access."
    >
      <Icon name="lock" size={14} />Offline
    </span>
    <button
      type="button"
      role="switch"
      aria-checked={redact}
      class="btn ghost"
      onclick={() => (redact = !redact)}
      data-testid="redact"
    >
      <span class="switch" aria-hidden="true"></span>Redact
    </button>
    <div class="export" {@attach dismiss(() => (open = false))}>
      <button
        type="button"
        class="btn ghost"
        aria-expanded={open}
        aria-haspopup="true"
        disabled={!canExport}
        onclick={() => (open = !open)}
        data-testid="export"
      >
        <Icon name="download" />Export
      </button>
      {#if open}
        <div class="menu" role="group" aria-label="Export">
          {#if person}<p class="xs muted cut only">Findings for {person}</p>{/if}
          {#each EXPORTS as x (x.kind)}
            <button
              type="button"
              class="menu-item"
              onclick={() => {
                open = false;
                onexport(x.kind);
              }}
              data-testid="export-{x.kind}"
            >
              <Icon name={x.icon} />
              <span><strong>{x.title}</strong><br /><span class="sm muted">{x.text}</span></span>
            </button>
          {/each}
        </div>
      {/if}
    </div>
    <button
      type="button"
      class="btn ghost icon"
      aria-label={themeLabel}
      title={themeLabel}
      onclick={() => (theme = theme === 'dark' ? 'light' : 'dark')}
      data-testid="theme"
    >
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  </div>
</header>

<style>
  header {
    position: relative;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 44px;
    padding: 0 14px;
    background: var(--pane);
    border-bottom: 1px solid var(--line);
  }
  h1 {
    font-size: var(--fs-lg);
    letter-spacing: -0.01em;
  }
  .summary {
    margin-left: 6px;
    padding-left: 14px;
    border-left: 1px solid var(--line);
  }
  .right {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .offline {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 0 8px;
  }
  .switch {
    position: relative;
    width: 30px;
    height: 17px;
    border-radius: 999px;
    background: var(--line-2);
  }
  .switch::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: var(--pane);
    transition: transform 0.15s;
  }
  [aria-checked='true'] > .switch {
    background: var(--redact);
  }
  [aria-checked='true'] > .switch::after {
    transform: translateX(13px);
  }
  .export {
    position: relative;
  }
  .menu {
    right: 0;
    top: calc(100% + 6px);
    width: 300px;
    padding: 6px;
  }
  .menu-item {
    align-items: flex-start;
    color: var(--text);
  }
  .only {
    padding: 4px 10px;
  }
  .icon {
    width: 30px;
    padding: 0;
    justify-content: center;
  }
  @media (max-width: 760px) {
    header {
      flex-wrap: wrap;
      height: auto;
      padding: 6px 10px;
    }
    .summary {
      order: 3;
      flex-basis: 100%;
      border: 0;
      margin: 0;
      padding: 0;
    }
    .offline {
      display: none;
    }
  }
</style>
