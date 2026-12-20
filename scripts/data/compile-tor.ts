/**
 * Tor exit addresses from the Tor Project's CollecTor exit lists (recent: about the last three
 * days). Tor Metrics data is CC0 ("no copyright"). Exit addresses change constantly, so this
 * dataset is marked fast-staling and findings state the list date.
 */
import { download, gzip, today, type DatasetMeta } from './lib.ts';

const INDEX = 'https://collector.torproject.org/recent/exit-lists/';

export async function compileTor() {
  const index = (await download(INDEX)).toString('utf8');
  const files = [
    ...new Set(
      [...index.matchAll(/href="(\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2})"/g)].map((m) => m[1]!),
    ),
  ].sort();
  if (!files.length) throw new Error('no Tor exit lists found');
  // One list a day across the window is enough: each list covers every exit seen in the past 24 h.
  const daily = files.filter(
    (f, i) => i === files.length - 1 || f.slice(0, 10) !== files[i + 1]!.slice(0, 10),
  );
  const exits = new Set<string>();
  for (const f of daily) {
    const text = (await download(`${INDEX}${f}`)).toString('utf8');
    for (const m of text.matchAll(/^ExitAddress (\S+) /gm)) exits.add(m[1]!);
  }
  const ips = [...exits].sort();
  if (ips.length < 300) throw new Error(`only ${ips.length} Tor exits; source may have changed`);
  const toIso = (f: string) => `${f.slice(0, 10)}T${f.slice(11, 13)}:${f.slice(14, 16)}:00Z`;
  const asOf = toIso(files.at(-1)!);
  const meta: Omit<DatasetMeta, 'file' | 'sha256' | 'bytes'> = {
    id: 'tor-exits',
    title: 'Tor exit addresses',
    editions: ['full'],
    source: INDEX,
    revision: `${toIso(files[0]!)} to ${asOf}`,
    licence: 'CC0 1.0',
    licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    attribution: 'Tor exit lists from Tor Metrics (The Tor Project), CC0.',
    retrieved: today(),
    fastStaling: true,
    counts: { exits: ips.length },
  };
  return { meta, blob: gzip(JSON.stringify({ asOf, from: toIso(files[0]!), ips })) };
}
