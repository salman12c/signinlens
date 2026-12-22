import type { Attachment } from 'svelte/attachments';

/** Closes a menu on Escape or on a press outside it. */
export function dismiss(close: () => void): Attachment<HTMLElement> {
  return (node) => {
    const press = (e: PointerEvent) => {
      if (!node.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close();
      node.querySelector<HTMLElement>('[aria-expanded]')?.focus();
    };
    document.addEventListener('pointerdown', press);
    node.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', press);
      node.removeEventListener('keydown', key);
    };
  };
}
