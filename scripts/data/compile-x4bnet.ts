/**
 * Curated VPN and datacenter ASN lists from X4BNet/lists_vpn (input/vpn/ASN.txt and
 * input/datacenter/ASN.txt). The project's README licenses its curated source files under MIT.
 * Its generated IP lists derive from a CC BY-SA database and are deliberately NOT used.
 */
import { download, githubJson, gzip, today, type DatasetMeta } from './lib.ts';

const REPO = 'X4BNet/lists_vpn';

export function parseAsnList(text: string): number[] {
  const out = new Set<number>();
  for (const line of text.split('\n')) {
    const m = /^\s*AS(\d+)\b/i.exec(line);
    if (m) out.add(Number(m[1]));
  }
  return [...out].sort((a, b) => a - b);
}

export async function compileX4bnet() {
  const [head] = await githubJson<{ sha: string; commit: { committer: { date: string } } }[]>(
    `repos/${REPO}/commits?per_page=1`,
  );
  const sha = head!.sha;
  const raw = (p: string) =>
    download(`https://raw.githubusercontent.com/${REPO}/${sha}/${p}`, p.replace(/\//g, '_'));
  const vpn = parseAsnList((await raw('input/vpn/ASN.txt')).toString('utf8'));
  const datacenter = parseAsnList((await raw('input/datacenter/ASN.txt')).toString('utf8'));
  if (vpn.length < 10 || datacenter.length < 200) throw new Error('X4BNet lists look truncated');
  const meta: Omit<DatasetMeta, 'file' | 'sha256' | 'bytes'> = {
    id: 'asn-x4bnet',
    title: 'X4BNet curated VPN and datacenter ASN lists',
    editions: ['full', 'lite'],
    source: `https://github.com/${REPO}/tree/${sha}/input`,
    revision: `${sha} (${head!.commit.committer.date.slice(0, 10)})`,
    licence: 'MIT',
    licenceUrl: `https://github.com/${REPO}#license`,
    attribution:
      'VPN and datacenter ASN lists from X4BNet/lists_vpn curated inputs (MIT). Generated IP lists are not used.',
    retrieved: today(),
    counts: { vpnAsns: vpn.length, datacenterAsns: datacenter.length },
  };
  return { meta, blob: gzip(JSON.stringify({ vpn, datacenter })) };
}
