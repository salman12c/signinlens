/** Scripted and tooling user agents (data/curated/tooling-uas.yaml). */
export interface ToolingUaSpec {
  pattern: string;
  label: string;
  kind: 'legacy-auth' | 'http-library' | 'cli' | 'scripting';
  note?: string;
}

export interface ToolingMatch {
  label: string;
  kind: ToolingUaSpec['kind'];
}

export class ToolingUaMatcher {
  private readonly specs: { re: RegExp; label: string; kind: ToolingUaSpec['kind'] }[];
  private readonly cache = new Map<string, ToolingMatch | null>();

  constructor(specs: ToolingUaSpec[]) {
    this.specs = specs.map((s) => ({
      re: new RegExp(s.pattern, 'i'),
      label: s.label,
      kind: s.kind,
    }));
  }

  match(ua: string | null): ToolingMatch | null {
    if (!ua) return null;
    const hit = this.cache.get(ua);
    if (hit !== undefined) return hit;
    const spec = this.specs.find((s) => s.re.test(ua));
    const result = spec ? { label: spec.label, kind: spec.kind } : null;
    if (this.cache.size < 10_000) this.cache.set(ua, result);
    return result;
  }
}
