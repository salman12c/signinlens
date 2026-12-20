/**
 * Enrichment: turns a canonical record into network, location, app, user-agent and error
 * context. Both editions classify networks from the export's ASN column; the full edition can
 * also look up the ASN from the IP (when the column is missing or blank), name the network,
 * spot Tor exits and match a user-loaded range pack.
 */
import manifest from 'virtual:sil-data/manifest';
import errorCodes from 'virtual:sil-data/error-codes';
import x4bnet from 'virtual:sil-data/asn-x4bnet';
import geo from 'virtual:sil-data/geo';
import curatedAsns from 'virtual:sil-curated/asn-classes';
import curatedApps from 'virtual:sil-curated/apps';
import curatedErrors from 'virtual:sil-curated/error-overrides';
import curatedUas from 'virtual:sil-curated/tooling-uas';
import type { SignInRecord } from '../parse/record.ts';
import type { ParsedLocation } from '../parse/values.ts';
import { decodeDatasetText } from './blob.ts';
import { AsnClassifier, type AsnClassification, type CuratedAsn } from './asn.ts';
import { Gazetteer, type Coords } from './geo.ts';
import {
  ErrorCatalog,
  type ErrorInfo,
  type ErrorOverride,
  type MicrosoftErrorEntry,
} from './errors.ts';
import { AppCatalog, type AppInfo } from './apps.ts';
import { ToolingUaMatcher, type ToolingMatch, type ToolingUaSpec } from './ua.ts';
import { Allowlist, type AllowlistMatch } from './allowlist.ts';
import type { IpDatasets, RangePack } from './ip/index.ts';
import type { RangeMatch } from './ip/rangepack.ts';

export interface NetworkInfo {
  asn: number | null;
  /** Where the ASN came from: the export's column, or the bundled IP lookup (full edition). */
  asnSource: 'csv' | 'ip-lookup' | null;
  /** Network name: curated name, else the IPtoASN AS name (full edition). */
  name: string | null;
  classification: AsnClassification | null;
  /** Tor exit as of the list date (full edition). */
  tor: { asOf: string } | null;
  /** Matches from the user's range pack (full edition). */
  ranges: RangeMatch[];
  allowlisted: AllowlistMatch | null;
}

export interface Enrichment {
  network: NetworkInfo;
  coords: Coords | null;
  app: AppInfo | null;
  resource: AppInfo | null;
  tooling: ToolingMatch | null;
  error: ErrorInfo | null;
}

export interface Catalogs {
  asn: AsnClassifier;
  gazetteer: Gazetteer;
  errors: ErrorCatalog;
  apps: AppCatalog;
  tooling: ToolingUaMatcher;
  ip: IpDatasets | null;
}

let catalogs: Promise<Catalogs> | null = null;

/** Decode every dataset once per worker. */
export function loadCatalogs(): Promise<Catalogs> {
  catalogs ??= (async () => {
    const [codesText, x4Text, geoText] = await Promise.all([
      decodeDatasetText(errorCodes.b64),
      decodeDatasetText(x4bnet.b64),
      decodeDatasetText(geo.b64),
    ]);
    let ip: IpDatasets | null = null;
    if (__SIL_EDITION__ === 'full') {
      const mod = await import('./ip/index.ts');
      ip = await mod.loadIpDatasets();
    }
    return {
      asn: new AsnClassifier(curatedAsns as CuratedAsn[], JSON.parse(x4Text)),
      gazetteer: Gazetteer.fromText(geoText),
      errors: new ErrorCatalog(
        JSON.parse(codesText) as Record<string, MicrosoftErrorEntry>,
        curatedErrors as Record<string, ErrorOverride>,
      ),
      apps: new AppCatalog(curatedApps as AppInfo[]),
      tooling: new ToolingUaMatcher(curatedUas as ToolingUaSpec[]),
      ip,
    };
  })();
  return catalogs;
}

/** Parse a user range pack (full edition only; returns null in lite). */
export async function parseRangePack(text: string): Promise<RangePack | null> {
  if (__SIL_EDITION__ !== 'full') return null;
  const mod = await import('./ip/index.ts');
  return mod.RangePack.parse(text);
}

export const datasetManifest = manifest;

export class Enricher {
  private readonly networkCache = new Map<string, NetworkInfo>();
  private readonly coordsCache = new Map<string, Coords | null>();

  constructor(
    private readonly c: Catalogs,
    private readonly allowlist: Allowlist | null = null,
    private readonly rangePack: RangePack | null = null,
  ) {}

  network(ip: string | null, csvAsn: number | null): NetworkInfo {
    const key = `${ip ?? ''}|${csvAsn ?? ''}`;
    const cached = this.networkCache.get(key);
    if (cached) return cached;

    let asn = csvAsn;
    let asnSource: NetworkInfo['asnSource'] = csvAsn !== null ? 'csv' : null;
    if (asn === null && this.c.ip && ip) {
      asn = this.c.ip.ipasn.lookup(ip);
      if (asn !== null) asnSource = 'ip-lookup';
    }
    const classification = this.c.asn.classify(asn);
    const name =
      classification?.name ??
      (asn !== null ? (this.c.asn.curatedName(asn) ?? this.c.ip?.names.get(asn) ?? null) : null);
    const info: NetworkInfo = {
      asn,
      asnSource,
      name,
      classification,
      tor: this.c.ip?.tor.has(ip) ? { asOf: this.c.ip.tor.asOf } : null,
      ranges: this.rangePack?.match(ip) ?? [],
      allowlisted: this.allowlist?.match(ip, asn) ?? null,
    };
    if (this.networkCache.size < 200_000) this.networkCache.set(key, info);
    return info;
  }

  /** Coordinates for a parsed location (cached: exports repeat a few locations many times). */
  locate(geo: ParsedLocation | null): Coords | null {
    if (!geo) return null;
    const key = `${geo.city ?? ''}|${geo.region ?? ''}|${geo.country ?? ''}`;
    if (this.coordsCache.has(key)) return this.coordsCache.get(key)!;
    const coords = this.c.gazetteer.locate(geo);
    if (this.coordsCache.size < 50_000) this.coordsCache.set(key, coords);
    return coords;
  }

  app(id: string | null): AppInfo | null {
    return this.c.apps.lookup(id);
  }

  tooling(userAgent: string | null): ToolingMatch | null {
    return this.c.tooling.match(userAgent);
  }

  enrich(r: SignInRecord): Enrichment {
    return {
      network: this.network(r.ip, r.asn),
      coords: this.locate(r.geo),
      app: this.c.apps.lookup(r.appId),
      resource: this.c.apps.lookup(r.resourceId),
      tooling: this.c.tooling.match(r.userAgent),
      error: this.c.errors.explain(r.errorCode),
    };
  }
}
