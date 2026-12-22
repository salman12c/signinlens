import { describe, expect, it } from 'vitest';
import {
  detectFileKind,
  mapAuthDetailHeaders,
  mapSigninHeaders,
  normaliseHeader,
  signinKindFromFileName,
} from './columns.ts';
import { SIGNIN_FIELD_KEYS, AUTH_DETAIL_FIELD_KEYS } from './fields.ts';
import { readHeaders } from './test-helpers.ts';

const H = (name: string) => readHeaders(`fixtures/headers/${name}.csv`);

describe('normaliseHeader', () => {
  it('ignores case, whitespace, punctuation and BOM', () => {
    expect(normaliseHeader('\uFEFFDate (UTC)')).toBe('dateutc');
    expect(normaliseHeader('Application ID ')).toBe(normaliseHeader('application id'));
    expect(normaliseHeader('Autonomous system  number')).toBe(
      normaliseHeader('Autonomous-System-Number'),
    );
    expect(normaliseHeader('Token Protection - Sign In Session StatusCode')).toBe(
      'tokenprotectionsigninsessionstatuscode',
    );
  });
});

describe('real export headers (fixtures/headers)', () => {
  for (const name of ['interactive', 'noninteractive']) {
    it(`${name}: every column maps to a canonical field`, () => {
      const headers = H(name);
      const m = mapSigninHeaders(headers);
      expect(headers).toHaveLength(57);
      expect(m.unrecognised).toEqual([]);
      expect(m.repeated).toEqual([]);
      // Every canonical sign-in field is present in the current export.
      expect(SIGNIN_FIELD_KEYS.filter((f) => m.indexOf[f] === undefined)).toEqual([]);
      expect(detectFileKind(headers)).toBe('signins');
    });
  }

  it('maps the duplicated "Incoming token type" column by position', () => {
    const headers = H('interactive');
    const m = mapSigninHeaders(headers);
    const positions = headers.flatMap((h, i) =>
      normaliseHeader(h) === 'incomingtokentype' ? [i] : [],
    );
    expect(positions).toHaveLength(2);
    expect(m.indexOf.incomingTokenType).toBe(positions[0]);
    expect(m.indexOf.incomingTokenTypeAlt).toBe(positions[1]);
  });

  it('handles the exported quirks: trailing spaces and the double-spaced ASN header', () => {
    const headers = H('interactive');
    expect(headers).toContain('Application ID ');
    expect(headers).toContain('Autonomous system  number');
    const m = mapSigninHeaders(headers);
    expect(headers[m.indexOf.appId!]).toBe('Application ID ');
    expect(headers[m.indexOf.asn!]).toBe('Autonomous system  number');
  });

  for (const name of ['interactive-authdetails', 'noninteractive-authdetails']) {
    it(`${name}: detected and fully mapped`, () => {
      const headers = H(name);
      expect(detectFileKind(headers)).toBe('authDetails');
      const m = mapAuthDetailHeaders(headers);
      expect(m.unrecognised).toEqual([]);
      expect(AUTH_DETAIL_FIELD_KEYS.filter((f) => m.indexOf[f] === undefined)).toEqual([]);
    });
  }

  for (const name of ['serviceprincipal', 'managedidentity']) {
    it(`${name}: recognised as out of scope`, () => {
      expect(detectFileKind(H(name))).toBe('servicePrincipal');
    });
  }
});

describe('tolerance', () => {
  it('maps headers with altered case, spacing and punctuation', () => {
    const variants = H('interactive').map((h, i) =>
      i % 3 === 0
        ? h.toUpperCase()
        : i % 3 === 1
          ? `  ${h.replace(/ /g, '_')}  `
          : h.replace(/[()-]/g, ''),
    );
    const m = mapSigninHeaders(variants);
    expect(m.unrecognised).toEqual([]);
    expect(SIGNIN_FIELD_KEYS.filter((f) => m.indexOf[f] === undefined)).toEqual([]);
  });

  it('reports unknown columns without failing', () => {
    const m = mapSigninHeaders([...H('interactive'), 'Some New Column']);
    expect(m.unrecognised).toEqual([{ header: 'Some New Column', index: 57 }]);
  });

  it('reports a third copy of a duplicated column as repeated', () => {
    const m = mapSigninHeaders([...H('interactive'), 'Incoming token type']);
    expect(m.repeated.map((r) => r.field)).toEqual(['incomingTokenTypeAlt']);
  });

  it('does not mistake random CSVs for sign-in exports', () => {
    expect(detectFileKind(['name', 'email', 'phone'])).toBe('unknown');
    expect(detectFileKind([])).toBe('unknown');
  });
});

describe('signinKindFromFileName', () => {
  it('reads the portal download names', () => {
    expect(signinKindFromFileName('InteractiveSignIns_2026-12-19_2026-12-20.csv')).toBe(
      'interactive',
    );
    expect(signinKindFromFileName('NonInteractiveSignIns_2026-12-19_2026-12-20 (1).csv')).toBe(
      'noninteractive',
    );
    expect(signinKindFromFileName('NonInteractiveSignIns_AuthDetails_2026-12-19.csv')).toBe(
      'noninteractive',
    );
    expect(signinKindFromFileName('noninteractive.csv')).toBe('noninteractive');
    expect(signinKindFromFileName('Contoso non-interactive nov.csv')).toBe('noninteractive');
    expect(signinKindFromFileName('interactive.csv')).toBe('interactive');
    expect(signinKindFromFileName('export.csv')).toBeNull();
  });
});
