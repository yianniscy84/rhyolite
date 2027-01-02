/**
 * Pure Markdown lint & format helper.
 * Leaves YAML frontmatter and fenced code blocks untouched.
 * Fixes trailing spaces, heading spacing, list marker spacing,
 * excess consecutive blank lines, and trailing newline.
 */
export function lintAndFormatMarkdown(content: string): string {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const rawLines = content.split(/\r?\n/);
  const result: string[] = [];

  let i = 0;

  // Preserve YAML frontmatter verbatim
  if (rawLines.length > 0 && rawLines[0].trim() === '---') {
    result.push(rawLines[0]);
    i = 1;
    while (i < rawLines.length) {
      result.push(rawLines[i]);
      if (rawLines[i].trim() === '---' || rawLines[i].trim() === '...') {
        i += 1;
        break;
      }
      i += 1;
    }
  }

  let inFence = false;
  let blankRun = 0;

  const isHeading = (line: string) => /^#{1,6}[ \t]+/.test(line);

  for (; i < rawLines.length; i += 1) {
    const original = rawLines[i];

    // Toggle fenced code blocks and preserve their inner lines verbatim
    if (/^\s*(```|~~~)/.test(original)) {
      inFence = !inFence;
      blankRun = 0;
      result.push(original.replace(/[ \t]+$/, ''));
      continue;
    }
    if (inFence) {
      result.push(original);
      continue;
    }

    // Strip trailing whitespace
    let line = original.replace(/[ \t]+$/, '');

    // Collapse excess blank lines to at most one
    if (line === '') {
      if (result.length === 0) continue;
      blankRun += 1;
      if (blankRun <= 1) {
        result.push('');
      }
      continue;
    }

    // Normalize heading spacing: "##  Heading" -> "## Heading"
    if (isHeading(line)) {
      line = line.replace(/^(#{1,6})[ \t]+/, '$1 ');
      // Ensure blank line before heading (unless start of body or immediately after frontmatter)
      const prev = result[result.length - 1];
      if (prev !== undefined && prev !== '' && prev.trim() !== '---' && prev.trim() !== '...') {
        result.push('');
      }
      result.push(line);
      blankRun = 0;

      // Ensure blank line after heading if the next non-EOF line is non-empty
      const next = rawLines[i + 1];
      if (next !== undefined && next.replace(/[ \t]+$/, '') !== '') {
        result.push('');
        blankRun = 1;
      }
      continue;
    }

    // Normalize unordered/ordered list marker spacing:
    // "-   item" -> "- item", "1.   item" -> "1. item"
    // Also supports indented lists and task lists.
    line = line.replace(/^(\s*[-*+])[ \t]{2,}/, '$1 ');
    line = line.replace(/^(\s*\d+[.)])[ \t]{2,}/, '$1 ');

    blankRun = 0;
    result.push(line);
  }

  // Trim trailing blank lines
  while (result.length > 0 && result[result.length - 1] === '') {
    result.pop();
  }

  if (result.length === 0) return '';
  return `${result.join(eol)}${eol}`;
}
