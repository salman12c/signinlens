import { describe, expect, it } from 'vitest';
import type { TimelineRow } from '../worker/protocol.ts';
import { layoutLanes } from './lanes.ts';

const t = (s: string) => Date.parse(`2026-11-03T${s}Z`);
const row = (o: Partial<TimelineRow>) => ({ last: null, flagged: false, ...o }) as TimelineRow;

describe('token replay lanes', () => {
  it('puts each network on its own lane, the different one last, on a rounded axis', () => {
    const l = layoutLanes([
      row({ kind: 'interactive', time: t('08:23') }),
      row({
        kind: 'noninteractive',
        time: t('09:04'),
        last: t('11:58'),
        network: 'M247',
        networkType: 'VPN provider',
        flagged: true,
      }),
      row({ kind: 'noninteractive', time: t('08:23'), last: t('10:47'), network: 'BT' }),
    ])!;
    expect(l.ticks.map((x) => x.text)).toEqual(['08:00', '09:00', '10:00', '11:00', '12:00']);
    expect(l.lanes.map((x) => x.name)).toEqual(['BT', 'M247']);
    expect(l.split!.text).toBe('3 Nov 09:04, first request from M247');
    expect(l.split!.at).toBeCloseTo(26.67, 1);
    for (const s of l.lanes.flatMap((x) => x.spans)) {
      expect(s.left).toBeGreaterThanOrEqual(0);
      expect(s.left + s.width).toBeLessThanOrEqual(100);
    }
  });
  it('has nothing to draw without times, and copes with a single moment', () => {
    expect(layoutLanes([row({ kind: 'interactive', time: null })])).toBeNull();
    expect(layoutLanes([row({ kind: 'interactive', time: t('08:00') })])!.signIns).toEqual([0]);
  });
});
