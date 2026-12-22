import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { describeOnly } from './describe-only.ts';

describe('describing sentences of Microsoft error texts', () => {
  it('leaves out what to do and keeps what happened', () => {
    expect(
      describeOnly('Failed to do on-behalf-of flow. Contact your IDP to resolve this issue.'),
    ).toEqual({ text: 'Failed to do on-behalf-of flow.', shortened: true });
    expect(describeOnly('User declined to consent to access the app.')).toEqual({
      text: 'User declined to consent to access the app.',
      shortened: false,
    });
    expect(describeOnly('Please contact your admin.')).toEqual({ text: null, shortened: true });
  });

  it('leaves no instructions, addresses or banned words in the bundled texts', () => {
    const all = JSON.parse(
      gunzipSync(readFileSync('data/build/error-codes.bin.gz')).toString('utf8'),
    ) as Record<string, { description: string }>;
    const left = Object.entries(all).map(([code, e]) => ({
      code,
      t: describeOnly(e.description).text,
    }));
    const bad =
      /\b(please|contact (your|the)|try again|make sure|open a support|learn more|should)\b|https?:|malicious|compromis/i;
    expect(left.filter((e) => e.t && bad.test(e.t))).toEqual([]);
    expect(left.filter((e) => e.t).length / left.length).toBeGreaterThan(0.85);
  });
});
