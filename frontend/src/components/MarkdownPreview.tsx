import { useEffect, useMemo, useRef } from 'react';
import type { NoteSummary } from '../types';
import { renderMarkdown } from '../utils/markdown';

interface MarkdownPreviewProps {
  content: string;
  frontmatter: Record<string, unknown>;
  notes: NoteSummary[];
  theme?: 'dark' | 'light';
  readOnly?: boolean;
  onOpenWikilink: (target: string, resolvedPath?: string) => void;
  onSelectTag: (tag: string) => void;
  onToggleTask: (taskIndex: number) => void;
}

function formatFrontmatterValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(String).join(', ');
  if (value && typeof value === 'object') return JSON.stringify(value);
  return String(value ?? '');
}

export function MarkdownPreview({
  content,
  frontmatter,
  notes,
  theme = 'dark',
  readOnly = false,
  onOpenWikilink,
  onSelectTag,
  onToggleTask,
}: MarkdownPreviewProps) {
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const html = useMemo(() => renderMarkdown(content, notes), [content, notes]);
  const fmEntries = Object.entries(frontmatter ?? {});

  // Lazy-load Mermaid and KaTeX only when the note contains diagrams or math
  useEffect(() => {
    const root = bodyRef.current;
    if (!root) return;
    let cancelled = false;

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
            try {
              const id = `rhyolite-mermaid-${Date.now()}-${i}`;
              const { svg } = await mermaid.render(id, source);
              if (cancelled) return;
              const wrapper = document.createElement('div');
              wrapper.className = 'my-4 flex justify-center overflow-x-auto rounded-lg border p-3';
              wrapper.style.borderColor = 'var(--border)';
              wrapper.style.background = 'var(--bg-elevated)';
              wrapper.innerHTML = svg;
              pre.replaceWith(wrapper);
            } catch {
              // Keep raw code block visible if mermaid syntax is invalid
            }
          }
        })
        .catch(() => {
          // Ignore lazy-load failure
        });
    }

    const rawText = root.textContent ?? '';
    if (rawText.includes('$')) {
      Promise.all([
        import('katex'),
        import('katex/dist/katex.min.css'),
      ])
        .then(([{ default: katex }]) => {
          if (cancelled) return;
          // Walk text nodes outside code/pre/script/style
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
    if (link?.dataset.wikilink) {
      e.preventDefault();
      onOpenWikilink(link.dataset.wikilink, link.dataset.resolved || undefined);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="markdown-preview" onClick={handleClick}>
        {fmEntries.length > 0 && (
          <div
            className="mb-6 flex flex-wrap gap-2 rounded-lg border px-3.5 py-2.5 text-xs"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
            }}
          >
            {fmEntries.map(([key, value]) => (
              <span
                key={key}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5"
                style={{ background: 'var(--bg-base)' }}
              >
                <span style={{ color: 'var(--text-muted)' }}>{key}:</span>
                <span style={{ color: 'var(--text-primary)' }}>
                  {formatFrontmatterValue(value)}
                </span>
              </span>
            ))}
          </div>
        )}
        {/* eslint-disable-next-line react/no-danger */}
        <div ref={bodyRef} dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  );
}
