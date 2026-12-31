export type ImportKind = 'note' | 'image' | 'unsupported';

const IMAGE_RE = /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i;
const NOTE_RE = /\.(md|markdown)$/i;

/** Classify a dropped file by name for sidebar import. */
export function importKind(filename: string): ImportKind {
  if (NOTE_RE.test(filename)) return 'note';
  if (IMAGE_RE.test(filename)) return 'image';
  return 'unsupported';
}
