<script lang="ts">
  /** Collapsible query for the rows behind a finding, for Sentinel or Defender. */
  import { kqlFor, type KqlTarget } from '../core/report/kql';
  import type { Finding } from '../core/rules/types';
  import { copyText } from './clipboard';
  import Icon from './Icon.svelte';
  import { kqlTokens } from './kql-tokens';

  let { finding, redacted }: { finding: Finding; redacted: boolean } = $props();
  let target = $state<KqlTarget>('sentinel');
  let open = $state(false);
  let copied = $state<'idle' | 'ok' | 'failed'>('idle');

  const query = $derived(kqlFor(finding.pivot, target, { title: finding.title, redacted }));
  /** Each line keeps its line break, so selecting the text by hand copies it intact. */
  const lines = $derived(query.split('\n').map((l) => `${l}\n`));
  const TARGETS: [KqlTarget, string][] = [
    ['sentinel', 'Sentinel'],
    ['defender', 'Defender'],
  ];

  async function copy() {
    copied = (await copyText(query)) ? 'ok' : 'failed';
    if (copied === 'failed') open = true;
    setTimeout(() => (copied = 'idle'), 1800);
  }
</script>

<div class="sec kql">
  <details bind:open>
    <summary class="sm" data-testid="kql-toggle">
      <strong>KQL for these rows</strong>
      <span class="muted">· {target === 'sentinel' ? 'Sentinel' : 'Defender'}</span>
    </summary>
    <div class="targets xs" role="radiogroup" aria-label="Query for">
      {#each TARGETS as [id, name] (id)}
        <label>
          <input type="radio" bind:group={target} value={id} data-testid="kql-{id}" />{name}
        </label>
      {/each}
    </div>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <pre data-testid="kql" tabindex="0">{#each lines as line, i (i)}<span class="ln"
          >{#each kqlTokens(line) as t, j (j)}<span class={t.kind}>{t.text}</span>{/each}</span
        >{/each}</pre>
  </details>
  <button type="button" class="btn ghost small copy" onclick={copy} data-testid="kql-copy">
    <Icon name={copied === 'ok' ? 'check' : 'copy'} size={12} />
    <span aria-live="polite">
      {copied === 'ok' ? 'Copied' : copied === 'failed' ? 'Copy blocked' : 'Copy'}
    </span>
  </button>
</div>

<style>
  .kql {
    position: relative;
    display: block;
    border-bottom: 0;
  }
  summary {
    cursor: pointer;
    padding-right: 80px;
  }
  .copy {
    position: absolute;
    top: 11px;
    right: 12px;
  }
  .targets {
    display: flex;
    gap: 14px;
    margin: 8px 0;
  }
  .targets label {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  pre {
    counter-reset: line;
    padding: 10px 12px 10px 0;
    overflow: auto;
    max-height: 340px;
    font-size: 11.5px;
    line-height: 1.6;
    background: var(--code-bg);
    color: var(--code-fg);
    border-radius: var(--r);
  }
  .ln::before {
    counter-increment: line;
    content: counter(line);
    display: inline-block;
    width: 30px;
    padding-right: 10px;
    text-align: right;
    color: var(--code-muted);
  }
  .comment,
  .operator {
    color: var(--code-muted);
  }
  .comment {
    font-style: italic;
  }
  .string {
    color: var(--code-str);
  }
  .number {
    color: var(--code-num);
  }
  .keyword {
    color: var(--code-kw);
  }
  .function {
    color: var(--code-fn);
  }
</style>
