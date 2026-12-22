import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { Plugin } from 'vite';
import { WORLD } from '../src/core/map/projection.ts';

/**
 * virtual:sil-map: country outlines for the travel map, projected at build time from Natural Earth
 * 1:110m (public domain, packaged by world-atlas) as SVG path text keyed by ISO alpha-2 code.
 * Nothing about the map is fetched at run time, and none of the map libraries ship.
 */
const SOURCE = 'node_modules/world-atlas/countries-110m.json';
const MAP_ID = 'virtual:sil-map';

export interface WorldMap {
  countries: Record<string, string>;
  info: { title: string; licence: string; version: string; sha256: string };
}

export function buildWorldMap(): WorldMap {
  const raw = readFileSync(SOURCE);
  const topology = JSON.parse(raw.toString('utf8')) as Topology<{
    countries: GeometryCollection<{ name: string }>;
  }>;
  const codes = JSON.parse(readFileSync('data/map/country-codes.json', 'utf8')) as {
    numeric: Record<string, string>;
    byName: Record<string, string>;
  };
  const projection = geoNaturalEarth1()
    .scale(WORLD.scale)
    .translate([WORLD.width / 2, WORLD.height / 2])
    .precision(0);
  const path = geoPath(projection).digits(1);
  const countries: Record<string, string> = {};
  for (const f of feature(topology, topology.objects.countries).features) {
    const name = f.properties.name;
    if (name === 'Antarctica') continue;
    const code =
      (f.id !== undefined ? codes.numeric[String(f.id).padStart(3, '0')] : undefined) ??
      codes.byName[name] ??
      `x-${name}`;
    const d = path(f);
    if (d) countries[code] = (countries[code] ?? '') + d;
  }
  const pkg = JSON.parse(readFileSync('node_modules/world-atlas/package.json', 'utf8')) as {
    version: string;
  };
  return {
    countries,
    info: {
      title: 'Natural Earth 1:110m countries (world-atlas)',
      licence: 'Public domain',
      version: pkg.version,
      sha256: createHash('sha256').update(raw).digest('hex'),
    },
  };
}

export function mapPlugin(): Plugin {
  return {
    name: 'signinlens:map',
    resolveId: (id) => (id === MAP_ID ? `\0${id}` : null),
    load(id) {
      if (id !== `\0${MAP_ID}`) return null;
      return `export default ${JSON.stringify(buildWorldMap())};`;
    },
  };
}
