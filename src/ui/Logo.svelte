<script lang="ts">
  /** "Sweep lens": a magnifying glass with a radar sweep and a bug in it. */
</script>

<svg width="22" height="22" viewBox="0 0 32 32" role="img" aria-label="SignInLens logo">
  <circle cx="13.5" cy="13.5" r="9.5" fill="none" stroke="currentColor" stroke-width="3" />
  <path d="M20.4 20.4L27.5 27.5" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" />
  <path class="a" d="M13.5 13.5V6.5A7 7 0 0 1 20.08 11.11Z" />
  <ellipse class="a" cx="10.3" cy="16.4" rx="1.9" ry="2.4" />
  <path class="legs" d="M9.5 14l-1-1.5M11.1 14l1-1.5" stroke-width="1.1" stroke-linecap="round" />
</svg>

<style>
  svg {
    flex: none;
  }
  .a {
    fill: var(--accent);
  }
  .legs {
    stroke: var(--accent);
  }
</style>
