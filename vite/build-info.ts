import { execFileSync } from 'node:child_process';

import type { Edition } from '../src/core/schema/edition.ts';

export type { Edition };

export interface BuildInfo {
  edition: Edition;
  version: string;
  /** Full git commit SHA the build was made from, or "unknown" outside a git checkout. */
  commit: string;
  /** Release tag (e.g. v1.2.3) when building a tagged release, else null. */
  tag: string | null;
  /**
   * ISO timestamp. Taken from SOURCE_DATE_EPOCH, else the commit time, so two builds of the
   * same commit are byte-identical (reproducible builds).
   */
  builtAt: string;
  /** Repository the source lives in, e.g. "salman12c/signinlens". */
  sourceRepo: string;
}

/**
 * Edition comes from VITE_EDITION when set (as the brief specifies), otherwise from the Vite
 * mode (`vite build --mode lite`), which works the same on Windows and POSIX shells.
 */
export function resolveEdition(mode: string): Edition {
  const raw = process.env.VITE_EDITION ?? (mode === 'lite' ? 'lite' : 'full');
  if (raw !== 'full' && raw !== 'lite') {
    throw new Error(`VITE_EDITION must be "full" or "lite", got "${raw}"`);
  }
  return raw;
}

function git(args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

export function resolveBuildInfo(edition: Edition): BuildInfo {
  const commit = process.env.SIL_COMMIT ?? git(['rev-parse', 'HEAD']) ?? 'unknown';
  const ciTag = process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : undefined;
  const version = process.env.npm_package_version ?? '0.0.0';
  // A local build counts as a release only when the tagged commit is unchanged and its version
  // matches; otherwise the Verify page would vouch for a file no release contains.
  const local = git(['describe', '--tags', '--exact-match', '--dirty']);
  const tag = process.env.SIL_TAG || ciTag || (local === `v${version}` ? local : null);
  const epoch = process.env.SOURCE_DATE_EPOCH ?? git(['log', '-1', '--format=%ct']);
  const builtAt = epoch ? new Date(Number(epoch) * 1000).toISOString() : new Date(0).toISOString();
  return {
    edition,
    version,
    commit,
    tag,
    builtAt,
    sourceRepo: process.env.SIL_SOURCE_REPO ?? 'salman12c/signinlens',
  };
}
