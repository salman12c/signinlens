/**
 * Natural Earth 1 projection, the same polynomial d3-geo uses. The world map is projected at build
 * time (vite/map-plugin.ts); sign-in locations are projected here with the same constants, so
 * d3-geo itself never ships.
 */
export const WORLD = { width: 2000, height: 1040, scale: 360 } as const;

export type Point = [x: number, y: number];

const RAD = Math.PI / 180;

export function project(lat: number, lon: number): Point {
  const l = lon * RAD;
  const p = lat * RAD;
  const p2 = p * p;
  const p4 = p2 * p2;
  const x = l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)));
  const y = p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)));
  return [WORLD.width / 2 + WORLD.scale * x, WORLD.height / 2 - WORLD.scale * y];
}
