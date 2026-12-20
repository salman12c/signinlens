/**
 * Entra (AADSTS) error codes from Microsoft's public documentation source:
 * MicrosoftDocs/entra-docs, docs/identity-platform/reference-error-codes.md.
 * The repository's README licenses documentation content under CC BY 4.0 (its LICENSE file
 * contains MIT text; we follow the README's stricter statement and attribute accordingly).
 */
import { download, gzip, latestCommit, sha256, today, type DatasetMeta } from './lib.ts';

const REPO = 'MicrosoftDocs/entra-docs';
const PATH = 'docs/identity-platform/reference-error-codes.md';

export interface ErrorCodeEntry {
  /** Microsoft's symbolic name, e.g. InvalidUserNameOrPassword. */
  name: string;
  description: string;
}

/** Strip markdown links/emphasis/code ticks and collapse whitespace. */
function plain(md: string): string {
  return md
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[`*_]{1,2}([^`*_]+)[`*_]{1,2}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseErrorTable(md: string): Record<string, ErrorCodeEntry> {
  const out: Record<string, ErrorCodeEntry> = {};
  for (const line of md.split('\n')) {
    const m = /^\|\s*AADSTS(\d+)\s*\|(.*)\|\s*$/.exec(line);
    if (!m) continue;
    const text = plain(m[2]!);
    const dash = /^([A-Za-z0-9_]+)\s+-\s+(.*)$/.exec(text);
    out[m[1]!] = dash ? { name: dash[1]!, description: dash[2]! } : { name: '', description: text };
  }
  return out;
}

export async function compileErrors(): Promise<{
  meta: Omit<DatasetMeta, 'file' | 'sha256' | 'bytes'>;
  blob: Buffer;
}> {
  const commit = await latestCommit(REPO, PATH);
  const url = `https://raw.githubusercontent.com/${REPO}/${commit.sha}/${PATH}`;
  const md = (await download(url, 'reference-error-codes.md')).toString('utf8');
  const codes = parseErrorTable(md);
  const n = Object.keys(codes).length;
  if (n < 200) throw new Error(`only ${n} error codes parsed; the page format may have changed`);
  return {
    meta: {
      id: 'error-codes',
      title: 'Microsoft Entra authentication and authorization error codes',
      editions: ['full', 'lite'],
      source: `https://github.com/${REPO}/blob/${commit.sha}/${PATH}`,
      revision: `${commit.sha} (${commit.date.slice(0, 10)})`,
      licence: 'CC BY 4.0',
      licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
      attribution:
        'Error descriptions © Microsoft Corporation, from the Microsoft Entra documentation (MicrosoftDocs/entra-docs), CC BY 4.0. Text is reproduced with markdown removed; plain-English summaries are SignInLens additions.',
      retrieved: today(),
      counts: { codes: n },
      notes: `source sha256 ${sha256(md)}`,
    },
    blob: gzip(JSON.stringify(codes)),
  };
}
