/**
 * Geometry of the travel map: the crop around a person's locations, the dots that draw the land,
 * and the curves between locations. Pure functions over projected coordinates; no DOM.
 */
import type { Point } from './projection.ts';

/** Size of the map picture, and the spacing of its dots, in SVG units. */
export const VIEW = { width: 860, height: 440, step: 7.4 } as const;
/** Kept clear around the locations. */
const PAD = { x: 90, y: 70 };
/** Closest zoom: about 60 degrees of longitude across, so a single city still shows its region. */
const MAX_SCALE = 2.4;

export interface Crop {
  x: number;
  y: number;
  scale: number;
}

/** The part of the world to show so that every point fits with room around it. */
export function cropTo(points: readonly Point[]): Crop {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const scale = Math.min(
    MAX_SCALE,
    (VIEW.width - 2 * PAD.x) / Math.max(x1 - x0, 1),
    (VIEW.height - 2 * PAD.y) / Math.max(y1 - y0, 1),
  );
  return {
    scale,
    x: (x0 + x1) / 2 - VIEW.width / 2 / scale,
    y: (y0 + y1) / 2 - VIEW.height / 2 / scale,
  };
}

export const toView = (c: Crop, [x, y]: Point): Point => [(x - c.x) * c.scale, (y - c.y) * c.scale];

interface Shape {
  code: string;
  box: [number, number, number, number];
  rings: Float64Array[];
}

/** Reads the bundled outlines ("M1,2L3,4Z…", straight segments only). */
export function parseShapes(countries: Readonly<Record<string, string>>): Shape[] {
  return Object.entries(countries).map(([code, d]) => {
    const rings = d
      .split('M')
      .filter(Boolean)
      .map((r) => Float64Array.from(r.replace(/Z/g, '').split(/[L,]/).map(Number)));
    const box: Shape['box'] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const r of rings)
      for (let i = 0; i < r.length; i += 2) {
        box[0] = Math.min(box[0], r[i]!);
        box[1] = Math.min(box[1], r[i + 1]!);
        box[2] = Math.max(box[2], r[i]!);
        box[3] = Math.max(box[3], r[i + 1]!);
      }
    return { code, box, rings };
  });
}

function inside(s: Shape, x: number, y: number): boolean {
  let odd = false;
  for (const r of s.rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const yi = r[i + 1]!;
      const yj = r[j + 1]!;
      if (yi > y !== yj > y && x < ((r[j]! - r[i]!) * (y - yi)) / (yj - yi) + r[i]!) odd = !odd;
    }
  }
  return odd;
}

/** SVG paths of round dots: plain land, and the highlighted countries. */
export function landDots(
  shapes: readonly Shape[],
  crop: Crop,
  highlight: ReadonlySet<string>,
): { land: string; highlighted: string } {
  const right = crop.x + VIEW.width / crop.scale;
  const bottom = crop.y + VIEW.height / crop.scale;
  const near = shapes.filter(
    (s) => s.box[0] <= right && s.box[2] >= crop.x && s.box[1] <= bottom && s.box[3] >= crop.y,
  );
  let land = '';
  let highlighted = '';
  for (let vy = VIEW.step / 2; vy < VIEW.height; vy += VIEW.step) {
    const y = crop.y + vy / crop.scale;
    for (let vx = VIEW.step / 2; vx < VIEW.width; vx += VIEW.step) {
      const x = crop.x + vx / crop.scale;
      const hit = near.find(
        (s) => x >= s.box[0] && x <= s.box[2] && y >= s.box[1] && y <= s.box[3] && inside(s, x, y),
      );
      if (!hit) continue;
      const dot = `M${vx.toFixed(1)} ${vy.toFixed(1)}h0`;
      if (highlight.has(hit.code)) highlighted += dot;
      else land += dot;
    }
  }
  return { land, highlighted };
}

/** Moves markers that would cover each other just far enough apart to be told apart. */
export function spread(points: readonly Point[], gap: number): Point[] {
  const out = points.map(([x, y]): Point => [x, y]);
  for (let pass = 0; pass < 40; pass++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i]!;
        const b = out[j]!;
        let dx = b[0] - a[0];
        let dy = b[1] - a[1];
        let d = Math.hypot(dx, dy);
        if (d >= gap) continue;
        if (d < 0.01) {
          // The same spot: a fixed direction per pair keeps the picture the same every time.
          const angle = (i * 7 + j) * 2.4;
          [dx, dy] = [Math.cos(angle), Math.sin(angle)];
          d = 1;
        }
        const push = (gap - Math.min(d, gap)) / 2 + 0.05;
        a[0] -= (dx / d) * push;
        a[1] -= (dy / d) * push;
        b[0] += (dx / d) * push;
        b[1] += (dy / d) * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return out;
}

export interface Leg {
  path: string;
  /** Middle of the curve, where its number sits. */
  mid: Point;
}

/** A gentle curve from a to b. The way back bends the other way, so both stay visible. */
export function leg(a: Point, b: Point): Leg {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const k = Math.min(0.32, 40 / (Math.hypot(dx, dy) || 1) + 0.18);
  const c: Point = [(a[0] + b[0]) / 2 + dy * k, (a[1] + b[1]) / 2 - dx * k];
  const n = (v: number) => v.toFixed(1);
  return {
    path: `M${n(a[0])} ${n(a[1])}Q${n(c[0])} ${n(c[1])} ${n(b[0])} ${n(b[1])}`,
    mid: [0.25 * a[0] + 0.5 * c[0] + 0.25 * b[0], 0.25 * a[1] + 0.5 * c[1] + 0.25 * b[1]],
  };
}
