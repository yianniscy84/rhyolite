/** Convert pasted HTML from web pages into clean Markdown, stripping scripts/styles. */

const STRIP_TAGS = new Set(['script', 'style', 'noscript', 'iframe', 'object', 'embed', 'svg', 'head']);

function convertChildren(node: Node): string {
  let out = '';
  for (const child of Array.from(node.childNodes)) {
    out += convertNode(child);
  }
  return out;
}

function convertNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? '').replace(/\u00a0/g, ' ');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (STRIP_TAGS.has(tag)) return '';

  switch (tag) {
    case 'br':
      return '\n';
    case 'hr':
      return '\n\n---\n\n';
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const level = Number(tag[1]);
      const text = convertChildren(el).replace(/\s+/g, ' ').trim();
      return text ? `\n\n${'#'.repeat(level)} ${text}\n\n` : '';
    }
    case 'p': {
      const text = convertChildren(el).trim();
      return text ? `\n\n${text}\n\n` : '';
    }
    case 'strong':
    case 'b': {
      const text = convertChildren(el).trim();
      return text ? `**${text}**` : '';
    }
    case 'em':
    case 'i': {
      const text = convertChildren(el).trim();
      return text ? `*${text}*` : '';
    }
    case 'del':
    case 's': {
      const text = convertChildren(el).trim();
      return text ? `~~${text}~~` : '';
    }
    case 'code': {
      if (el.parentElement?.tagName.toLowerCase() === 'pre') {
        return el.textContent ?? '';
      }
      const text = (el.textContent ?? '').trim();
      return text ? `\`${text}\`` : '';
    }
    case 'pre': {
      const text = (el.textContent ?? '').replace(/\n$/, '');
      return text ? `\n\n\`\`\`\n${text}\n\`\`\`\n\n` : '';
    }
    case 'a': {
      const href = (el.getAttribute('href') ?? '').trim();
      const text = convertChildren(el).trim();
      if (!href || /^javascript:/i.test(href)) return text;
      if (!text || text === href) return href;
      return `[${text}](${href})`;
    }
    case 'blockquote': {
      const inner = convertChildren(el).trim();
      if (!inner) return '';
      const quoted = inner
        .split('\n')
        .map((line) => (line.trim() ? `> ${line}` : '>'))
        .join('\n');
      return `\n\n${quoted}\n\n`;
    }
    case 'ul': {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === 'li')
        .map((li) => `- ${convertChildren(li).trim().replace(/\n+/g, '\n  ')}`);
      return items.length ? `\n\n${items.join('\n')}\n\n` : '';
    }
    case 'ol': {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === 'li')
        .map((li, i) => `${i + 1}. ${convertChildren(li).trim().replace(/\n+/g, '\n   ')}`);
      return items.length ? `\n\n${items.join('\n')}\n\n` : '';
    }
    case 'li':
      return convertChildren(el);
    case 'img': {
      const src = (el.getAttribute('src') ?? '').trim();
      const alt = (el.getAttribute('alt') ?? '').trim();
      if (!src || /^data:/i.test(src) || /^javascript:/i.test(src)) return '';
      return `![${alt}](${src})`;
    }
    case 'table': {
      const rows = Array.from(el.querySelectorAll('tr'));
      if (rows.length === 0) return '';
      const matrix = rows.map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).map((cell) =>
          convertChildren(cell).replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim(),
        ),
      );
      const colCount = Math.max(...matrix.map((r) => r.length), 0);
      if (colCount === 0) return '';
      const pad = (r: string[]) => Array.from({ length: colCount }, (_, i) => r[i] ?? '');
      const header = `| ${pad(matrix[0]).join(' | ')} |`;
      const sep = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`;
      const bodyRows = matrix.slice(1).map((r) => `| ${pad(r).join(' | ')} |`);
      return `\n\n${[header, sep, ...bodyRows].join('\n')}\n\n`;
    }
    default:
      return convertChildren(el);
  }
}

/** Return true if clipboard HTML has meaningful formatting worth converting. */
export function hasRichHtml(html: string): boolean {
  return /<(h[1-6]|strong|b|em|i|a\s|ul|ol|blockquote|pre|code|table|hr)\b/i.test(html);
}

/** Convert an HTML snippet to clean Markdown. */
export function htmlToMarkdown(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const raw = convertChildren(doc.body);
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
