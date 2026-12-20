/**
 * ASN classification (both editions): curated classes (data/curated/asn-classes.yaml, verified
 * against RIPEstat) override X4BNet's curated VPN and datacenter ASN lists.
 */
export const ASN_CLASSES = [
  'vpn-provider',
  'hosting',
  'cloud',
  'ztna-secure-web-gateway',
  'privacy-relay',
  'mobile',
  'isp-residential',
  'microsoft',
] as const;
export type AsnClass = (typeof ASN_CLASSES)[number];

export interface CuratedAsn {
  asn: number;
  name: string;
  class: AsnClass;
  note?: string;
}

export interface AsnClassification {
  class: AsnClass;
  /** Display name for the network, when known. */
  name: string | null;
  source: 'curated' | 'x4bnet-vpn' | 'x4bnet-datacenter';
  note?: string;
}

export const ASN_CLASS_LABEL: Record<AsnClass, string> = {
  'vpn-provider': 'VPN provider',
  hosting: 'hosting provider',
  cloud: 'public cloud',
  'ztna-secure-web-gateway': 'secure web gateway / zero-trust egress',
  'privacy-relay': 'privacy relay',
  mobile: 'mobile network',
  'isp-residential': 'residential broadband',
  microsoft: 'Microsoft network',
};

export class AsnClassifier {
  private readonly curated = new Map<number, CuratedAsn>();
  private readonly vpn: Set<number>;
  private readonly datacenter: Set<number>;

  constructor(curated: CuratedAsn[], x4bnet: { vpn: number[]; datacenter: number[] }) {
    for (const c of curated) {
      if (!ASN_CLASSES.includes(c.class))
        throw new Error(`unknown ASN class ${c.class} for AS${c.asn}`);
      this.curated.set(c.asn, c);
    }
    this.vpn = new Set(x4bnet.vpn);
    this.datacenter = new Set(x4bnet.datacenter);
  }

  classify(asn: number | null): AsnClassification | null {
    if (asn === null) return null;
    const c = this.curated.get(asn);
    if (c)
      return {
        class: c.class,
        name: c.name,
        source: 'curated',
        ...(c.note ? { note: c.note } : {}),
      };
    if (this.vpn.has(asn)) return { class: 'vpn-provider', name: null, source: 'x4bnet-vpn' };
    if (this.datacenter.has(asn))
      return { class: 'hosting', name: null, source: 'x4bnet-datacenter' };
    return null;
  }

  curatedName(asn: number): string | null {
    return this.curated.get(asn)?.name ?? null;
  }
}
