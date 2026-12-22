import { geoNaturalEarth1 } from 'd3-geo';
import worldMap from 'virtual:sil-map';
import { describe, expect, it } from 'vitest';
import { project, WORLD, type Point } from './projection.ts';
import { cropTo, landDots, leg, parseShapes, spread, toView, VIEW } from './view.ts';

const LONDON = project(51.51, -0.13);
const SINGAPORE = project(1.29, 103.85);
const shapes = parseShapes(worldMap.countries);

describe('travel map geometry', () => {
  it('projects exactly as the build-time map does', () => {
    const d3 = geoNaturalEarth1()
      .scale(WORLD.scale)
      .translate([WORLD.width / 2, WORLD.height / 2]);
    for (const [lat, lon] of [
      [51.51, -0.13],
      [1.29, 103.85],
      [-54.8, -68.3],
      [69.65, 18.96],
    ] as const) {
      const [x, y] = project(lat, lon);
      const [dx, dy] = d3([lon, lat])!;
      expect(x).toBeCloseTo(dx, 6);
      expect(y).toBeCloseTo(dy, 6);
    }
  });

  it('bundles outlines by country code, with no addresses in them', () => {
    expect(shapes.length).toBeGreaterThan(170);
    for (const cc of ['GB', 'NL', 'US', 'FR', 'NO', 'XK'])
      expect(worldMap.countries[cc]).toBeTruthy();
    expect(JSON.stringify(worldMap)).not.toMatch(/https?:/);
    for (const s of shapes) for (const r of s.rings) for (const v of r) expect(v).not.toBeNaN();
  });

  it('crops to the locations with room around them, and not too close', () => {
    for (const points of [[LONDON], [LONDON, SINGAPORE], [project(64, -150), project(-37, 175)]]) {
      const crop = cropTo(points);
      expect(crop.scale).toBeLessThanOrEqual(2.4);
      for (const p of points) {
        const [x, y] = toView(crop, p);
        expect(x).toBeGreaterThan(80);
        expect(x).toBeLessThan(VIEW.width - 80);
        expect(y).toBeGreaterThan(60);
        expect(y).toBeLessThan(VIEW.height - 60);
      }
    }
  });

  it('draws land as dots and highlights only the countries asked for', () => {
    const crop = cropTo([LONDON]);
    const plain = landDots(shapes, crop, new Set());
    const gb = landDots(shapes, crop, new Set(['GB']));
    expect(plain.highlighted).toBe('');
    expect(gb.highlighted.split('M').length).toBeGreaterThan(20);
    expect(gb.land.length + gb.highlighted.length).toBe(plain.land.length);
    expect(landDots(shapes, crop, new Set(['SG'])).highlighted).toBe('');
  });

  it('keeps markers apart, the same way every time', () => {
    const points: Point[] = [
      [100, 100],
      [100, 100],
      [103, 100],
      [400, 200],
    ];
    const out = spread(points, 24);
    expect(out).toEqual(spread(points, 24));
    expect(out[3]).toEqual([400, 200]);
    for (let i = 0; i < 3; i++)
      for (let j = i + 1; j < 3; j++)
        expect(Math.hypot(out[i]![0] - out[j]![0], out[i]![1] - out[j]![1])).toBeGreaterThan(22);
  });

  it('curves the way back differently from the way out', () => {
    const out = leg([0, 100], [200, 100]);
    const back = leg([200, 100], [0, 100]);
    expect(out.path).toMatch(/^M0\.0 100\.0Q/);
    expect(Math.sign(out.mid[1] - 100)).toBe(-Math.sign(back.mid[1] - 100));
  });
});
