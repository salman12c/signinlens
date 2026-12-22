#!/usr/bin/env tsx
/**
 * Every place a release version or a file hash is written, in this repository and, when it is
 * checked out next to this one, signinlens-lite. Fails when a version differs from package.json.
 *
 *   pnpm versions          list and check
 *
 * Left out on purpose: dependency versions, the lockfile, and pinned GitHub Action commits.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export interface Mention {
  file: string;
  line: number;
  text: string;
  kind: 'version' | 'hash';
  ok: boolean;
}

const SKIP = /^(pnpm-lock\.yaml|LICENSE|fixtures\/|data\/(curated|build)\/)|\.test\.ts$/;
const VERSION = /\bv?(\d+\.\d+\.\d+)\b/g;
/** Only lines about SignInLens itself: a tag (v1.2.3), or package.json's own version. */
const isOurs = (file: string, line: string, match: string) =>
  file === 'package.json' ? /^\s*"version":/.test(line) : match.startsWith('v');
const HASH = /\b[0-9a-f]{64}\b/;

export function findMentions(root: string, version: string): Mention[] {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  });
  const out: Mention[] = [];
  for (const file of files.split('\n').filter((f) => f && !SKIP.test(f))) {
    if (!existsSync(`${root}/${file}`)) continue;
    const lines = readFileSync(`${root}/${file}`, 'utf8').split('\n');
    lines.forEach((text, i) => {
      const at = { file, line: i + 1, text: text.trim().slice(0, 110) };
      if (HASH.test(text)) out.push({ ...at, kind: 'hash', ok: true });
      if (/uses: .+@[0-9a-f]{40}/.test(text)) return;
      for (const m of text.matchAll(VERSION)) {
        // v1.2.3 is the documented example tag, never a release.
        if (!isOurs(file, text, m[0]) || m[0] === 'v1.2.3') continue;
        out.push({ ...at, kind: 'version', ok: m[1] === version });
      }
    });
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  console.log(`package.json version: ${version}`);
  let wrong = 0;
  for (const root of ['.', '../signinlens-lite']) {
    if (!existsSync(root)) continue;
    console.log(`\n${root === '.' ? 'signinlens' : 'signinlens-lite'}`);
    const all = findMentions(root, version);
    for (const m of all.filter((x) => x.kind === 'version')) {
      console.log(`  ${m.ok ? '✓' : '✗'} ${m.file}:${m.line}  ${m.text}`);
      if (!m.ok) wrong++;
    }
    const hashes = new Map<string, number>();
    for (const m of all.filter((x) => x.kind === 'hash'))
      hashes.set(m.file, (hashes.get(m.file) ?? 0) + 1);
    for (const [file, n] of hashes) console.log(`  # ${file}  ${n} hashes (generated)`);
  }
  if (wrong) console.error(`\n${wrong} mention(s) differ from ${version}`);
  process.exit(wrong ? 1 : 0);
}
