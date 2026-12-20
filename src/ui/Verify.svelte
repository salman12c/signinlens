<script lang="ts">
  /**
   * What this build is and how to check the privacy claims. A page can't hash its own bytes
   * (connect-src 'none' stops it reading itself), so it states its identity and gives the
   * commands to check it from outside.
   */
  import { BUILD_INFO } from '../edition';

  const b = BUILD_INFO;
  const repo = b.sourceRepo.replace(/^https:\/\/github\.com\//, '');
</script>

<article data-testid="verify">
  <h2>Check the privacy claims yourself</h2>
  <p>
    SignInLens reads your exports inside this browser tab. The page forbids itself every network
    connection (<code>connect-src 'none'</code> in its Content Security Policy) and uses no storage, so
    the files you load can't be sent anywhere or kept after you close the tab.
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
      <dd><a href={b.sourceRepo} target="_blank" rel="noopener noreferrer">{repo}</a></dd>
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
        Or save this page, disconnect from the network, and open the saved file: it works the same.
      </li>
    </ol>
  </section>

  {#if b.tag}
    <section aria-labelledby="r-h">
      <h3 id="r-h">From a terminal</h3>
      <p>Download this release's file and check it was built from the tagged source by GitHub:</p>
      <pre>gh release download {b.tag} --repo {repo}
gh attestation verify signinlens-{b.edition}.html --repo {repo}
sha256sum -c SHA256SUMS --ignore-missing</pre>
    </section>
  {/if}

  <section aria-labelledby="n-h">
    <h3 id="n-h">What this tool can't see</h3>
    <p>
      Only what the export contains. Findings say a pattern is consistent with something; they don't
      prove it. Confirm in your tenant before acting.
    </p>
  </section>
</article>

<style>
  article {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    max-width: 80ch;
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
    grid-template-columns: max-content 1fr;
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
  pre {
    margin-top: 6px;
    background: var(--code-bg);
    color: var(--code-fg);
    padding: 10px 12px;
    border-radius: 3px;
    overflow: auto;
  }
</style>
