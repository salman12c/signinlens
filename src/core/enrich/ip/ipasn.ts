/**
 * Full edition only. IP → ASN lookup over the compiled IPtoASN table
 * (layout documented in scripts/data/compile-ipasn.ts): binary search over sorted range
 * starts. IPv6 uses the top 64 bits, compared as (hi, lo) u32 pairs; no BigInt.
 */
import { ipv4ToInt, ipv6Hi64 } from '../addr.ts';

export class IpAsnTable {
  private constructor(
    private readonly v4Starts: Uint32Array,
    private readonly v4Asns: Uint32Array,
    private readonly v6Hi: Uint32Array,
    private readonly v6Lo: Uint32Array,
    private readonly v6Asns: Uint32Array,
  ) {}

  static fromBytes(bytes: Uint8Array): IpAsnTable {
    const magic = new TextDecoder('latin1').decode(bytes.subarray(0, 8));
    if (magic !== 'SILIPv1\0') throw new Error('ipasn: bad magic');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let o = 8;
    const u32 = () => {
      const v = view.getUint32(o, true);
      o += 4;
      return v;
    };
    const n4 = u32();
    const n6 = u32();
    const v4Starts = new Uint32Array(n4);
    let acc = 0;
    for (let i = 0; i < n4; i++) {
      acc = (acc + u32()) >>> 0;
      v4Starts[i] = acc;
    }
    const v4Asns = new Uint32Array(n4);
    for (let i = 0; i < n4; i++) v4Asns[i] = u32();
    const dHi = new Uint32Array(n6);
    const dLo = new Uint32Array(n6);
    for (let i = 0; i < n6; i++) dHi[i] = u32();
    for (let i = 0; i < n6; i++) dLo[i] = u32();
    // Prefix-sum the 64-bit deltas with carry.
    const v6Hi = new Uint32Array(n6);
    const v6Lo = new Uint32Array(n6);
    let hi = 0;
    let lo = 0;
    for (let i = 0; i < n6; i++) {
      const sum = lo + dLo[i]!;
      lo = sum >>> 0;
      hi = (hi + dHi[i]! + (sum > 0xffffffff ? 1 : 0)) >>> 0;
      v6Hi[i] = hi;
      v6Lo[i] = lo;
    }
    const v6Asns = new Uint32Array(n6);
    for (let i = 0; i < n6; i++) v6Asns[i] = u32();
    return new IpAsnTable(v4Starts, v4Asns, v6Hi, v6Lo, v6Asns);
  }

  lookup(ip: string | null): number | null {
    if (!ip) return null;
    const v4 = ipv4ToInt(ip);
    if (v4 !== null) {
      const i = lastLE(this.v4Starts.length, (k) => this.v4Starts[k]! <= v4);
      const asn = i >= 0 ? this.v4Asns[i]! : 0;
      return asn || null;
    }
    const h = ipv6Hi64(ip);
    if (!h) return null;
    const [hi, lo] = h;
    const i = lastLE(
      this.v6Hi.length,
      (k) => this.v6Hi[k]! < hi || (this.v6Hi[k] === hi && this.v6Lo[k]! <= lo),
    );
    const asn = i >= 0 ? this.v6Asns[i]! : 0;
    return asn || null;
  }

  get counts() {
    return { ipv4: this.v4Starts.length, ipv6: this.v6Hi.length };
  }
}

/** Index of the last element for which `le(k)` holds in a sorted sequence, or -1. */
function lastLE(n: number, le: (k: number) => boolean): number {
  let lo = 0;
  let hi = n - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (le(mid)) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}
