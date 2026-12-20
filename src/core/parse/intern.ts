/**
 * String interning. Sign-in exports repeat the same app names, locations, UPNs and session IDs
 * on thousands of rows; sharing one string per distinct value keeps memory bounded on large
 * files. Unique-per-row values (request IDs, token IDs) are not interned.
 */
export class Interner {
  private readonly pool = new Map<string, string>();
  constructor(private readonly limit = 2_000_000) {}

  intern<T extends string | null>(value: T): T {
    if (value === null) return value;
    const hit = this.pool.get(value);
    if (hit !== undefined) return hit as T;
    if (this.pool.size < this.limit) this.pool.set(value, value);
    return value;
  }

  get size(): number {
    return this.pool.size;
  }
}
