/** Splits a query into coloured pieces. Display only: joining the pieces gives the query back. */
export type TokenKind = 'comment' | 'string' | 'number' | 'keyword' | 'function' | 'operator' | '';
export interface Token {
  kind: TokenKind;
  text: string;
}

const PATTERN =
  /(\/\/.*)|("(?:[^"\\]|\\.)*")|(datetime\([^)]*\)|\b\d+\b)|(\b(?:let|union|where|project|order|by|asc|between|or|and|withsource)\b|\bin~|\bin\b)|(\bdynamic\b)|([|=<>]+)/g;
const KINDS: TokenKind[] = ['comment', 'string', 'number', 'keyword', 'function', 'operator'];

export function kqlTokens(line: string): Token[] {
  const out: Token[] = [];
  let at = 0;
  for (const m of line.matchAll(PATTERN)) {
    if (m.index > at) out.push({ kind: '', text: line.slice(at, m.index) });
    const group = m.slice(1).findIndex((g) => g !== undefined);
    out.push({ kind: KINDS[group] ?? '', text: m[0] });
    at = m.index + m[0].length;
  }
  if (at < line.length) out.push({ kind: '', text: line.slice(at) });
  return out;
}
