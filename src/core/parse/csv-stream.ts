/**
 * Streaming CSV reader for large exports (500k+ rows) that never holds the whole file in memory.
 *
 * Why not Papa's own File streaming: it slices files at fixed byte offsets and decodes each
 * slice separately, which corrupts any multi-byte UTF-8 character (é, ł, 中) that straddles a
 * slice boundary. Here the bytes go through one streaming TextDecoder, the text is cut only at
 * record boundaries outside quotes, and Papa parses each complete batch (RFC 4180 quoting).
 *
 * Works the same in a Web Worker and in Node (both have Blob.stream and TextDecoder), and
 * awaits between reads, so a cancel request is noticed promptly.
 */
import Papa from 'papaparse';

export interface CsvHandlers {
  /** Called once with the header row. Return false to stop reading this file. */
  onHeader(headers: string[]): boolean | void;
  /** Called with each batch of data rows. `firstRow` is the 1-based number of the first one. */
  onRows(rows: string[][], firstRow: number): void;
  /** Bytes read so far and the total. */
  onProgress?(bytesRead: number, bytesTotal: number): void;
}

export interface CsvOptions {
  signal?: AbortSignal;
  /** Parse once this many characters are buffered. */
  batchChars?: number;
  /** A single record longer than this is treated as malformed (e.g. an unclosed quote). */
  maxRecordChars?: number;
}

export interface CsvResult {
  rows: number;
  bytes: number;
  aborted: boolean;
  /** Papa-reported quoting problems (row-level, non-fatal). */
  quoteErrors: number;
  /** Set when the file could not be read to the end. */
  fatal?: string;
}

/** Index just past the last newline that is not inside a quoted field, or 0 if none. */
export function lastRecordEnd(text: string): number {
  let inQuotes = false;
  let last = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 34 /* " */) inQuotes = !inQuotes;
    else if (c === 10 /* \n */ && !inQuotes) last = i;
  }
  return last + 1;
}

export async function streamCsv(
  blob: Blob,
  handlers: CsvHandlers,
  options: CsvOptions = {},
): Promise<CsvResult> {
  const batchChars = options.batchChars ?? 1 << 20;
  const maxRecordChars = options.maxRecordChars ?? 64 << 20;
  const total = blob.size;
  const result: CsvResult = { rows: 0, bytes: 0, aborted: false, quoteErrors: 0 };
  // TextDecoder drops a leading BOM by default.
  const decoder = new TextDecoder('utf-8');
  const reader = blob.stream().getReader();
  let carry = '';
  let headerSeen = false;
  let stopped = false;

  const parse = (text: string) => {
    if (!text) return;
    const parsed = Papa.parse<string[]>(text, { delimiter: ',', skipEmptyLines: true });
    result.quoteErrors += parsed.errors.filter((e) => e.type === 'Quotes').length;
    let rows = parsed.data;
    if (!headerSeen && rows.length) {
      headerSeen = true;
      const header = rows[0]!.map((h, i) => (i === 0 ? h.replace(/^\uFEFF/, '') : h));
      if (handlers.onHeader(header) === false) {
        stopped = true;
        return;
      }
      rows = rows.slice(1);
    }
    if (rows.length) {
      handlers.onRows(rows, result.rows + 1);
      result.rows += rows.length;
    }
  };

  // Quote state at the end of `carry`, and the index just past its last record boundary.
  // Updated incrementally so every character is scanned once, even for hostile input.
  let inQuotes = false;
  let lastEnd = 0;
  const SLICE = Math.min(256 * 1024, batchChars);

  try {
    outer: for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (let off = 0; off < value.byteLength; off += SLICE) {
        if (options.signal?.aborted) {
          result.aborted = true;
          break outer;
        }
        const piece = decoder.decode(value.subarray(off, off + SLICE), { stream: true });
        for (let i = 0; i < piece.length; i++) {
          const c = piece.charCodeAt(i);
          if (c === 34 /* " */) inQuotes = !inQuotes;
          else if (c === 10 /* \n */ && !inQuotes) lastEnd = carry.length + i + 1;
        }
        carry += piece;
        result.bytes += Math.min(SLICE, value.byteLength - off);
        if (carry.length >= batchChars && lastEnd > 0) {
          parse(carry.slice(0, lastEnd));
          carry = carry.slice(lastEnd);
          lastEnd = 0;
          if (stopped) break outer;
        } else if (lastEnd === 0 && carry.length > maxRecordChars) {
          result.fatal = 'A single record is far too long; the file may have an unclosed quote.';
          break outer;
        }
        handlers.onProgress?.(result.bytes, total);
      }
    }
    if (!result.aborted && !result.fatal && !stopped) {
      carry += decoder.decode();
      parse(carry);
      handlers.onProgress?.(total, total);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return result;
}

/** Read only the header row (first 256 KB is plenty for any real export). */
export async function readHeaderRow(blob: Blob): Promise<string[]> {
  const head = await blob.slice(0, 256 * 1024).arrayBuffer();
  const text = new TextDecoder('utf-8').decode(head);
  const end = lastRecordEnd(text);
  const firstLine = end > 0 ? text.slice(0, end) : text;
  const parsed = Papa.parse<string[]>(firstLine, { delimiter: ',', preview: 1 });
  return (parsed.data[0] ?? []).map((h, i) => (i === 0 ? h.replace(/^\uFEFF/, '') : h));
}
