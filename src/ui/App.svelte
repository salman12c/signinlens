<script lang="ts">
  import { onMount } from 'svelte';
  import { BUILD_INFO, EDITION } from '../edition';
  import { pingWorker } from '../worker/client';

  let workerStatus = $state<'starting' | 'ready' | 'failed'>('starting');

  onMount(() => {
    pingWorker()
      .then(() => (workerStatus = 'ready'))
      .catch(() => (workerStatus = 'failed'));
  });
</script>

<main>
  <header>
    <h1>SignInLens <span class="edition">{EDITION}</span></h1>
    <p class="tagline">
      Microsoft's Sign-in diagnostic tells you why a user couldn't log in. SignInLens tells you
      whether the person who did log in should have.
    </p>
  </header>

  <section class="card" aria-live="polite">
    <p>Scaffold build. Analysis arrives in later phases.</p>
    <p>
      Analysis worker: <strong data-testid="worker-status">{workerStatus}</strong>
    </p>
    <p class="muted">
      Commit <code>{BUILD_INFO.commit.slice(0, 12)}</code> · built {BUILD_INFO.builtAt}
    </p>
  </section>

  <footer class="muted">
    Your files never leave this tab. Not affiliated with or endorsed by Microsoft.
  </footer>
</main>

<style>
  main {
    max-width: 960px;
    margin: 0 auto;
    padding: 2rem 1.25rem;
  }
  h1 {
    margin: 0 0 0.25rem;
    font-size: 1.75rem;
  }
  .edition {
    font-size: 0.8rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--accent);
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 0.1rem 0.6rem;
    vertical-align: middle;
  }
  .tagline {
    color: var(--text-muted);
    margin: 0 0 1.5rem;
  }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 1rem 1.25rem;
  }
  .muted {
    color: var(--text-muted);
  }
  footer {
    margin-top: 2rem;
    font-size: 0.85rem;
  }
</style>
