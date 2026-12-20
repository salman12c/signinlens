#!/usr/bin/env tsx
/**
 * Build a SignInLens range pack ON YOUR OWN MACHINE from public provider lists that carry no
 * redistribution licence (so SignInLens can't bundle them):
 *
 *   AWS ip-ranges.json · Google Cloud cloud.json · Azure Service Tags · Apple iCloud Private
 *   Relay egress ranges · Mullvad relay list
 *
 *   pnpm range-pack [output-file]      (default: signinlens-range-pack.txt)
 *
 * Then load the file into the full edition. It stays in browser memory only.
 * Each provider is optional: one that fails to download is skipped with a warning.
 */
import { writeFileSync } from 'node:fs';

const out = process.argv[2] ?? 'signinlens-range-pack.txt';
const lines: string[] = [];
const add = (cidr: string, category: string, label: string) =>
  lines.push(`${cidr}\t${category}\t${label}`);

async function get(url: string): Promise<Response> {
  const res = await fetch(url, { headers: { 'user-agent': 'signinlens-range-pack' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

const providers: Record<string, () => Promise<number>> = {
  async aws() {
    const j = (await (await get('https://ip-ranges.amazonaws.com/ip-ranges.json')).json()) as {
      prefixes: { ip_prefix: string; region: string; service: string }[];
      ipv6_prefixes: { ipv6_prefix: string; region: string; service: string }[];
    };
    // AWS lists most prefixes under AMAZON and again under a specific service; keep the specific one.
    const best = new Map<string, { region: string; service: string }>();
    for (const p of [
      ...j.prefixes.map((x) => ({ ...x, cidr: x.ip_prefix })),
      ...j.ipv6_prefixes.map((x) => ({ ...x, cidr: x.ipv6_prefix })),
    ]) {
      const cur = best.get(p.cidr);
      if (!cur || cur.service === 'AMAZON')
        best.set(p.cidr, { region: p.region, service: p.service });
    }
    for (const [cidr, p] of best) add(cidr, 'cloud', `AWS ${p.region} (${p.service})`);
    return best.size;
  },
  async google() {
    const j = (await (await get('https://www.gstatic.com/ipranges/cloud.json')).json()) as {
      prefixes: { ipv4Prefix?: string; ipv6Prefix?: string; scope: string }[];
    };
    for (const p of j.prefixes)
      add((p.ipv4Prefix ?? p.ipv6Prefix)!, 'cloud', `Google Cloud ${p.scope}`);
    return j.prefixes.length;
  },
  async azure() {
    const page = await (
      await get('https://www.microsoft.com/en-us/download/details.aspx?id=56519')
    ).text();
    const url = /https:\/\/download\.microsoft\.com\/[^"']+ServiceTags_Public_\d+\.json/.exec(
      page,
    )?.[0];
    if (!url) throw new Error('Service Tags download link not found');
    const j = (await (await get(url)).json()) as {
      values: { name: string; properties: { region: string; addressPrefixes: string[] } }[];
    };
    let n = 0;
    for (const v of j.values) {
      if (!/^AzureCloud\./.test(v.name)) continue;
      for (const p of v.properties.addressPrefixes) {
        add(p, 'cloud', `Azure ${v.properties.region || v.name.split('.')[1]}`);
        n++;
      }
    }
    return n;
  },
  async apple() {
    const csv = await (await get('https://mask-api.icloud.com/egress-ip-ranges.csv')).text();
    let n = 0;
    for (const line of csv.split('\n')) {
      const cidr = line.split(',')[0]?.trim();
      if (cidr && cidr.includes('/')) {
        add(cidr, 'privacy-relay', 'Apple iCloud Private Relay');
        n++;
      }
    }
    return n;
  },
  async mullvad() {
    const relays = (await (await get('https://api.mullvad.net/www/relays/all/')).json()) as {
      hostname: string;
      ipv4_addr_in?: string;
      ipv6_addr_in?: string;
      active?: boolean;
    }[];
    let n = 0;
    for (const r of relays) {
      if (r.active === false) continue;
      if (r.ipv4_addr_in)
        add(`${r.ipv4_addr_in}/32`, 'vpn-provider', `Mullvad VPN (${r.hostname})`);
      if (r.ipv6_addr_in)
        add(`${r.ipv6_addr_in}/128`, 'vpn-provider', `Mullvad VPN (${r.hostname})`);
      n++;
    }
    return n;
  },
};

for (const [name, fn] of Object.entries(providers)) {
  try {
    console.log(`${name}: ${await fn()} entries`);
  } catch (err) {
    console.warn(`${name}: skipped (${String(err)})`);
  }
}
const header = [
  `# signinlens-range-pack v1 ${new Date().toISOString().slice(0, 10)}`,
  '# Built locally from public provider lists. Load it into SignInLens (full edition); it stays in memory only.',
  '# Format: <cidr>\\t<category>\\t<label>',
];
writeFileSync(out, `${header.join('\n')}\n${lines.join('\n')}\n`);
console.log(`wrote ${lines.length} ranges to ${out}`);
