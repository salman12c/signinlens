#!/usr/bin/env tsx
/**
 * data/map/country-codes.json: ISO 3166 numeric → alpha-2 code, from GeoNames countryInfo
 * (CC BY 4.0). The world map's shapes carry numeric codes; the sign-in export has alpha-2 codes.
 * Kosovo has no numeric code in either source, so it is kept by name.
 */
import { writeFileSync } from 'node:fs';
import { download } from './lib.ts';

const text = (
  await download('https://download.geonames.org/export/dump/countryInfo.txt', 'countryInfo.txt')
).toString('utf8');
const numeric: Record<string, string> = {};
const byName: Record<string, string> = {};
for (const line of text.split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const c = line.split('\t');
  const [alpha2, num, name] = [c[0]!, c[2]!, c[4]!];
  if (/^\d{3}$/.test(num) && num !== '000') numeric[num] = alpha2;
  else if (name === 'Kosovo') byName[name] = alpha2;
}
if (Object.keys(numeric).length < 240) throw new Error('countryInfo.txt looks incomplete');
writeFileSync(
  'data/map/country-codes.json',
  JSON.stringify(
    {
      source: 'GeoNames countryInfo.txt, CC BY 4.0',
      numeric: Object.fromEntries(Object.entries(numeric).sort()),
      byName,
    },
    null,
    2,
  ) + '\n',
);
console.log(`wrote ${Object.keys(numeric).length} codes`);
