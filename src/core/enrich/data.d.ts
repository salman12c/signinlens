/** Virtual modules provided by vite/datasets-plugin.ts. */
declare module 'virtual:sil-data/manifest' {
  export interface DatasetInfo {
    id: string;
    title: string;
    editions: ('full' | 'lite')[];
    source: string;
    revision?: string;
    licence: string;
    licenceUrl: string;
    attribution: string;
    retrieved: string;
    fastStaling?: boolean;
    counts: Record<string, number>;
    sha256: string;
    bytes: number;
    notes?: string;
  }
  const manifest: { edition: 'full' | 'lite'; datasets: DatasetInfo[] };
  export default manifest;
}
declare module 'virtual:sil-data/*' {
  const dataset: { marker: string; b64: string };
  export default dataset;
}
declare module 'virtual:sil-curated/*' {
  const data: unknown;
  export default data;
}
declare module 'virtual:sil-rules' {
  const rules: unknown[];
  export default rules;
}
declare module 'virtual:sil-map' {
  const map: import('../../../vite/map-plugin.ts').WorldMap;
  export default map;
}
