<script lang="ts">
  /**
   * SignInLens: one bar, tabs for people, three panes. Files on the left, findings in the middle,
   * the selected finding on the right. Every value shown comes from the worker, already redacted
   * when Redact is on. Adding, removing or changing anything reads the files again.
   */
  import { onMount } from 'svelte';
  import rules from 'virtual:sil-rules';
  import { BUILD_INFO, EDITION } from '../edition';
  import { LIMITS_NOTICE_SHORT } from '../core/report/notice';
  import { AnalysisClient, type LoadOutcome } from '../worker/client';
  import { checkFile } from '../core/schema/check-file';
  import type { CoverageReport, Slot } from '../core/schema/coverage';
  import type { Progress } from '../core/pipeline';
  import type { UserEntry } from '../core/report/users';
  import type { Finding } from '../core/rules/types';
  import type { Severity } from '../core/rules/scoring';
  import { STALE_AFTER_DAYS, dataAgeDays, dataDate } from './data-info';
  import type { AddedFile } from './files';
  import FilesPane from './FilesPane.svelte';
  import FindingDetail from './FindingDetail.svelte';
  import FindingsPane from './FindingsPane.svelte';
  import { dates, num, plural, saveText } from './format';
  import Icon from './Icon.svelte';
  import { countFindings } from './people';
  import TopBar from './TopBar.svelte';
  import TravelMap from './TravelMap.svelte';
  import UserTabs from './UserTabs.svelte';
  import Verify from './Verify.svelte';

  const client = new AnalysisClient();
  const dataAge = dataAgeDays();

  let worker = $state<'starting' | 'ready' | 'failed'>('starting');
  let theme = $state<'light' | 'dark'>(
    window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  );
  let files = $state<AddedFile[]>([]);
  let trusted = $state('');
  let running = $state(false);
  let progress = $state<Progress | null>(null);
  let coverage = $state<CoverageReport | null>(null);
  let outcome = $state<LoadOutcome | null>(null);
  let redact = $state(false);
  let findings = $state.raw<Finding[]>([]);
  let users = $state.raw<UserEntry[]>([]);
  let person = $state<number | null>(null);
  let chosen = $state<string | null>(null);
  let query = $state('');
  let show = $state<Record<Severity, boolean>>({ high: true, medium: true, low: true, info: true });
  let mapFor = $state<number | null>(null);
  let verify = $state(false);
  let exportError = $state<string | null>(null);

  $effect(() => {
    document.documentElement.dataset.theme = theme;
  });
  onMount(() => {
    client.ping().then((ok) => (worker = ok ? 'ready' : 'failed'));
  });

  // ----- Files -----
  let nextId = 1;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let run = 0;

  async function add(incoming: File[]) {
    for (const file of incoming) {
      const same = (f: AddedFile) =>
        f.file.name === file.name &&
        f.file.size === file.size &&
        f.file.lastModified === file.lastModified;
      if (files.some(same)) continue;
      const id = nextId++;
      files.push({
        id,
        file,
        state: 'checking',
        kind: null,
        slot: 'interactive',
        named: true,
        reason: null,
        columns: [],
        rows: null,
      });
      void checkFile(file.name, file, EDITION).then((c) => {
        const f = files.find((x) => x.id === id);
        if (!f) return;
        if (c.ok) Object.assign(f, { state: 'ok', kind: c.kind, slot: c.slot, named: c.named });
        else Object.assign(f, { state: 'bad', reason: c.reason, columns: c.columns });
        if (c.ok) changed();
      });
    }
  }

  function remove(id: number) {
    const f = files.find((x) => x.id === id);
    files = files.filter((x) => x.id !== id);
    if (f?.state === 'ok') changed();
  }

  /** Reads the files again shortly, so that several files dropped together are read once. */
  function changed() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (files.some((f) => f.state === 'checking')) changed();
      else void analyse();
    }, 80);
  }

  function reset() {
    [outcome, coverage, progress] = [null, null, null];
    [findings, users] = [[], []];
    [person, chosen, mapFor, exportError] = [null, null, null, null];
    for (const f of files) f.rows = null;
  }

  async function analyse() {
    const mine = ++run;
    reset();
    const usable = files.filter((f) => f.state === 'ok');
    const logs = usable.filter((f) => f.kind !== 'rangePack');
    if (!logs.some((f) => f.kind === 'signins' && f.slot === 'interactive')) {
      running = false;
      client.clear();
      return;
    }
    running = true;
    const pack = usable.findLast((f) => f.kind === 'rangePack');
    const rangePack = pack && EDITION === 'full' ? await pack.file.text() : undefined;
    if (mine !== run) return;
    const result = await client.load(
      logs.map((f) => ({ name: f.file.name, slot: f.slot, file: f.file })),
      {
        onCoverage: (c) => mine === run && (coverage = c),
        onProgress: (p) => mine === run && (progress = p),
      },
      { allowlist: trusted.trim() ? trusted : undefined, rangePack },
    );
    if (mine !== run) return;
    running = false;
    outcome = result;
    if (result.status !== 'done') return;
    // The worker reports files in the order they were sent.
    result.summary.files.forEach((s, i) => {
      const f = files.find((x) => x.id === logs[i]?.id);
      if (f) f.rows = s.rows;
    });
  }

  // ----- Findings -----
  const done = $derived(outcome?.status === 'done' ? outcome.summary : null);

  $effect(() => {
    const on = redact;
    if (!done) return;
    let stale = false;
    client
      .query({ kind: 'findings', redact: on })
      .then((r) => {
        if (!stale) [findings, users] = [r.findings, r.users];
      })
      .catch((e: unknown) => {
        if (stale) return;
        [findings, users] = [[], []];
        exportError = e instanceof Error ? e.message : String(e);
      });
    return () => {
      stale = true;
    };
  });

  const people = $derived(countFindings(users, findings));
  const names = $derived(new Map(people.map((p) => [p.id, p.name])));
  const only = $derived(people.length === 1 ? people[0]! : null);
  const selected = $derived(
    person === null ? only : (people.find((p) => p.key === person) ?? null),
  );
  const theirs = $derived(
    selected && !only ? findings.filter((f) => f.users.includes(selected.id)) : findings,
  );
  const visible = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return theirs.filter(
      (f) =>
        show[f.severity] &&
        (!q ||
          [
            f.title,
            f.summary,
            f.ruleId,
            ...f.users,
            ...f.users.map((u) => names.get(u) ?? ''),
          ].some((s) => s.toLowerCase().includes(q))),
    );
  });
  /** The chosen finding while it is in the list, else the first one. */
  const current = $derived(visible.find((f) => f.id === chosen) ?? visible[0] ?? null);

  const summary = $derived.by(() => {
    if (!done) return running ? 'Reading…' : files.length ? '' : 'No files yet';
    const rows = done.files.reduce((n, f) => n + f.rows, 0);
    const parts = [
      plural(done.files.length, 'file'),
      `${num(rows)} rows`,
      dates(done.first, done.last),
    ];
    if (people.length)
      parts.push(people.length === 1 ? '1 person' : `${num(people.length)} people`);
    return parts.join(' · ');
  });

  async function download(kind: 'markdown' | 'csv' | 'share') {
    exportError = null;
    try {
      const r = await client.query({
        kind: 'export',
        format: kind === 'csv' ? 'csv' : 'markdown',
        user: only ? null : person,
        redact: redact || kind === 'share',
      });
      saveText(r.filename, r.mime, r.text);
    } catch (e) {
      exportError = e instanceof Error ? e.message : String(e);
    }
  }
  const mapPerson = $derived(mapFor === null ? null : people.find((p) => p.key === mapFor));
