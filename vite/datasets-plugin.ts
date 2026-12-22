import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { parse as parseYaml } from 'yaml';
import type { Plugin } from 'vite';
import type { Edition } from '../src/core/schema/edition.ts';

/**
 * Embeds build-time datasets and curated YAML into the bundle as virtual modules:
 *
 *   virtual:sil-data/manifest     dataset metadata for this edition (Verify page, staleness)
 *   virtual:sil-data/<id>         { marker, b64 } — gzipped dataset, base64-encoded
 *   virtual:sil-curated/<name>    data/curated/<name>.yaml as JSON
 *   virtual:sil-rules             every rules/*.yaml (rule metadata) without its reference links
 *
 * Importing a dataset that the manifest doesn't list for the current edition fails the build,
 * so an IP dataset can never slip into the lite file. IP datasets also carry a plain-text marker
 * that scripts/check-size.mjs looks for.
 */
export const DATASET_MARKERS: Record<string, string> = {
  ipasn: 'SIL-DATASET-IPASN-v1',
  'asn-names': 'SIL-DATASET-ASNNAMES-v1',
  'tor-exits': 'SIL-DATASET-TOR-v1',
};

interface ManifestEntry {
  id: string;
  editions: Edition[];
  file: string;
  [k: string]: unknown;
}

const PREFIX_DATA = 'virtual:sil-data/';
const PREFIX_CURATED = 'virtual:sil-curated/';
const RULES_ID = 'virtual:sil-rules';

/** Rule metadata files, parsed. Exported for scripts that check them. */
export function loadRuleFiles(dir = 'rules'): { file: string; data: unknown }[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .sort()
    .map((f) => ({
      file: `${dir}/${f}`,
      data: parseYaml(readFileSync(`${dir}/${f}`, 'utf8')) as unknown,
    }));
}

export function datasetsPlugin(edition: Edition, buildDir = 'data/build'): Plugin {
  const manifestPath = `${buildDir}/manifest.json`;
  const loadManifest = (): ManifestEntry[] => {
    if (!existsSync(manifestPath)) {
      throw new Error(
        `datasets: ${manifestPath} not found. Run "pnpm data:pull" (pinned release data) or "pnpm data:build" (fresh from upstream).`,
      );
    }
    return (JSON.parse(readFileSync(manifestPath, 'utf8')) as { datasets: ManifestEntry[] })
      .datasets;
  };

  return {
    name: 'signinlens:datasets',
    resolveId(id) {
      if (id === RULES_ID || id.startsWith(PREFIX_DATA) || id.startsWith(PREFIX_CURATED))
        return `\0${id}`;
      return null;
    },
    load(id) {
      const name = id.slice(1);
      const ours =
        name === RULES_ID || name.startsWith(PREFIX_DATA) || name.startsWith(PREFIX_CURATED);
      if (!id.startsWith('\0') || !ours) return null;
      if (name === RULES_ID) {
        const files = loadRuleFiles();
        for (const f of files) this.addWatchFile(f.file);
        // The page has no outbound links, so rule references stay in the repository.
        const rules = files.map((f) => {
          const rest = { ...(f.data as Record<string, unknown>) };
          delete rest.references;
          return rest;
        });
        return `export default ${JSON.stringify(rules)};`;
      }
      if (name.startsWith(PREFIX_CURATED)) {
        const file = `data/curated/${name.slice(PREFIX_CURATED.length)}.yaml`;
        this.addWatchFile(file);
        return `export default ${JSON.stringify(parseYaml(readFileSync(file, 'utf8')))};`;
      }
      const manifest = loadManifest();
      const dataId = name.slice(PREFIX_DATA.length);
      if (dataId === 'manifest') {
        const forEdition = manifest
          .filter((d) => d.editions.includes(edition))
          .map((d) => {
            const rest: Partial<ManifestEntry> = { ...d };
            delete rest.file;
            // Shown as plain text, never as links.
            for (const k of ['source', 'licenceUrl'])
              if (typeof rest[k] === 'string') rest[k] = rest[k].replace(/^https?:\/\//, '');
            return rest;
          });
        return `export default ${JSON.stringify({ edition, datasets: forEdition })};`;
      }
      const entry = manifest.find((d) => d.id === dataId);
      if (!entry) this.error(`datasets: unknown dataset "${dataId}"`);
      if (!entry.editions.includes(edition)) {
        this.error(`datasets: "${dataId}" is not part of the ${edition} edition but was imported`);
      }
      const b64 = readFileSync(`${buildDir}/${entry.file}`).toString('base64');
      const marker = DATASET_MARKERS[dataId] ?? '';
      return `export default { marker: ${JSON.stringify(marker)}, b64: ${JSON.stringify(b64)} };`;
    },
  };
}
