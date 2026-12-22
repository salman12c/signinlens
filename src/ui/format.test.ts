import { describe, expect, it } from 'vitest';
import { dates, placeName, when } from './format.ts';

const t = (s: string) => Date.parse(`${s}Z`);

describe('times and places', () => {
  it('shortens times without losing the date', () => {
    expect(when(t('2026-11-03T08:23'), t('2026-11-03T11:58'))).toBe('3 Nov 08:23–11:58');
    expect(when(t('2026-11-03T23:45'), t('2026-11-04T00:06'))).toBe('3 Nov 23:45–00:06');
    expect(when(t('2026-11-05T21:33'), t('2026-11-06T02:14'))).toBe('5 Nov 21:33 – 6 Nov 02:14');
    expect(when(t('2026-11-05T21:33'), t('2026-11-05T21:33'))).toBe('5 Nov 21:33');
    expect(when(null, null)).toBe('Time unknown');
  });
  it('writes date ranges', () => {
    expect(dates(t('2026-11-01T01:00'), t('2026-11-07T01:00'))).toBe('1–7 Nov 2026');
    expect(dates(t('2026-10-30T01:00'), t('2026-11-02T01:00'))).toBe('30 Oct – 2 Nov 2026');
    expect(dates(t('2026-12-30T01:00'), t('2027-01-02T01:00'))).toBe('30 Dec 2026 – 2 Jan 2027');
  });
  it('spells out countries', () => {
    expect(placeName('Amsterdam, NL', 'NL')).toBe('Amsterdam, Netherlands');
    expect(placeName('Singapore, SG', 'SG')).toBe('Singapore');
    expect(placeName('GB', 'GB')).toBe('United Kingdom');
    expect(placeName('Nowhere', null)).toBe('Nowhere');
  });
});
