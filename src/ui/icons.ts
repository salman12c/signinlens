/** Icon outlines (24 × 24, stroked). Inline only: the page loads no images. */
export const ICONS = {
  lock: 'M6 11h12v10H6z M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11',
  upload: 'M12 16V4 M7 9l5-5 5 5 M4 20h16',
  download: 'M12 4v12 M7 11l5 5 5-5 M4 20h16',
  file: 'M6 3h8l4 4v14H6z M14 3v4h4',
  fileX: 'M6 3h8l4 4v14H6z M14 3v4h4 M9.5 12.5l5 5 M14.5 12.5l-5 5',
  x: 'M6 6l12 12 M18 6L6 18',
  chevron: 'M6 9l6 6 6-6',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8z M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  copy: 'M9 9h11v11H9z M5 15H4V4h11v1',
  check: 'M5 12.5l4.5 4.5L19 7',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14z M20 20l-4-4',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18z M12 11v5 M12 8h.01',
  eyeOff:
    'M3 3l18 18 M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-2.7 3.3 M6.6 6.6C4.1 8.2 3 12 3 12s4 6 9 6c1.6 0 3-.5 4.3-1.2',
  globe:
    'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18z M3 12h18 M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9 M12 3C9.5 5.6 8.2 8.6 8.2 12s1.3 6.4 3.8 9',
  code: 'M8 7l-5 5 5 5 M16 7l5 5-5 5 M14 4l-4 16',
  markdown: 'M4 6h16v12H4z M7 15V9l2.5 3L12 9v6 M15 9v6 M13.5 13l1.5 2 1.5-2',
  csv: 'M4 4h16v16H4z M4 10h16 M4 15h16 M10 4v16',
  shield: 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z M9 12l2 2 4-4',
} as const;
export type IconName = keyof typeof ICONS;
