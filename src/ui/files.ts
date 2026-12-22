import type { Slot } from '../core/schema/coverage';

/** A file in the Files pane. */
export interface AddedFile {
  id: number;
  file: File;
  state: 'checking' | 'ok' | 'bad';
  kind: 'signins' | 'authDetails' | 'rangePack' | null;
  slot: Slot;
  /** False when the file name doesn't say which sign-in export it is. */
  named: boolean;
  reason: string | null;
  columns: string[];
  /** Filled in once the file has been read. */
  rows: number | null;
}

export function tagOf(f: Pick<AddedFile, 'kind' | 'slot'>): string {
  if (f.kind === 'authDetails') return 'AuthDetails';
  if (f.kind === 'rangePack') return 'Range pack';
  return f.slot === 'interactive' ? 'Interactive' : 'Non-interactive';
}
