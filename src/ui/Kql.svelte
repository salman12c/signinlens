<script lang="ts">
  /** Ready-to-paste hunting query for a finding, with a target switch and a copy button. */
  import { kqlFor, type KqlTarget } from '../core/report/kql';
  import type { Finding } from '../core/rules/types';

  let { finding, redacted }: { finding: Finding; redacted: boolean } = $props();
  let target = $state<KqlTarget>('sentinel');
  let copied = $state<'idle' | 'ok' | 'failed'>('idle');
  let pre = $state<HTMLPreElement | null>(null);

  const query = $derived(kqlFor(finding.pivot, target, { title: finding.title, redacted }));

  async function copy() {
    try {
      await navigator.clipboard.writeText(query);
      copied = 'ok';
    } catch {
      // Clipboard can be unavailable (some file:// contexts): select the text instead.
      if (pre) {
        const range = document.createRange();
        range.selectNodeContents(pre);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
      copied = 'failed';
    }
    setTimeout(() => (copied = 'idle'), 2000);
  }
</script>

<div class="kql">
  <div class="row" role="radiogroup" aria-label="Query target">
    <label>
      <input type="radio" bind:group={target} value="sentinel" data-testid="kql-sentinel" />
      Sentinel / Log Analytics
    </label>
    <label>
      <input type="radio" bind:group={target} value="defender" data-testid="kql-defender" />
      Defender XDR
    </label>
    <span class="spacer"></span>
    <button type="button" onclick={copy} data-testid="kql-copy">Copy</button>
    <span class="muted" aria-live="polite">
      {copied === 'ok' ? 'Copied' : copied === 'failed' ? 'Selected: press Ctrl+C' : ''}
    </span>
  </div>
  <pre bind:this={pre} data-testid="kql">{query}</pre>
</div>

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 14px;
    margin-bottom: 6px;
  }
  .spacer {
    flex: 1;
  }
  pre {
    background: var(--code-bg);
    color: var(--code-fg);
    padding: 10px 12px;
    border-radius: 3px;
    overflow: auto;
    max-height: 340px;
    white-space: pre;
  }
</style>
