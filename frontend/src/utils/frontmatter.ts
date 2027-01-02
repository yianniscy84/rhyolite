export interface ParsedFrontmatter {
  raw: string | null;
  body: string;
  data: Record<string, unknown>;
}

const FRONTMATTER_RE = /^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?=\r?\n|$)/m;

function unquoteKey(raw: string): string {
  const key = raw.trim();
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    return key.slice(1, -1);
  }
  return key;
}

function splitTopLevel(value: string, separator: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quote: string | null = null;
  let depth = 0;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (quote) {
      current += ch;
      if (ch === quote && value[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '[' || ch === '{') depth += 1;
    if (ch === ']' || ch === '}') depth -= 1;
    if (ch === separator && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts;
}

function parseInlineValue(raw: string): unknown {
  const value = raw.trim();
  if (!value) return null;
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value);
    } catch {
      return value.slice(1, -1);
    }
  }
  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  if (value === '[]') return [];
  if (value === '{}') return {};
  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim();
    if (!inner) return [];
    return splitTopLevel(inner, ',').map((item) => parseInlineValue(item));
  }
  if (value.startsWith('{') && value.endsWith('}')) {
    const inner = value.slice(1, -1).trim();
    if (!inner) return {};
    const obj: Record<string, unknown> = {};
    for (const pair of splitTopLevel(inner, ',')) {
      const colon = pair.indexOf(':');
      if (colon < 0) continue;
      const key = unquoteKey(pair.slice(0, colon));
      obj[key] = parseInlineValue(pair.slice(colon + 1));
    }
    return obj;
  }
  if (/^(true|false)$/i.test(value)) return value.toLowerCase() === 'true';
  if (/^(null|~)$/i.test(value)) return null;
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return value;
}

function parseBlockLines(lines: string[]): unknown {
  const meaningful = lines.filter((line) => line.trim() && !line.trim().startsWith('#'));
  if (meaningful.length === 0) return null;
  if (meaningful.every((line) => /^\s*-\s?/.test(line) || line.trim() === '-')) {
    return meaningful.map((line) =>
      parseInlineValue(line.replace(/^\s*-\s?/, '')),
    );
  }
  if (meaningful.some((line) => /^\s*[^#][^:]*:(\s|$)/.test(line))) {
    const dedented = meaningful.map((line) => line.replace(/^[ \t]+/, ''));
    return parseYamlLines(dedented);
  }
  return meaningful.map((line) => line.trim()).join('\n');
}

function parseYamlLines(lines: string[]): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) {
      i += 1;
      continue;
    }
    const match = line.match(/^([^\s#][^:]*?):(?:[ \t]+(.*))?$/);
    if (!match) {
      i += 1;
      continue;
    }
    const key = unquoteKey(match[1]);
    const rest = (match[2] ?? '').trim();
    let j = i + 1;
    const block: string[] = [];
    while (j < lines.length) {
      const next = lines[j];
      if (/^[^\s#][^:]*:(?:[ \t]|$)/.test(next)) break;
      if (/^\s*-\s?/.test(next) || /^[ \t]/.test(next) || !next.trim()) {
        block.push(next);
        j += 1;
      } else {
        break;
      }
    }
    data[key] = rest ? parseInlineValue(rest) : parseBlockLines(block);
    i = j;
  }
  return data;
}

export function parseFrontmatter(content: string): ParsedFrontmatter {
  const match = FRONTMATTER_RE.exec(content);
  if (!match || match.index !== 0) {
    return { raw: null, body: content, data: {} };
  }
  return {
    raw: match[1],
    body: content.slice(match[0].length),
    data: parseYamlLines(match[1].split(/\r?\n/)),
  };
}

function needsQuotes(value: string): boolean {
  if (!value) return true;
  if (/^\s|\s$/.test(value)) return true;
  if (/[\n\r\t:#[\]{},&*!|>'"%@`]/.test(value)) return true;
  if (/^[-?]/.test(value)) return true;
  if (/^(true|false|null|~|yes|no|on|off)$/i.test(value)) return true;
  if (/^-?\d+(\.\d+)?$/.test(value)) return true;
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return true;
  return false;
}

function serializeScalar(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  if (typeof value === 'string') {
    return needsQuotes(value) ? JSON.stringify(value) : value;
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => serializeScalar(item)).join(', ')}]`;
  }
  return JSON.stringify(value);
}

function serializeKey(key: string): string {
  return /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(key) ? key : JSON.stringify(key);
}

export function serializeFrontmatterProperty(key: string, value: unknown): string[] {
  const safeKey = serializeKey(key);
  if (value === undefined) return [];
  if (value === null) return [`${safeKey}: null`];
  if (Array.isArray(value)) {
    if (value.length === 0) return [`${safeKey}: []`];
    return [
      `${safeKey}:`,
      ...value.map((item) => `- ${serializeScalar(item)}`),
    ];
  }
  return [`${safeKey}: ${serializeScalar(value)}`];
}

interface FrontmatterBlock {
  key: string | null;
  lines: string[];
}

function splitBlocks(raw: string): FrontmatterBlock[] {
  const lines = raw.split(/\r?\n/);
  const blocks: FrontmatterBlock[] = [];
  let current: FrontmatterBlock = { key: null, lines: [] };
  for (const line of lines) {
    const match = line.match(/^([^\s#][^:]*?):(?:[ \t]|$)/);
    if (match) {
      if (current.key !== null || current.lines.length > 0) blocks.push(current);
      current = { key: unquoteKey(match[1]), lines: [line] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.key !== null || current.lines.length > 0) blocks.push(current);
  return blocks;
}

/**
 * Set one frontmatter property while leaving every other block byte-for-byte
 * unchanged. Passing `undefined` removes the property.
 */
export function setFrontmatterProperty(
  content: string,
  key: string,
  value: unknown,
): string {
  const match = FRONTMATTER_RE.exec(content);
  if (!match || match.index !== 0) {
    if (value === undefined) return content;
    const lines = serializeFrontmatterProperty(key, value);
    if (lines.length === 0) return content;
    const body = content.startsWith('\n') || content.startsWith('\r\n') ? content : `\n${content}`;
    return `---\n${lines.join('\n')}\n---\n${content ? body : ''}`;
  }

  const eol = match[1].includes('\r\n') ? '\r\n' : '\n';
  const blocks = splitBlocks(match[1]);
  const lower = key.toLowerCase();
  const existingIdx = blocks.findIndex(
    (block) => block.key !== null && block.key.toLowerCase() === lower,
  );
  const newLines = serializeFrontmatterProperty(key, value);
  if (value === undefined) {
    if (existingIdx >= 0) blocks.splice(existingIdx, 1);
  } else if (existingIdx >= 0) {
    blocks[existingIdx] = { key, lines: newLines };
  } else {
    blocks.push({ key, lines: newLines });
  }

  const suffix = content.slice(match[0].length);
  const remaining = blocks
    .map((block) => block.lines.join(eol).replace(/[\r\n]+$/, ''))
    .filter((block) => block.length > 0);
  if (remaining.length === 0) {
    return suffix.replace(/^(?:\r?\n)+/, '');
  }
  return `---${eol}${remaining.join(eol)}${eol}---${suffix}`;
}
