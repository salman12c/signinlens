/**
 * Error code explanations: Microsoft's description (bundled `error-codes` dataset, CC BY 4.0)
 * plus SignInLens plain-English summaries for common codes (data/curated/error-overrides.yaml).
 */
export interface MicrosoftErrorEntry {
  name: string;
  description: string;
}

export interface ErrorOverride {
  category: string;
  plain: string;
  next: string;
  expected?: boolean;
  source?: string;
}

export interface ErrorInfo {
  code: number;
  /** Microsoft's symbolic name, if documented. */
  name: string | null;
  /** Microsoft's own description, if the code is in the public reference. */
  microsoft: string | null;
  plain: string | null;
  next: string | null;
  category: string | null;
  expected: boolean;
  /** False when the code is in neither Microsoft's reference nor our summaries. */
  documented: boolean;
}

export class ErrorCatalog {
  constructor(
    private readonly microsoft: Record<string, MicrosoftErrorEntry>,
    private readonly overrides: Record<string, ErrorOverride>,
  ) {}

  explain(code: number | null): ErrorInfo | null {
    if (code === null || code === 0) return null;
    const ms = this.microsoft[String(code)];
    const ov = this.overrides[String(code)];
    return {
      code,
      name: ms?.name || null,
      microsoft: ms?.description ?? null,
      plain: ov?.plain ?? null,
      next: ov?.next ?? null,
      category: ov?.category ?? null,
      expected: ov?.expected ?? false,
      documented: !!(ms || ov),
    };
  }

  get size(): number {
    return Object.keys(this.microsoft).length;
  }
}
