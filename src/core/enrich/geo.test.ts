import { describe, expect, it } from 'vitest';
import { Gazetteer, haversineKm, normaliseName } from './geo.ts';

const TEXT = [
  '#cities',
  'GB\tLondon\t\tEngland\t51.51\t-0.13\t70',
  'CA\tLondon\t\tOntario\t42.98\t-81.23\t56',
  'US\tPortland\t\tOregon\t45.52\t-122.68\t58',
  'US\tPortland\t\tMaine\t43.66\t-70.26\t48',
  'DE\tNürnberg\tNuremberg\tBavaria\t49.45\t11.07\t57',
  '#countries',
  'GB\t52.50\t-1.50',
  'SG\t1.35\t103.82',
].join('\n');

describe('Gazetteer', () => {
  const g = Gazetteer.fromText(TEXT);
  it('matches city + country, preferring the region when given', () => {
    expect(g.locate({ city: 'London', region: 'Greater London', country: 'GB' })).toMatchObject({
      lat: 51.51,
      precision: 'city',
    });
    expect(g.locate({ city: 'Portland', region: 'Maine', country: 'US' })).toMatchObject({
      lat: 43.66,
    });
    expect(g.locate({ city: 'Portland', region: null, country: 'US' })).toMatchObject({
      lat: 45.52,
    }); // most populous
  });
  it('matches ASCII and accented names', () => {
    expect(g.locate({ city: 'Nuremberg', region: 'Bavaria', country: 'DE' })?.precision).toBe(
      'city',
    );
    expect(g.locate({ city: 'Nurnberg', region: null, country: 'DE' })?.precision).toBe('city');
  });
  it('falls back to the country centre, then to nothing', () => {
    expect(g.locate({ city: 'Atlantis', region: null, country: 'SG' })).toMatchObject({
      precision: 'country',
      label: 'SG',
    });
    expect(g.locate({ city: 'X', region: null, country: 'ZZ' })).toBeNull();
    expect(g.locate(null)).toBeNull();
  });
  it('normalises names', () => {
    expect(normaliseName('São Paulo')).toBe('sao paulo');
    expect(normaliseName('Frankfurt am Main')).toBe('frankfurt am main');
  });
});

describe('haversineKm', () => {
  it('London to Singapore is about 10,850 km', () => {
    const km = haversineKm({ lat: 51.51, lon: -0.13 }, { lat: 1.29, lon: 103.85 });
    expect(km).toBeGreaterThan(10_800);
    expect(km).toBeLessThan(10_900);
  });
});
