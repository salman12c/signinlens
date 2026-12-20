/** Shared helpers for the build-time data pipeline. Never imported by the app. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync, inflateRawSync } from 'node:zlib';

export const BUILD_DIR = 'data/build';
export const CACHE_DIR = 'data/build/.cache';

export type Edition = 'full' | 'lite';

export interface DatasetMeta {
  id: string;
  title: string;
  /** Editions that bundle this dataset. */
  editions: Edition[];
  source: string;
  /** Upstream revision, when the source has one (git commit, file date). */
  revision?: string;
  licence: string;
  licenceUrl: string;
  attribution: string;
  /** ISO date the upstream data was retrieved. */
  retrieved: string;
  /** Upstream data goes stale quickly (Tor exits). */
  fastStaling?: boolean;
  counts: Record<string, number>;
  file: string;
  sha256: string;
  bytes: number;
  notes?: string;
}

export function sha256(buf: Buffer | Uint8Array | string): string {
  return createHash('sha256').update(buf).digest('hex');
}

/** gzip with a fixed header (mtime 0, OS "unknown") so output is identical on every platform. */
export function gzip(data: Buffer | string): Buffer {
  const out = gzipSync(typeof data === 'string' ? Buffer.from(data, 'utf8') : data, { level: 9 });
  out[9] = 0xff;
  return out;
}
export { gunzipSync };

export async function download(url: string, cacheName?: string, attempts = 3): Promise<Buffer> {
  const cached = cacheName ? `${CACHE_DIR}/${cacheName}` : null;
  if (cached && process.env.SIL_DATA_CACHE === '1' && existsSync(cached))
    return readFileSync(cached);
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'signinlens-data-build' } });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (cached) {
        mkdirSync(CACHE_DIR, { recursive: true });
        writeFileSync(cached, buf);
      }
      return buf;
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
  throw new Error(`download failed: ${url}: ${String(lastError)}`);
}

export async function githubJson<T>(path: string): Promise<T> {
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'user-agent': 'signinlens-data-build',
  };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com/${path}`, { headers });
  if (!res.ok) throw new Error(`GitHub API ${path}: ${res.status}`);
  return (await res.json()) as T;
}

/** Latest commit touching `path` in `repo` (owner/name). */
export async function latestCommit(
  repo: string,
  path: string,
): Promise<{ sha: string; date: string }> {
  const commits = await githubJson<{ sha: string; commit: { committer: { date: string } } }[]>(
    `repos/${repo}/commits?path=${encodeURIComponent(path)}&per_page=1`,
  );
  if (!commits[0]) throw new Error(`no commits for ${repo}:${path}`);
  return { sha: commits[0].sha, date: commits[0].commit.committer.date };
}

/** Extract one file from a ZIP archive (stored or deflated). Enough for GeoNames downloads. */
export function unzipEntry(zip: Buffer, name: string): Buffer {
  // Find the central directory via the end-of-central-directory record.
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a zip file');
  const entries = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  for (let e = 0; e < entries; e++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error('bad central directory');
    const method = zip.readUInt16LE(p + 10);
    const compressed = zip.readUInt32LE(p + 20);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const entryName = zip.toString('utf8', p + 46, p + 46 + nameLen);
    if (entryName === name) {
      const lNameLen = zip.readUInt16LE(local + 26);
      const lExtraLen = zip.readUInt16LE(local + 28);
      const start = local + 30 + lNameLen + lExtraLen;
      const data = zip.subarray(start, start + compressed);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data);
      throw new Error(`unsupported zip method ${method}`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`${name} not found in zip`);
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}
