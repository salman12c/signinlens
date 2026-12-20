/** Full edition only. Tor exit addresses (Tor Metrics, CC0), with the list's date. */
import { parseIp } from '../../parse/values.ts';

export class TorExits {
  private readonly ips: Set<string>;
  constructor(
    ips: string[],
    readonly asOf: string,
    readonly from: string,
  ) {
    this.ips = new Set(ips.map((ip) => parseIp(ip)).filter((x): x is string => !!x));
  }
  has(ip: string | null): boolean {
    return !!ip && this.ips.has(ip);
  }
  get size(): number {
    return this.ips.size;
  }
}
