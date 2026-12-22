<script lang="ts">
  /**
   * What this build is and how to check the privacy claims. A page can't hash its own bytes
   * (connect-src 'none' stops it reading itself), so it states its identity and gives the
   * commands to check it from outside.
   */
  import worldMap from 'virtual:sil-map';
  import { BUILD_INFO } from '../edition';
  import { dataAgeDays, dataDate, datasets } from './data-info';
  import Icon from './Icon.svelte';

  let { onclose }: { onclose: () => void } = $props();
  let dialog = $state<HTMLDialogElement | null>(null);
  $effect(() => dialog?.showModal());

  const b = BUILD_INFO;
  const repo = b.sourceRepo.replace(/^https:\/\/github\.com\//, '');
  const owner = repo.split('/')[0] ?? '';
  const site = `${owner}.github.io/${b.edition === 'lite' ? 'signinlens-lite' : 'signinlens'}/`;
  const age = dataAgeDays();
</script>

<!-- A press on the backdrop lands on the dialog itself; keyboard users have Escape and the button. -->
<dialog
  bind:this={dialog}
  aria-labelledby="v-h"
  {onclose}
  onclick={(e) => {
    if (e.target === dialog) dialog?.close();
  }}
>
  <article data-testid="verify">
    <div class="head">
      <h2 id="v-h">Verify this build</h2>
      <button
        type="button"
        class="btn ghost"
        aria-label="Close"
        onclick={() => dialog?.close()}
        data-testid="verify-close"
      >
        <Icon name="x" />
      </button>
    </div>
    <p>
      SignInLens reads your exports inside this browser tab. The page forbids itself every network
      connection (<code>connect-src 'none'</code> in its Content Security Policy) and uses no storage,
      so the files you load can't be sent anywhere or kept after you close the tab.
    </p>

    <section aria-labelledby="b-h">
      <h3 id="b-h">This build</h3>
      <dl class="kv">
        <dt>Edition</dt>
        <dd>{b.edition}</dd>
        <dt>Version</dt>
        <dd class="mono">{b.version}</dd>
        <dt>Release tag</dt>
        <dd class="mono">{b.tag ?? 'none (development build)'}</dd>
        <dt>Commit</dt>
        <dd class="mono">{b.commit}</dd>
        <dt>Built</dt>
        <dd class="mono">{b.builtAt}</dd>
        <dt>Source</dt>
        <dd class="mono">github.com/{repo}</dd>
      </dl>
    </section>

    <section aria-labelledby="c-h">
      <h3 id="c-h">In your browser</h3>
      <ol>
        <li>
          Open the developer tools and the Network tab, then load your files: no requests appear.
        </li>
        <li>
          Look for the <code>Content-Security-Policy</code> meta tag in the page source: it includes
          <code>connect-src 'none'</code>.
        </li>
        <li>
          Or save this page, disconnect from the network, and open the saved file: it works the
          same.
        </li>
      </ol>
    </section>

    {#if b.tag}
      <section aria-labelledby="r-h">
        <h3 id="r-h">From a terminal</h3>
        <p>
          Download this release's file, check GitHub built it from the tagged source, and compare it
          with what the website serves:
        </p>
        <pre>gh release download {b.tag} --repo {repo} --pattern 'signinlens-*.html' --pattern SHA256SUMS
gh attestation verify signinlens-{b.edition}.html --repo {repo}
sha256sum -c SHA256SUMS
curl -s --proto-default https {site} | sha256sum</pre>
        <p class="muted">
          The last hash should match the <code>signinlens-{b.edition}.html</code> line in SHA256SUMS.
        </p>
      </section>
    {/if}

    <section aria-labelledby="d-h">
      <h3 id="d-h">Bundled data</h3>
      <p>
        Retrieved {dataDate ?? 'unknown'}{age !== null ? ` (${age} days ago)` : ''}. Nothing is
        downloaded at run time.
      </p>
      <div class="scroll">
        <table data-testid="datasets">
          <thead>
            <tr>
              <th scope="col">Dataset</th>
              <th scope="col">Licence</th>
              <th scope="col">Retrieved / version</th>
              <th scope="col">SHA-256</th>
            </tr>
          </thead>
          <tbody>
            {#each datasets as d (d.id)}
              <tr>
                <td>{d.title}<br /><span class="mono muted">{d.source}</span></td>
                <td>{d.licence}<br /><span class="mono muted">{d.licenceUrl}</span></td>
                <td class="mono">{d.retrieved}</td>
                <td class="mono hash" title={d.sha256}>{d.sha256}</td>
              </tr>
            {/each}
            <tr>
              <td>
                {worldMap.info.title}<br /><span class="mono muted">naturalearthdata.com</span>
              </td>
              <td>{worldMap.info.licence}</td>
              <td class="mono">{worldMap.info.version}</td>
              <td class="mono hash">{worldMap.info.sha256}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section aria-labelledby="n-h">
      <h3 id="n-h">What this tool can't see</h3>
      <p>
        Only what the export contains. Findings say a pattern is consistent with something; they
        don't prove it.
      </p>
    </section>
  </article>
</dialog>

<style>
  dialog {
    width: min(760px, calc(100vw - 32px));
    max-height: calc(100vh - 48px);
    margin: auto;
    padding: 0;
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--pane);
    color: var(--text);
    box-shadow: var(--shadow);
  }
  article {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    padding: 16px 20px 24px;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  h2 {
    font-size: var(--fs-xl);
  }
  h3 {
    font-size: var(--fs-sm);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
    margin-bottom: 6px;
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
  ol {
    padding-left: 1.4em;
  }
  .scroll {
    overflow-x: auto;
    margin-top: 6px;
  }
  table {
    border-collapse: collapse;
    font-size: var(--fs-sm);
  }
  th,
  td {
    text-align: left;
    padding: 3px 10px 3px 0;
    border-bottom: 1px solid var(--line);
    vertical-align: top;
  }
  td {
    overflow-wrap: anywhere;
  }
  .hash {
    word-break: break-all;
    min-width: 22ch;
  }
  pre {
    margin-top: 6px;
    background: var(--code-bg);
    color: var(--code-fg);
    padding: 10px 12px;
    border-radius: var(--r);
    overflow: auto;
  }
</style>
