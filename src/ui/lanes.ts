/** Layout of the token-replay timeline: one lane per network, on a shared time axis. */
import type { TimelineRow } from '../worker/protocol';
import { clock, day, dayTime } from './format.ts';

export interface Lane {
  name: string;
  type: string | null;
  flagged: boolean;
  /** Positions in percent of the axis. */
  spans: { left: number; width: number }[];
}
export interface Lanes {
  /** Interactive sign-ins, in percent of the axis. */
  signIns: number[];
  lanes: Lane[];
  /** Where the different network first appears. */
  split: { at: number; text: string } | null;
  ticks: { at: number; text: string }[];
  range: string;
}

const MIN = 60_000;
const STEPS = [5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880, 10080].map((m) => m * MIN);

export function layoutLanes(rows: readonly TimelineRow[]): Lanes | null {
  const timed = rows.filter((r) => r.time !== null);
  if (!timed.length) return null;
  const from = Math.min(...timed.map((r) => r.time!));
  const to = Math.max(...timed.map((r) => r.last ?? r.time!));
  const step = STEPS.find((s) => (to - from) / s <= 4) ?? Math.ceil((to - from) / 4);
  const lo = Math.floor(from / step) * step;
  const hi = Math.max(lo + step, Math.ceil((to + 1) / step) * step);
  const pos = (t: number) => ((t - lo) / (hi - lo)) * 100;

  const lanes = new Map<string, Lane>();
  for (const r of timed) {
    if (r.kind !== 'noninteractive') continue;
    const name = r.network ?? 'Unknown network';
    const key = `${name}|${r.flagged}`;
    let lane = lanes.get(key);
    if (!lane) {
      lane = {
        name,
        type: r.networkType,
        flagged: r.flagged,
        spans: [],
      };
      lanes.set(key, lane);
    }
    lane.spans.push({ left: pos(r.time!), width: pos(r.last ?? r.time!) - pos(r.time!) });
  }
  const other = timed.find((r) => r.flagged);
  const text = (t: number) => (step >= 1440 * MIN ? day(t) : clock(t));
  const ticks = [];
  for (let t = lo; t <= hi; t += step) ticks.push({ at: pos(t), text: text(t) });
  return {
    signIns: timed.filter((r) => r.kind === 'interactive').map((r) => pos(r.time!)),
    lanes: [...lanes.values()].sort((a, b) => Number(a.flagged) - Number(b.flagged)),
    split: other
      ? {
          at: pos(other.time!),
          text: `${dayTime(other.time!)}, first request from ${other.network ?? 'the other network'}`,
        }
      : null,
    ticks,
    range: `${dayTime(from)} to ${dayTime(to)}`,
  };
}
