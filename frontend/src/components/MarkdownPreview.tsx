import { useDeferredValue, useEffect, useMemo, useRef } from 'react';
import i18n from '../i18n';
import DOMPurify from 'dompurify';
import type { NoteSummary } from '../types';
import { parseFrontmatter } from '../utils/frontmatter';
import { renderMarkdown } from '../utils/markdown';
import type { DiagramLightboxData } from './DiagramLightbox';
import { PropertiesEditor } from './PropertiesEditor';

const MERMAID_TITLES: Array<[RegExp, string]> = [
  [/^\s*(flowchart|graph)\b/i, 'Flowchart'],
  [/^\s*sequenceDiagram\b/i, 'Sequence diagram'],
  [/^\s*classDiagram\b/i, 'Class diagram'],
  [/^\s*stateDiagram(-v2)?\b/i, 'State diagram'],
  [/^\s*erDiagram\b/i, 'ER diagram'],
  [/^\s*gantt\b/i, 'Gantt chart'],
  [/^\s*pie\b/i, 'Pie chart'],
  [/^\s*mindmap\b/i, 'Mindmap'],
  [/^\s*gitGraph\b/i, 'Git graph'],
  [/^\s*journey\b/i, 'User journey'],
  [/^\s*timeline\b/i, 'Timeline'],
  [/^\s*xychart(-beta)?\b/i, 'XY chart'],
];

function inferDiagramTitle(source: string): string {
  const firstLine = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('%%'));
  if (!firstLine) return 'Mermaid diagram';
  for (const [pattern, label] of MERMAID_TITLES) {
    if (pattern.test(firstLine)) return label;
  }
  return 'Mermaid diagram';
}

interface MarkdownPreviewProps {
  content: string;
  frontmatter: Record<string, unknown>;
  notes: NoteSummary[];
  notePath?: string;
  theme?: 'dark' | 'light';
  readOnly?: boolean;
  onOpenWikilink: (target: string, resolvedPath?: string, heading?: string) => void;
  onSelectTag: (tag: string) => void;
  onToggleTask: (taskIndex: number) => void;
  onOpenImage?: (src: string, alt: string) => void;
  onOpenDiagram?: (diagram: DiagramLightboxData) => void;
  onSortTable?: (tableIndex: number, colIndex: number) => void;
  onSetProperty?: (key: string, value: unknown) => void;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onScrollRatio?: (ratio: number) => void;
}

const MAX_MERMAID_CACHE = 64;
const mermaidSvgCache = new Map<string, string>();

function getCachedMermaidSvg(key: string): string | undefined {
  const hit = mermaidSvgCache.get(key);
  if (hit !== undefined) {
    mermaidSvgCache.delete(key);
    mermaidSvgCache.set(key, hit);
  }
  return hit;
}

function setCachedMermaidSvg(key: string, svg: string): void {
  if (mermaidSvgCache.has(key)) mermaidSvgCache.delete(key);
  mermaidSvgCache.set(key, svg);
  if (mermaidSvgCache.size > MAX_MERMAID_CACHE) {
    const oldest = mermaidSvgCache.keys().next().value;
    if (oldest !== undefined) mermaidSvgCache.delete(oldest);
  }
}

