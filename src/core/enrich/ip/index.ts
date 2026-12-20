/**
 * Full edition only. Everything under src/core/enrich/ip/ is reached solely through
 *   if (__SIL_EDITION__ === 'full') await import('./ip/index.ts')
 * so the lite build contains none of it (enforced by scripts/check-size.mjs).
 */
import ipasn from 'virtual:sil-data/ipasn';
import asnNames from 'virtual:sil-data/asn-names';
import tor from 'virtual:sil-data/tor-exits';
import { decodeDataset, decodeDatasetText } from '../blob.ts';
import { IpAsnTable } from './ipasn.ts';
import { TorExits } from './tor.ts';
import { RangePack } from './rangepack.ts';

export interface IpDatasets {
  ipasn: IpAsnTable;
  names: Map<number, string>;
  tor: TorExits;
}

function expectMarker(d: { marker: string }, marker: string) {
  if (d.marker !== marker) throw new Error(`dataset marker mismatch: expected ${marker}`);
}

export async function loadIpDatasets(): Promise<IpDatasets> {
  expectMarker(ipasn, 'SIL-DATASET-IPASN-v1');
  expectMarker(asnNames, 'SIL-DATASET-ASNNAMES-v1');
  expectMarker(tor, 'SIL-DATASET-TOR-v1');
  const [table, namesText, torText] = await Promise.all([
    decodeDataset(ipasn.b64).then((b) => IpAsnTable.fromBytes(b)),
    decodeDatasetText(asnNames.b64),
    decodeDatasetText(tor.b64),
  ]);
  const names = new Map<number, string>();
  for (const line of namesText.split('\n')) {
    const tab = line.indexOf('\t');
    if (tab > 0) names.set(Number(line.slice(0, tab)), line.slice(tab + 1));
  }
  const t = JSON.parse(torText) as { asOf: string; from: string; ips: string[] };
  return { ipasn: table, names, tor: new TorExits(t.ips, t.asOf, t.from) };
}

export { RangePack };
