/**
 * Gazetteer from GeoNames cities15000 (cities over 15,000 people, plus capitals) and
 * admin1CodesASCII, CC BY 4.0. Trimmed to what impossible-travel maths needs: name, ASCII name,
 * region name, coordinates (2 decimals, about 1 km) and a population rank for tie-breaks.
 * Country fallback points are population-weighted centres of each country's cities.
 */
import { download, gzip, today, unzipEntry, type DatasetMeta } from './lib.ts';

const BASE = 'https://download.geonames.org/export/dump';

export async function compileGeo() {
  const zip = await download(`${BASE}/cities15000.zip`, 'cities15000.zip');
  const cities = unzipEntry(zip, 'cities15000.txt').toString('utf8');
  const admin1 = (await download(`${BASE}/admin1CodesASCII.txt`, 'admin1CodesASCII.txt')).toString(
    'utf8',
  );

  const regions = new Map<string, string>();
  for (const line of admin1.split('\n')) {
    const [code, name] = line.split('\t');
    if (code && name) regions.set(code, name);
  }

  const lines: string[] = [];
  const weights = new Map<string, { lat: number; lon: number; w: number }>();
  for (const line of cities.split('\n')) {
    const c = line.split('\t');
    if (c.length < 15) continue;
    const [name, ascii, lat, lon, cc, a1, pop] = [
      c[1]!,
      c[2]!,
      Number(c[4]),
      Number(c[5]),
      c[8]!,
      c[10]!,
      Number(c[14]),
    ];
    if (!cc || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const region = regions.get(`${cc}.${a1}`) ?? '';
    const rank = pop > 0 ? Math.round(Math.log10(pop) * 10) : 0;
    lines.push(
      [cc, name, ascii === name ? '' : ascii, region, lat.toFixed(2), lon.toFixed(2), rank].join(
        '\t',
      ),
    );
    const w = weights.get(cc) ?? { lat: 0, lon: 0, w: 0 };
    const p = Math.max(pop, 1);
    w.lat += lat * p;
    w.lon += lon * p;
    w.w += p;
    weights.set(cc, w);
  }
  lines.sort();
  const countries = [...weights.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cc, w]) => [cc, (w.lat / w.w).toFixed(2), (w.lon / w.w).toFixed(2)].join('\t'));
  if (lines.length < 20000)
    throw new Error(`only ${lines.length} cities; the GeoNames dump may have changed`);

  const payload = `#cities\n${lines.join('\n')}\n#countries\n${countries.join('\n')}\n`;
  const meta: Omit<DatasetMeta, 'file' | 'sha256' | 'bytes'> = {
    id: 'geo',
    title: 'GeoNames cities15000 gazetteer',
    editions: ['full', 'lite'],
    source: `${BASE}/cities15000.zip`,
    licence: 'CC BY 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
    attribution:
      'Contains data from GeoNames (geonames.org), CC BY 4.0. Trimmed to names, regions and rounded coordinates.',
    retrieved: today(),
    counts: { cities: lines.length, countries: countries.length },
  };
  return { meta, blob: gzip(payload) };
}
