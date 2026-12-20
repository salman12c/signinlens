/**
 * Decode an embedded dataset: base64 → gzip → bytes, with the browser's native
 * DecompressionStream (also available in Node and Web Workers). Nothing touches the network:
 * `new Response(stream)` only wraps an in-memory stream.
 */
export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function decodeDataset(b64: string): Promise<Uint8Array> {
  return gunzip(base64ToBytes(b64));
}

export async function decodeDatasetText(b64: string): Promise<string> {
  return new TextDecoder().decode(await decodeDataset(b64));
}