export function MarkdownPreview({
  content,
  frontmatter,
  notes,
  notePath,
  theme = 'dark',
  readOnly = false,
  onOpenWikilink,
  onSelectTag,
  onToggleTask,
  onOpenImage,
  onOpenDiagram,
  onSortTable,
  onSetProperty,
  scrollContainerRef,
  onScrollRatio,
}: MarkdownPreviewProps) {
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const diagramMapRef = useRef<Map<string, DiagramLightboxData>>(new Map());
  const deferredContent = useDeferredValue(content);
  const parsedFm = useMemo(() => parseFrontmatter(content).data, [content]);
  const activeFrontmatter = Object.keys(parsedFm).length > 0 ? parsedFm : (frontmatter ?? {});
  const fmEntries = Object.entries(activeFrontmatter);
  const noteFolder = notePath?.includes('/')
    ? notePath.slice(0, notePath.lastIndexOf('/'))
    : '';
  const html = useMemo(() => {
    try {
      return renderMarkdown(deferredContent, notes, noteFolder);
    } catch {
      const escaped = deferredContent
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      return `<pre>${escaped}</pre>`;
    }
  }, [deferredContent, notes, noteFolder]);

  // Make headings collapsible in Preview mode (toggle following siblings until next same/higher heading)
  useEffect(() => {
    const root = bodyRef.current;
    if (!root) return;
    const headings = Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6')) as HTMLElement[];
    const cleanups: Array<() => void> = [];

    for (const heading of headings) {
      const level = Number(heading.tagName.slice(1));
      heading.classList.add('preview-fold-heading');

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preview-fold-btn';
      btn.textContent = '⌄';
      btn.setAttribute('aria-expanded', 'true');
      btn.setAttribute('aria-label', i18n.t('livePreview.foldSection'));

      const onClick = (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const nextCollapsed = btn.getAttribute('aria-expanded') === 'true';
        btn.setAttribute('aria-expanded', String(!nextCollapsed));
        btn.textContent = nextCollapsed ? '›' : '⌄';
        btn.classList.toggle('is-collapsed', nextCollapsed);
        btn.setAttribute(
          'aria-label',
          nextCollapsed ? i18n.t('livePreview.unfoldSection') : i18n.t('livePreview.foldSection'),
        );

        let el = heading.nextElementSibling as HTMLElement | null;
        while (el) {
          if (/^H[1-6]$/.test(el.tagName) && Number(el.tagName.slice(1)) <= level) break;
          el.classList.toggle('preview-fold-hidden', nextCollapsed);
          el = el.nextElementSibling as HTMLElement | null;
        }
      };

      btn.addEventListener('click', onClick);
      heading.appendChild(btn);
      cleanups.push(() => {
        btn.removeEventListener('click', onClick);
        btn.remove();
        heading.classList.remove('preview-fold-heading');
      });
    }

    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, [html]);

  // Lazy-load Mermaid and KaTeX only when the note contains diagrams or math
  useEffect(() => {
    const root = bodyRef.current;
    if (!root) return;
    let cancelled = false;
    diagramMapRef.current.clear();

    const mermaidBlocks = Array.from(
      root.querySelectorAll('pre > code.language-mermaid'),
    ) as HTMLElement[];

    if (mermaidBlocks.length > 0) {
      import('mermaid')
        .then(async ({ default: mermaid }) => {
          if (cancelled) return;
          mermaid.initialize({
            startOnLoad: false,
            theme: theme === 'dark' ? 'dark' : 'default',
            securityLevel: 'strict',
          });
          for (let i = 0; i < mermaidBlocks.length; i += 1) {
            if (cancelled) return;
            const codeEl = mermaidBlocks[i];
            const pre = codeEl.parentElement;
            if (!pre) continue;
            const source = codeEl.textContent ?? '';
            const cacheKey = `${theme}::${source}`;
            try {
              const id = `rhyolite-mermaid-${Date.now()}-${i}`;
              let sanitizedSvg = getCachedMermaidSvg(cacheKey);
              if (!sanitizedSvg) {
                const { svg } = await mermaid.render(id, source);
                if (cancelled) return;
                sanitizedSvg = DOMPurify.sanitize(svg, {
                  USE_PROFILES: { svg: true, svgFilters: true },
                });
                setCachedMermaidSvg(cacheKey, sanitizedSvg);
              }
              const title = inferDiagramTitle(source);
              diagramMapRef.current.set(id, { svg: sanitizedSvg, title, source });

              const wrapper = document.createElement('div');
              wrapper.className = 'mermaid-diagram my-4 flex justify-center overflow-x-auto rounded-lg border p-3';
              wrapper.style.borderColor = 'var(--border)';
              wrapper.style.background = 'var(--bg-elevated)';
              wrapper.dataset.mermaidId = id;
              wrapper.setAttribute('role', 'button');
              wrapper.setAttribute('tabindex', '0');
              wrapper.setAttribute('aria-label', `Expand ${title}`);
              wrapper.setAttribute('title', 'Click to expand and browse diagram');
              wrapper.innerHTML = sanitizedSvg;

              const expandBtn = document.createElement('button');
              expandBtn.type = 'button';
              expandBtn.className = 'mermaid-expand-btn';
              expandBtn.setAttribute('aria-label', `Expand ${title}`);
              expandBtn.setAttribute('title', 'Expand diagram');
              expandBtn.innerHTML =
                '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg><span>Expand</span>';
              wrapper.appendChild(expandBtn);

              pre.replaceWith(wrapper);
            } catch (err) {
              console.warn('Mermaid render failed:', err);
              if (!pre.dataset.mermaidError) {
                pre.dataset.mermaidError = '1';
                const errNote = document.createElement('div');
                errNote.className = 'mt-1 text-[11px]';
                errNote.style.color = 'var(--danger)';
                errNote.textContent = 'Mermaid diagram could not be rendered.';
                pre.after(errNote);
              }
            }
          }
        })
        .catch(() => {
          // Ignore lazy-load failure
        });
    }

    const rawText = root.textContent ?? '';
    if (rawText.includes('$')) {
      Promise.all([import('katex'), import('katex/dist/katex.min.css')])
        .then(([{ default: katex }]) => {
          if (cancelled) return;
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          const targets: Text[] = [];
          let current = walker.nextNode();
          while (current) {
            const parent = current.parentElement;
            if (
              parent &&
              !parent.closest('code, pre, script, style, .katex') &&
              current.nodeValue &&
              current.nodeValue.includes('$')
            ) {
              targets.push(current as Text);
            }
            current = walker.nextNode();
          }

          const mathRe = /(\$\$[\s\S]+?\$\$|\$(?!\s)([^$\n]+?)(?<!\s)\$)/g;
          for (const node of targets) {
            const text = node.nodeValue ?? '';
            if (!mathRe.test(text)) continue;
            mathRe.lastIndex = 0;
            const frag = document.createDocumentFragment();
            let lastIdx = 0;
            let match: RegExpExecArray | null;
            while ((match = mathRe.exec(text)) !== null) {
              if (match.index > lastIdx) {
                frag.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
              }
              const token = match[0];
              const isDisplay = token.startsWith('$$');
              const expr = isDisplay ? token.slice(2, -2).trim() : token.slice(1, -1).trim();
              const span = document.createElement(isDisplay ? 'div' : 'span');
              if (isDisplay) span.className = 'my-3 overflow-x-auto text-center';
              try {
                katex.render(expr, span, {
                  displayMode: isDisplay,
                  throwOnError: false,
                });
              } catch {
                span.textContent = token;
              }
              frag.appendChild(span);
              lastIdx = match.index + token.length;
            }
            if (lastIdx < text.length) {
              frag.appendChild(document.createTextNode(text.slice(lastIdx)));
            }
            node.replaceWith(frag);
          }
        })
        .catch(() => {
          // Ignore lazy-load failure
        });
    }

    return () => {
      cancelled = true;
    };
  }, [html, theme]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;

    const pdfToggle = target.closest('[data-pdf-toggle="height"]') as HTMLButtonElement | null;
    if (pdfToggle) {
      const card = pdfToggle.closest('.pdf-embed-card');
      if (card) {
        const nextExpanded = card.getAttribute('data-expanded') !== 'true';
        card.setAttribute('data-expanded', nextExpanded ? 'true' : 'false');
        pdfToggle.textContent = nextExpanded ? 'Compact' : 'Expand';
      }
      return;
    }

    const pdfFullscreen = target.closest('[data-pdf-toggle="fullscreen"]') as HTMLButtonElement | null;
    if (pdfFullscreen) {
      const card = pdfFullscreen.closest('.pdf-embed-card');
      if (card) {
        const nextFs = card.getAttribute('data-fullscreen') !== 'true';
        card.setAttribute('data-fullscreen', nextFs ? 'true' : 'false');
        pdfFullscreen.textContent = nextFs ? 'Exit fullscreen' : 'Fullscreen';
        if (nextFs) {
          const onEsc = (ev: KeyboardEvent) => {
            if (ev.key === 'Escape') {
              card.setAttribute('data-fullscreen', 'false');
              pdfFullscreen.textContent = 'Fullscreen';
              window.removeEventListener('keydown', onEsc);
            }
          };
          window.addEventListener('keydown', onEsc);
        }
      }
      return;
    }

    const calloutToggle = target.closest('.callout-toggle') as HTMLButtonElement | null;
    if (calloutToggle) {
      e.preventDefault();
      const callout = calloutToggle.closest('.callout-collapsible') as HTMLElement | null;
      if (callout) {
        const nextCollapsed = callout.getAttribute('data-callout-collapsed') !== 'true';
        callout.setAttribute('data-callout-collapsed', nextCollapsed ? 'true' : 'false');
        calloutToggle.setAttribute('aria-expanded', nextCollapsed ? 'false' : 'true');
      }
      return;
    }

    const footnoteLink = target.closest(
      'a[data-footnote-ref], a[data-footnote-backref]',
    ) as HTMLAnchorElement | null;
    if (footnoteLink) {
      const targetId = footnoteLink.dataset.footnoteRef || footnoteLink.dataset.footnoteBackref;
      if (targetId && bodyRef.current) {
        e.preventDefault();
        const escaped =
          typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
            ? CSS.escape(targetId)
            : targetId.replace(/["\\]/g, '\\$&');
        const dest = bodyRef.current.querySelector(`#${escaped}`) as HTMLElement | null;
        dest?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
    }

    const th = target.closest('th[data-col-index]') as HTMLElement | null;
    const tableEl = th?.closest('table[data-table-index]') as HTMLElement | null;
    if (th && tableEl && onSortTable && !readOnly) {
      const tableIndex = Number(tableEl.dataset.tableIndex);
      const colIndex = Number(th.dataset.colIndex);
      if (!Number.isNaN(tableIndex) && !Number.isNaN(colIndex)) {
        e.preventDefault();
        onSortTable(tableIndex, colIndex);
        return;
      }
    }

    const checkbox = target.closest(
      'input[type="checkbox"][data-task-index]',
    ) as HTMLInputElement | null;
    if (checkbox) {
      if (readOnly) {
        e.preventDefault();
        return;
      }
      const idx = Number(checkbox.dataset.taskIndex);
      if (!Number.isNaN(idx)) {
        onToggleTask(idx);
      }
      return;
    }

    const tagBtn = target.closest('[data-tag]') as HTMLElement | null;
    if (tagBtn?.dataset.tag) {
      e.preventDefault();
      onSelectTag(tagBtn.dataset.tag);
      return;
    }

    const link = target.closest('a[data-wikilink]') as HTMLAnchorElement | null;
    if (link?.dataset.wikilink !== undefined) {
      e.preventDefault();
      onOpenWikilink(
        link.dataset.wikilink,
        link.dataset.resolved || undefined,
        link.dataset.heading || undefined,
      );
      return;
    }

    const anchorLink = target.closest('a[href^="#"]') as HTMLAnchorElement | null;
    if (anchorLink && bodyRef.current) {
      const rawHash = anchorLink.getAttribute('href')?.slice(1) ?? '';
      if (rawHash) {
        e.preventDefault();
        const decoded = decodeURIComponent(rawHash).trim().toLowerCase();
        const slug = (s: string) =>
          s
            .trim()
            .toLowerCase()
            .replace(/[^\p{L}\p{N}\s-]/gu, '')
            .replace(/\s+/g, '-');
        const headings = Array.from(bodyRef.current.querySelectorAll('h1, h2, h3, h4, h5, h6'));
        const match = headings.find((h) => {
          const text = (h.textContent ?? '').trim().toLowerCase();
          return h.id.toLowerCase() === decoded || text === decoded || slug(text) === decoded;
        });
        match?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }

    const diagramEl = target.closest('[data-mermaid-id]') as HTMLElement | null;
    if (diagramEl?.dataset.mermaidId && onOpenDiagram) {
      const data = diagramMapRef.current.get(diagramEl.dataset.mermaidId);
      if (data) {
        e.preventDefault();
        onOpenDiagram(data);
        return;
      }
    }

    const img = target.closest('img') as HTMLImageElement | null;
    if (img && img.src && onOpenImage) {
      e.preventDefault();
      onOpenImage(img.currentSrc || img.src, img.alt || img.dataset.attachment || 'Image');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target as HTMLElement;
    const diagramEl = target.closest('[data-mermaid-id]') as HTMLElement | null;
    if (!diagramEl?.dataset.mermaidId || !onOpenDiagram) return;
    const data = diagramMapRef.current.get(diagramEl.dataset.mermaidId);
    if (data) {
      e.preventDefault();
      onOpenDiagram(data);
    }
  };

  return (
    <div
      ref={scrollContainerRef}
      className="h-full overflow-y-auto"
      onScroll={(e) => {
        if (!onScrollRatio) return;
        const el = e.currentTarget;
        const max = el.scrollHeight - el.clientHeight;
        if (max <= 0) return;
        onScrollRatio(el.scrollTop / max);
      }}
    >
      <div className="markdown-preview" onClick={handleClick} onKeyDown={handleKeyDown}>
        {fmEntries.length > 0 && (
          <PropertiesEditor
            key={notePath ?? 'preview'}
            variant="inline"
            frontmatter={activeFrontmatter}
            readOnly={readOnly || !onSetProperty}
            onSetProperty={onSetProperty ?? (() => undefined)}
          />
        )}
        {/* eslint-disable-next-line react/no-danger */}
        <div ref={bodyRef} dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  );
}
