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

  // Extract Markdown footnote definitions: [^id]: text (plus optional indented continuations)
  const footnoteDefs = new Map<string, string>();
  const footnoteLines = body.split(/\r?\n/);
  const bodyWithoutFootnotes: string[] = [];
  for (let i = 0; i < footnoteLines.length; i += 1) {
    const m = footnoteLines[i].match(/^\[\^([^\]\s]+)\]:[ \t]*(.*)$/);
    if (!m) {
      bodyWithoutFootnotes.push(footnoteLines[i]);
      continue;
    }
    const id = m[1];
    const parts = [m[2]];
    while (i + 1 < footnoteLines.length) {
      const next = footnoteLines[i + 1];
      if (/^(?:[ \t]{2,}|\t)/.test(next)) {
        parts.push(next.replace(/^(?:[ \t]{2,4}|\t)/, ''));
        i += 1;
      } else {
        break;
      }
    }
    footnoteDefs.set(id, parts.join('\n').trim());
  }
  body = bodyWithoutFootnotes.join('\n');

  // Replace inline footnote references [^id] when defined
  const footnoteOrder: string[] = [];
  const footnoteNum = new Map<string, number>();
  const footnoteRefCounts = new Map<string, number>();
  const footnoteBackrefs = new Map<string, string[]>();
  if (footnoteDefs.size > 0) {
    body = body.replace(/\[\^([^\]\s]+)\]/g, (match, id: string) => {
      if (!footnoteDefs.has(id)) return match;
      let num = footnoteNum.get(id);
      if (num === undefined) {
        footnoteOrder.push(id);
        num = footnoteOrder.length;
        footnoteNum.set(id, num);
      }
      const refIdx = (footnoteRefCounts.get(id) ?? 0) + 1;
      footnoteRefCounts.set(id, refIdx);
      const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
      const refDomId = refIdx === 1 ? `fnref-${safeId}` : `fnref-${safeId}-${refIdx}`;
      const list = footnoteBackrefs.get(id) ?? [];
      list.push(refDomId);
      footnoteBackrefs.set(id, list);
      return `<sup class="footnote-ref"><a href="#fn-${escapeAttr(safeId)}" id="${escapeAttr(refDomId)}" data-footnote-ref="${escapeAttr(`fn-${safeId}`)}">${num}</a></sup>`;
    });
  }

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
      const inlineSrc = `${src}&inline=1`;
      const baseName = filePath.split('/').pop() ?? filePath;
      return `<div class="pdf-embed-card" data-attachment="${escapeAttr(resolvedPath)}"><div class="pdf-embed-header"><span class="pdf-embed-name" title="${escapeAttr(filePath)}">${escapeHtml(baseName)}</span><div class="pdf-embed-actions"><button type="button" class="pdf-embed-btn" data-pdf-toggle="height" title="Toggle viewer height">Expand</button><button type="button" class="pdf-embed-btn" data-pdf-toggle="fullscreen" title="Toggle fullscreen">Fullscreen</button><a class="pdf-embed-btn" href="${inlineSrc}" target="_blank" rel="noopener noreferrer">Open</a><a class="pdf-embed-btn" href="${src}" download="${escapeAttr(baseName)}">Download</a></div></div><iframe class="pdf-embed-frame" src="${inlineSrc}" title="${escapeAttr(baseName)}" loading="lazy"></iframe></div>\n\n`;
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
    const m = text.match(/^\[!([a-zA-Z]+)\]([+-])?(?:[ \t]+([^\n<]*))?(?:<br\s*\/?>|\n)?([\s\S]*)$/);
    if (!m) continue;

    const kind = m[1].toLowerCase();
    const fold = m[2] ?? '';
    const customTitle = m[3]?.trim();
    const rest = m[4] ?? '';
    const title = customTitle || CALLOUT_LABELS[kind] || kind.charAt(0).toUpperCase() + kind.slice(1);
    const isCollapsible = fold === '+' || fold === '-';
    const isCollapsed = fold === '-';

    const callout = doc.createElement('div');
    callout.className = `callout callout-${kind}${isCollapsible ? ' callout-collapsible' : ''}`;
    if (isCollapsible) {
      callout.setAttribute('data-callout-collapsed', isCollapsed ? 'true' : 'false');
    }

    if (isCollapsible) {
      const titleBtn = doc.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'callout-title callout-toggle';
      titleBtn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
      titleBtn.textContent = title;
      callout.appendChild(titleBtn);
    } else {
      const titleEl = doc.createElement('div');
      titleEl.className = 'callout-title';
      titleEl.textContent = title;
      callout.appendChild(titleEl);
    }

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

  // Append rendered footnotes section with back-link jumps
  if (footnoteOrder.length > 0) {
    const section = doc.createElement('section');
    section.className = 'footnotes';
    section.setAttribute('role', 'doc-endnotes');
    const hr = doc.createElement('hr');
    section.appendChild(hr);
    const ol = doc.createElement('ol');
    for (const id of footnoteOrder) {
      const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
      const rawDef = footnoteDefs.get(id) ?? '';
      const defHtml = marked.parseInline(rawDef, { gfm: true, async: false }) as string;
      const li = doc.createElement('li');
      li.id = `fn-${safeId}`;
      const contentSpan = doc.createElement('span');
      contentSpan.innerHTML = defHtml;
      li.appendChild(contentSpan);
      const refs = footnoteBackrefs.get(id) ?? [`fnref-${safeId}`];
      for (const refDomId of refs) {
        const back = doc.createElement('a');
        back.href = `#${refDomId}`;
        back.className = 'footnote-backref';
        back.setAttribute('data-footnote-backref', refDomId);
        back.setAttribute('aria-label', i18n.t('preview.backToReference'));
        back.textContent = '↩';
        li.appendChild(doc.createTextNode(' '));
        li.appendChild(back);
      }
      ol.appendChild(li);
    }
    section.appendChild(ol);
    doc.body.appendChild(section);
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

  const sanitized = DOMPurify.sanitize(doc.body.innerHTML, {
    ADD_ATTR: [
      'id',
      'role',
      'aria-label',
      'aria-expanded',
      'target',
      'rel',
      'data-wikilink',
      'data-resolved',
      'data-heading',
      'data-tag',
      'data-task-index',
      'data-table-index',
      'data-col-index',
      'data-callout-collapsed',
      'data-footnote-ref',
      'data-footnote-backref',
      'data-pdf-toggle',
      'data-attachment',
      'data-expanded',
      'download',
      'loading',
      'title',
      'checked',
    ],
    ADD_TAGS: ['button', 'section', 'sup', 'iframe'],
  });
  // Only allow same-origin attachment PDF iframes.
  const verifyDoc = new DOMParser().parseFromString(sanitized, 'text/html');
  let removedUnsafeIframe = false;
  for (const frame of Array.from(verifyDoc.querySelectorAll('iframe'))) {
    const src = frame.getAttribute('src') ?? '';
    if (!src.startsWith('/api/attachment?')) {
      frame.remove();
      removedUnsafeIframe = true;
    }
  }
  return removedUnsafeIframe ? verifyDoc.body.innerHTML : sanitized;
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
