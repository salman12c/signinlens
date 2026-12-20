/**
 * Approximate coordinates from the export's Location text ("London, Greater London, GB"),
 * using the bundled GeoNames gazetteer, for impossible-travel maths. Falls back to the
 * population-weighted centre of the country, and says which precision it used.
 */
import type { ParsedLocation } from '../parse/values.ts';

export interface Coords {
  lat: number;
  lon: number;
  precision: 'city' | 'country';
  /** What was matched, e.g. "London, GB". */
  label: string;
}

interface City {
  region: string;
  lat: number;
  lon: number;
  rank: number;
}

export function normaliseName(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export class Gazetteer {
  private readonly cities = new Map<string, City[]>();
  private readonly countries = new Map<string, { lat: number; lon: number }>();

  /** Parse the compiled gazetteer text (see scripts/data/compile-geo.ts). */
  static fromText(text: string): Gazetteer {
    const g = new Gazetteer();
    let section = '';
    for (const line of text.split('\n')) {
      if (line.startsWith('#')) {
        section = line;
        continue;
      }
      if (!line) continue;
      const c = line.split('\t');
      if (section === '#cities') {
        const [cc, name, ascii, region, lat, lon, rank] = c;
        const city = {
          region: normaliseName(region ?? ''),
          lat: Number(lat),
          lon: Number(lon),
          rank: Number(rank),
        };
        for (const n of new Set([name, ascii].filter((x): x is string => !!x).map(normaliseName))) {
          const key = `${cc}|${n}`;
          const list = g.cities.get(key);
          if (list) list.push(city);
          else g.cities.set(key, [city]);
        }
      } else if (section === '#countries') {
        g.countries.set(c[0]!, { lat: Number(c[1]), lon: Number(c[2]) });
      }
    }
    return g;
  }

  locate(loc: ParsedLocation | null): Coords | null {
    if (!loc?.country) return null;
    const cc = loc.country;
    if (loc.city) {
      const list = this.cities.get(`${cc}|${normaliseName(loc.city)}`);
      if (list?.length) {
        const region = loc.region ? normaliseName(loc.region) : '';
        const best =
          list.find((c) => region && c.region === region) ??
          list.reduce((a, b) => (b.rank > a.rank ? b : a));
        return { lat: best.lat, lon: best.lon, precision: 'city', label: `${loc.city}, ${cc}` };
      }
    }
    const country = this.countries.get(cc);
    return country ? { ...country, precision: 'country', label: cc } : null;
  }

  get size(): number {
    return this.cities.size;
  }
}

/** Great-circle distance in kilometres. */
export function haversineKm(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const R = 6371.0088;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