</script>

<!-- A file dropped beside the drop area must not replace the page. -->
<svelte:window ondragover={(e) => e.preventDefault()} ondrop={(e) => e.preventDefault()} />

<div class="app" data-worker={worker} data-testid="app">
  <TopBar
    {summary}
    bind:redact
    bind:theme
    person={only ? null : (selected?.name ?? null)}
    canExport={!!done}
    onexport={download}
  />
  <div>
    {#if redact}
      <p class="redaction sm" role="status" data-testid="redaction-on">
        <Icon name="eyeOff" size={14} /><strong>Redaction on.</strong> Names and IP addresses are replaced
        everywhere, including exports.
      </p>
    {/if}
    {#if dataAge !== null && dataAge > STALE_AFTER_DAYS}
      <p class="notice sm" role="status" data-testid="stale">
        This build's network data is from {dataDate}, {dataAge} days ago. VPN, hosting and Tor matches
        may be out of date. Newer releases carry newer data.
      </p>
    {/if}
    {#if worker === 'failed'}
      <p class="notice bad sm" role="alert">
        This browser didn't start the part that reads files, so nothing can be analysed here.
      </p>
    {/if}
    {#if exportError}<p class="notice bad sm" role="alert">{exportError}</p>{/if}
    {#if people.length > 1}
      <UserTabs
        {people}
        total={findings.length}
        bind:selected={person}
        onmap={() => (mapFor = person)}
      />
    {/if}
  </div>

  <main>
    <FilesPane
      {files}
      {redact}
      {running}
      {progress}
      {outcome}
      {done}
      {coverage}
      ruleCount={rules.length}
      {trusted}
      onadd={add}
      onremove={remove}
      onslot={(id: number, slot: Slot) => {
        const f = files.find((x) => x.id === id);
        if (f) f.slot = slot;
        changed();
      }}
      ontrusted={(text) => {
        trusted = text;
        changed();
      }}
      oncancel={() => client.cancel()}
      onrerun={changed}
    />
    <FindingsPane
      loaded={!!done}
      findings={theirs}
      {visible}
      selectedId={current?.id ?? null}
      bind:query
      bind:show
      person={only}
      names={people.length > 1 && person === null ? names : null}
      onselect={(id) => (chosen = id)}
      onmap={() => (mapFor = only?.key ?? null)}
    />
    <section class="pane" aria-label="Details">
      {#if current}
        <FindingDetail
          finding={current}
          {client}
          {redact}
          nameOf={(id) => names.get(id) ?? id}
          only={only ? null : (selected?.id ?? null)}
          onmap={(id) => (mapFor = people.find((p) => p.id === id)?.key ?? null)}
        />
      {:else}
        <div class="pane-head"><h2 class="lbl">Details</h2></div>
        {#if !done && !running}
          <div class="intro">
            <h3>Entra ID sign-in exports, explained</h3>
            <p>
              SignInLens reads the CSV files that the Entra admin center exports from its sign-in
              logs, and describes in plain English what stands out in them.
            </p>
            <p class="muted">
              Files are read inside this tab. Nothing is uploaded or stored, and closing the tab
              forgets them.
            </p>
          </div>
        {/if}
      {/if}
    </section>
  </main>

  <footer class="xs muted">
    <span class="mono" data-testid="version">
      SignInLens {BUILD_INFO.version} · network data {dataDate ?? 'undated'}
    </span>
    <button type="button" onclick={() => (verify = true)} data-testid="verify-open">
      Verify this build
    </button>
    <span class="limits" data-testid="limits-notice">{LIMITS_NOTICE_SHORT}</span>
    <span>Not affiliated with or endorsed by Microsoft.</span>
    <span class="github" title="github.com/{BUILD_INFO.sourceRepo}" data-testid="github">
      <Icon name="code" size={14} />GitHub
    </span>
  </footer>
</div>

{#if mapPerson}
  {#key mapPerson.key}
    <TravelMap
      {client}
      user={mapPerson.key}
      name={mapPerson.name}
      {redact}
      onclose={() => (mapFor = null)}
    />
  {/key}
{/if}
{#if verify}<Verify onclose={() => (verify = false)} />{/if}

<style>
  .app {
    display: grid;
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    grid-template-columns: minmax(0, 1fr);
    height: 100vh;
  }
  main {
    display: grid;
    /* The list is scanned, the details are read: the details get the room. */
    grid-template-columns: 256px clamp(300px, 30vw, 460px) minmax(0, 1fr);
    gap: 1px;
    min-height: 0;
    background: var(--line);
  }
  .redaction,
  .notice {
    padding: 5px 14px;
    border-bottom: 1px solid var(--line);
  }
  .redaction {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--text-2);
    border-color: var(--redact);
    background: repeating-linear-gradient(
      135deg,
      color-mix(in srgb, var(--redact) 14%, var(--pane)) 0 10px,
      var(--pane) 10px 20px
    );
  }
  .redaction :global(.ic) {
    color: var(--redact);
  }
  .notice {
    color: var(--warn);
    background: var(--warn-bg);
  }
  .notice.bad {
    color: var(--fail);
    background: var(--err-bg);
  }
  .intro {
    display: grid;
    gap: 10px;
    padding: 16px;
    line-height: 1.6;
  }
  .intro h3 {
    font-size: var(--fs-lg);
  }
  footer {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px 16px;
    min-height: 30px;
    padding: 4px 14px;
    border-top: 1px solid var(--line);
    background: var(--pane);
  }
  footer button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
    cursor: pointer;
  }
  .limits {
    margin: 0 auto;
  }
  .github {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--text-2);
  }
  @media (max-width: 1180px) {
    main {
      grid-template-columns: 256px clamp(270px, 30vw, 460px) minmax(0, 1fr);
    }
  }
  @media (max-width: 900px) {
    .app {
      height: auto;
      min-height: 100vh;
    }
    main {
      grid-template-columns: minmax(0, 1fr);
      align-content: start;
    }
    main :global([data-testid='findings-list']) {
      max-height: 55vh;
    }
  }
</style>
