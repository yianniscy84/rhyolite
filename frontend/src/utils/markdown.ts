import DOMPurify from 'dompurify';
import { marked } from 'marked';
import i18n from '../i18n';
import type { NoteSummary } from '../types';

const FRONTMATTER_RE = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;

const CALLOUT_LABELS: Record<string, string> = {
  note: 'Note',
  info: 'Info',
  tip: 'Tip',
  success: 'Success',
  warning: 'Warning',
  caution: 'Caution',
  important: 'Important',
  danger: 'Danger',
};

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Join a vault-relative folder and a relative path, resolving `.`/`..` segments. */
export function joinVaultPath(folder: string, rel: string): string {
  const trimmed = rel.trim();
  if (trimmed.startsWith('/')) {
    return trimmed.replace(/^\/+/, '');
  }
  const parts: string[] = folder ? folder.split('/').filter(Boolean) : [];
  for (const seg of trimmed.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

export function isExternalUrl(value: string): boolean {
  return /^(https?:|data:|\/api\/)/i.test(value.trim());
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function stripFrontmatter(content: string): string {
  return content.replace(FRONTMATTER_RE, '');
}

function resolveWikilink(target: string, notes: NoteSummary[]): string | null {
  const cleaned = target.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!cleaned) return null;
  const noExt = cleaned.toLowerCase().endsWith('.md') ? cleaned.slice(0, -3) : cleaned;
  const lower = noExt.toLowerCase();

  for (const n of notes) {
    const nNoExt = n.path.toLowerCase().endsWith('.md') ? n.path.slice(0, -3) : n.path;
    if (nNoExt.toLowerCase() === lower) {
      return n.path;
    }
  }
  const stem = noExt.split('/').pop()?.toLowerCase() ?? lower;
  for (const n of notes) {
    if (n.title.toLowerCase() === stem) {
      return n.path;
    }
  }
  for (const n of notes) {
    if ((n.aliases ?? []).some((alias) => alias.trim().toLowerCase() === lower || alias.trim().toLowerCase() === stem)) {
      return n.path;
    }
  }
  return null;
}

/**
 * Render Obsidian-flavored Markdown to sanitized HTML.
 */
export function renderMarkdown(
  rawContent: string,
  notes: NoteSummary[],
  noteFolder = '',
): string {
  let body = stripFrontmatter(rawContent);

  // Protect fenced and inline code from wikilink/tag preprocessing
  const codePlaceholders: string[] = [];
  const stash = (match: string) => {
    const id = codePlaceholders.length;
    codePlaceholders.push(match);
    return `%%RHYOLITE_CODE_${id}%%`;
  };

  body = body.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, stash);
  body = body.replace(/`[^`\n]+`/g, stash);

  // Obsidian embeds: ![[image.png]] or ![[image.png|400]] / ![[image.png|400x300]]
  body = body.replace(/!\[\[([^[\]\n]+)\]\]/g, (_match, inner: string) => {
    const parts = inner.split('|');
    const filePath = parts[0].trim();
    const sizeMatch = parts[1]?.trim().match(/^(\d+)(?:x(\d+))?$/);
    const widthAttr = sizeMatch ? ` width="${sizeMatch[1]}"` : '';
    const heightAttr = sizeMatch?.[2] ? ` height="${sizeMatch[2]}"` : '';
    const resolvedPath = filePath.startsWith('.')
      ? joinVaultPath(noteFolder, safeDecodeURIComponent(filePath))
      : filePath;
    const src = `/api/attachment?path=${encodeURIComponent(resolvedPath)}`;
    const ext = filePath.split('.').pop()?.toLowerCase() ?? '';
    if (/\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(filePath)) {
      return `<img src="${src}" alt="${escapeAttr(filePath)}"${widthAttr}${heightAttr} data-attachment="${escapeAttr(resolvedPath)}" loading="lazy" />`;
    }
    if (['mp4', 'webm', 'mov'].includes(ext)) {
      return `<video controls preload="metadata" src="${src}"${widthAttr}${heightAttr} data-attachment="${escapeAttr(resolvedPath)}"></video>`;
    }
    if (['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) {
      return `<audio controls preload="metadata" src="${src}" data-attachment="${escapeAttr(resolvedPath)}"></audio>`;
    }
    if (ext === 'pdf') {
      return `<a href="${src}" data-attachment="${escapeAttr(resolvedPath)}">${escapeHtml(filePath)}</a>`;
    }
    // Note embeds and anything else: render as a normal wikilink so it stays clickable.
    const target = filePath.replace(/\.md$/i, '');
    const resolved = resolveWikilink(target, notes);
    const cls = resolved ? 'wikilink' : 'wikilink wikilink-missing';
    const dataPath = resolved ? ` data-resolved="${escapeAttr(resolved)}"` : '';
    return `<a href="#" class="${cls}" data-wikilink="${escapeAttr(target)}"${dataPath}>${escapeHtml(filePath)}</a>`;
  });

  // Standard Markdown relative images: ![alt](Attachments/photo.jpg)
  // Relative paths resolve against the containing note's folder.
  body = body.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (match, alt: string, rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (isExternalUrl(trimmed)) {
      return match;
    }
    const resolvedPath = joinVaultPath(noteFolder, safeDecodeURIComponent(trimmed));
    const src = `/api/attachment?path=${encodeURIComponent(resolvedPath)}`;
    return `<img src="${src}" alt="${escapeAttr(alt)}" data-attachment="${escapeAttr(resolvedPath)}" loading="lazy" />`;
  });

  // Protect standard Markdown links/autolinks so wikilink/tag preprocessing
  // cannot rewrite their destinations (e.g. the `#tag` in `[x](#section)`).
  body = body.replace(
    /\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|<((?:https?|ftp):\/\/[^>\s]+)>/g,
    stash,
  );

  // Prevent standalone <img> HTML tags from swallowing the next non-blank line
  // as a CommonMark HTML block (e.g. a Markdown link caption right below an embed).
  body = body.replace(/^(<img\b[^>]*\/>)(?=\r?\n[^\r\n])/gm, '$1\n');

  // Obsidian wikilinks: [[Target]], [[Target|Alias]], [[Target#Heading|Alias]]
  body = body.replace(/(?<!!)\[\[([^[\]\n]+)\]\]/g, (_match, inner: string) => {
    const [rawTarget, rawAlias] = inner.split('|', 2);
    const targetWithHeading = rawTarget.trim();
    const hashIdx = targetWithHeading.indexOf('#');
    const target = (hashIdx >= 0 ? targetWithHeading.slice(0, hashIdx) : targetWithHeading).trim();
    const heading = hashIdx >= 0 ? targetWithHeading.slice(hashIdx + 1).trim() : '';
    const label = rawAlias?.trim() || targetWithHeading;
    const resolved = resolveWikilink(target, notes);
    const cls = resolved ? 'wikilink' : 'wikilink wikilink-missing';
    const dataPath = resolved ? ` data-resolved="${escapeAttr(resolved)}"` : '';
    const dataHeading = heading ? ` data-heading="${escapeAttr(heading)}"` : '';
    return `<a href="#" class="${cls}" data-wikilink="${escapeAttr(target)}"${dataPath}${dataHeading}>${escapeHtml(label)}</a>`;
  });

  // Inline #tags (avoid headings and URLs)
  body = body.replace(
    /(^|[\s(])#([A-Za-z][A-Za-z0-9_/-]*)/gm,
    (_match, prefix: string, tag: string) =>
      `${prefix}<button type="button" class="inline-tag" data-tag="${escapeAttr(tag)}">#${escapeHtml(tag)}</button>`,
  );

  // Restore code blocks/spans before marked parses them
  body = body.replace(/%%RHYOLITE_CODE_(\d+)%%/g, (_match, idx: string) => {
    return codePlaceholders[Number(idx)] ?? '';
  });

  const parsed = marked.parse(body, {
    gfm: true,
    breaks: false,
    async: false,
  }) as string;

  // Post-process HTML using DOMParser for callouts and interactive task checkboxes
  const doc = new DOMParser().parseFromString(parsed, 'text/html');

  // Convert Obsidian callouts inside blockquotes
  const blockquotes = Array.from(doc.querySelectorAll('blockquote'));
  for (const bq of blockquotes) {
    const firstP = bq.querySelector('p');
    if (!firstP) continue;
    const text = firstP.innerHTML;
    const m = text.match(/^\[!([a-zA-Z]+)\](?:[+-])?(?:[ \t]+([^\n<]*))?(?:<br\s*\/?>|\n)?([\s\S]*)$/);
    if (!m) continue;

    const kind = m[1].toLowerCase();
    const customTitle = m[2]?.trim();
    const rest = m[3] ?? '';
    const title = customTitle || CALLOUT_LABELS[kind] || kind.charAt(0).toUpperCase() + kind.slice(1);

    const callout = doc.createElement('div');
    callout.className = `callout callout-${kind}`;

    const titleEl = doc.createElement('div');
    titleEl.className = 'callout-title';
    titleEl.textContent = title;
    callout.appendChild(titleEl);

    const bodyEl = doc.createElement('div');
    bodyEl.className = 'callout-body';
    if (rest.trim()) {
      const p = doc.createElement('p');
      p.innerHTML = rest.trim();
      bodyEl.appendChild(p);
    }
    for (const child of Array.from(bq.children)) {
      if (child !== firstP) {
        bodyEl.appendChild(child);
      }
    }
    callout.appendChild(bodyEl);
    bq.replaceWith(callout);
  }

  // Make task list checkboxes interactive and indexed
  const checkboxes = Array.from(doc.querySelectorAll('input[type="checkbox"]'));
  checkboxes.forEach((cb, index) => {
    cb.removeAttribute('disabled');
    cb.setAttribute('data-task-index', String(index));
  });

  // Wrap tables in a horizontally scrollable container and mark them for sorting
  Array.from(doc.querySelectorAll('table')).forEach((table, tableIndex) => {
    table.setAttribute('data-table-index', String(tableIndex));
    Array.from(table.querySelectorAll('thead th')).forEach((th, colIndex) => {
      th.setAttribute('data-col-index', String(colIndex));
      th.setAttribute('title', i18n.t('tableEditor.sortColumnTooltip'));
    });
    const parent = table.parentElement;
    if (parent && parent.classList.contains('table-wrap')) return;
    const wrap = doc.createElement('div');
    wrap.className = 'table-wrap';
    table.replaceWith(wrap);
    wrap.appendChild(table);
  });

  // Open external links in new tab
  for (const a of Array.from(doc.querySelectorAll('a'))) {
    const href = a.getAttribute('href') ?? '';
    if (href.startsWith('http://') || href.startsWith('https://')) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    }
  }

  return DOMPurify.sanitize(doc.body.innerHTML, {
    ADD_ATTR: [
      'target',
      'rel',
      'data-wikilink',
      'data-resolved',
      'data-heading',
      'data-tag',
      'data-task-index',
      'data-table-index',
      'data-col-index',
      'title',
      'checked',
    ],
    ADD_TAGS: ['button'],
  });
}

/**
 * Toggle the Nth markdown task checkbox in raw note content (skipping code blocks).
 */
export function toggleTaskCheckbox(content: string, targetIndex: number): string {
  let idx = 0;
  let inFence = false;
  let inFrontmatter = false;
  let frontmatterDone = false;
  const lines = content.split(/\r?\n/);

  const updated = lines.map((line, lineIdx) => {
    // YAML frontmatter at the very top never contains rendered tasks.
    if (lineIdx === 0 && line.trim() === '---') {
      inFrontmatter = true;
      return line;
    }
    if (inFrontmatter && !frontmatterDone) {
      if (line.trim() === '---' || line.trim() === '...') frontmatterDone = true;
      return line;
    }
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      return line;
    }
    if (inFence) return line;
    // Tasks may live in blockquotes/callouts: `> - [ ] ...`
    const m = line.match(/^(\s*(?:>\s*)?[-*+]\s+\[)([ xX])(\].*)$/);
    if (!m) return line;
    if (idx === targetIndex) {
      idx += 1;
      const nextMark = m[2] === ' ' ? 'x' : ' ';
      return `${m[1]}${nextMark}${m[3]}`;
    }
    idx += 1;
    return line;
  });

  return updated.join('\n');
}
