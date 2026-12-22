import { describe, expect, it } from 'vitest';
import { kqlTokens } from './kql-tokens.ts';

describe('KQL colouring', () => {
  it.each([
    'let users = dynamic(["a@b.example", "say \\"hi\\""]);',
    '| where TimeGenerated between (start .. end)',
    '// Generated offline by SignInLens; not tested',
    'let start = datetime(2026-11-03T07:12:00Z);',
    '    or IPAddress in (ips)',
    '',
  ])('never changes the text: %s', (line) => {
    expect(
      kqlTokens(line)
        .map((t) => t.text)
        .join(''),
    ).toBe(line);
  });

  it('names the pieces', () => {
    expect(kqlTokens('let x = "a // b";').map((t) => t.kind)).toEqual([
      'keyword',
      '',
      'operator',
      '',
      'string',
      '',
    ]);
  });
});
