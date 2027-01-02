export interface OutlineSection {
  level: number;
  text: string;
  startLine: number; // 0-indexed heading line
  endLine: number; // exclusive line index of end of section
}

/**
 * Extract H1-H3 headings with their owning section line ranges.
 * Skips YAML frontmatter and fenced code blocks.
 */
export function extractOutlineSections(content: string): OutlineSection[] {
  const lines = content.split(/\r?\n/);
  const headings: Array<{ level: number; text: string; startLine: number }> = [];
  let inFence = false;
  let inFrontmatter = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (i === 0 && line.trim() === '---') {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (line.trim() === '---' || line.trim() === '...') {
        inFrontmatter = false;
      }
      continue;
    }
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const m = line.match(/^(#{1,3})\s+(.+?)\s*#*\s*$/);
    if (m) {
      headings.push({
        level: m[1].length,
        text: m[2].trim(),
        startLine: i,
      });
    }
  }

  return headings.map((h, idx) => {
    let endLine = lines.length;
    for (let j = idx + 1; j < headings.length; j += 1) {
      if (headings[j].level <= h.level) {
        endLine = headings[j].startLine;
        break;
      }
    }
    return { ...h, endLine };
  });
}

/**
 * Reorder a section in the note's outline from `fromIndex` to `toIndex`.
 * Moves the full heading block (including nested subheadings and body lines).
 * Refuses moves that would drop a section inside itself.
 */
export function reorderOutlineSection(
  content: string,
  fromIndex: number,
  toIndex: number,
): string {
  if (fromIndex === toIndex) return content;
  const sections = extractOutlineSections(content);
  const from = sections[fromIndex];
  const to = sections[toIndex];
  if (!from || !to) return content;

  // Don't allow dropping a parent section inside one of its own descendants
  if (to.startLine >= from.startLine && to.startLine < from.endLine) {
    return content;
  }

  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);

  const moving = lines.slice(from.startLine, from.endLine);

  let nextLines: string[];
  if (from.startLine < to.startLine) {
    // Moving down: place after the target section
    const before = lines.slice(0, from.startLine);
    const middle = lines.slice(from.endLine, to.endLine);
    const after = lines.slice(to.endLine);
    nextLines = [...before, ...middle, ...moving, ...after];
  } else {
    // Moving up: place before the target section
    const before = lines.slice(0, to.startLine);
    const middle = lines.slice(to.startLine, from.startLine);
    const after = lines.slice(from.endLine);
    nextLines = [...before, ...moving, ...middle, ...after];
  }

  return nextLines.join(eol);
}
