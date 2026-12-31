import { useEffect, useRef } from 'react';
import {
  autocompletion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { searchKeymap } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { EditorView, drawSelection, keymap, lineNumbers as cmLineNumbers } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import {
  Bold,
  CheckSquare,
  Code,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  Minus,
  Quote,
  Sparkles,
  Strikethrough,
} from 'lucide-react';
import type { NoteSummary } from '../types';
import { livePreviewPlugin } from './livePreview';


const rhyoliteHighlight = HighlightStyle.define([
  { tag: t.heading1, fontWeight: '700', fontSize: '1.35em', color: 'var(--text-primary)' },
  { tag: t.heading2, fontWeight: '700', fontSize: '1.18em', color: 'var(--text-primary)' },
  { tag: t.heading3, fontWeight: '650', fontSize: '1.08em', color: 'var(--text-primary)' },
  { tag: [t.heading4, t.heading5, t.heading6], fontWeight: '600', color: 'var(--text-primary)' },
  { tag: t.strong, fontWeight: '700', color: 'var(--text-primary)' },
  { tag: t.emphasis, fontStyle: 'italic', color: 'var(--text-primary)' },
  { tag: t.strikethrough, textDecoration: 'line-through', color: 'var(--text-muted)' },
  { tag: [t.link, t.url], color: 'var(--accent)' },
  { tag: t.quote, color: 'var(--text-secondary)', fontStyle: 'italic' },
  { tag: [t.monospace, t.processingInstruction], color: 'var(--accent)' },
  { tag: t.meta, color: 'var(--text-muted)' },
  { tag: t.keyword, color: '#c084fc' },
  { tag: t.string, color: '#42be84' },
  { tag: t.comment, color: 'var(--text-muted)', fontStyle: 'italic' },
]);

interface MarkdownEditorProps {
  notePath: string;
  value: string;
  notes: NoteSummary[];
  readOnly?: boolean;
  livePreview: boolean;
  spellcheck?: boolean;
  lineNumbers?: boolean;
  tabSize?: 2 | 4;
  onToggleLivePreview: () => void;
  onChange: (value: string) => void;
  onSave: () => void;
  onUploadFile?: (file: File) => Promise<string | null>;
  onOpenWikilink?: (target: string) => void;
  onScrollRatio?: (ratio: number) => void;
  scrollContainerRef?: React.MutableRefObject<HTMLElement | null>;
  onCursorChange?: (line: number, col: number) => void;
}

export function MarkdownEditor({
  notePath,
  value,
  notes,
  readOnly = false,
  livePreview,
  spellcheck = false,
  lineNumbers = false,
  tabSize = 2,
  onToggleLivePreview,
  onChange,
  onSave,
  onUploadFile,
  onOpenWikilink,
  onScrollRatio,
  scrollContainerRef,
  onCursorChange,
}: MarkdownEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const notesRef = useRef<NoteSummary[]>(notes);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onUploadRef = useRef(onUploadFile);
  const onOpenLinkRef = useRef(onOpenWikilink);
  const onScrollRef = useRef(onScrollRatio);
  const onCursorRef = useRef(onCursorChange);
  const ignoreNextUpdateRef = useRef(false);

  notesRef.current = notes;
  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onUploadRef.current = onUploadFile;
  onOpenLinkRef.current = onOpenWikilink;
  onScrollRef.current = onScrollRatio;
  onCursorRef.current = onCursorChange;

  const wrapSelection = (before: string, after = before, placeholder = 'text') => {
    const view = viewRef.current;
    if (!view || readOnly) return;
    const { from, to } = view.state.selection.main;
    const selected = view.state.doc.sliceString(from, to) || placeholder;
    view.dispatch({
      changes: { from, to, insert: `${before}${selected}${after}` },
      selection: {
        anchor: from + before.length,
        head: from + before.length + selected.length,
      },
    });
    view.focus();
  };

  const prefixLine = (prefix: string) => {
    const view = viewRef.current;
    if (!view || readOnly) return;
    const { from } = view.state.selection.main;
    const line = view.state.doc.lineAt(from);
    if (line.text.startsWith(prefix)) {
      view.dispatch({
        changes: { from: line.from, to: line.from + prefix.length, insert: '' },
      });
    } else {
      view.dispatch({
        changes: { from: line.from, to: line.from, insert: prefix },
      });
    }
    view.focus();
  };

  const insertBlock = (snippet: string) => {
    const view = viewRef.current;
    if (!view || readOnly) return;
    const { from, to } = view.state.selection.main;
    view.dispatch({
      changes: { from, to, insert: snippet },
      selection: { anchor: from + snippet.length },
    });
    view.focus();
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const insertUploadedFiles = async (view: EditorView, files: File[]) => {
      if (!onUploadRef.current || readOnly) return;
      for (const file of files) {
        const uploadedPath = await onUploadRef.current(file);
        if (!uploadedPath) continue;
        const embed = file.type.startsWith('image/')
          ? `![[${uploadedPath}]]\n`
          : `[[${uploadedPath}]]\n`;
        const { from, to } = view.state.selection.main;
        view.dispatch({
          changes: { from, to, insert: embed },
          selection: { anchor: from + embed.length },
        });
      }
    };

    const wikilinkSource = (context: CompletionContext): CompletionResult | null => {
      const before = context.matchBefore(/\[\[[^\]\n]*/);
      if (!before) return null;
      const query = before.text.slice(2).toLowerCase();
      const from = before.from + 2;

      const options = notesRef.current
        .filter(
          (n) =>
            n.title.toLowerCase().includes(query) ||
            n.path.toLowerCase().includes(query),
        )
        .slice(0, 25)
        .map((n) => ({
          label: n.title,
          detail: n.folder || 'root',
          apply: `${n.title}]]`,
        }));

      return {
        from,
        options,
        filter: false,
      };
    };

    const slashSource = (context: CompletionContext): CompletionResult | null => {
      if (readOnly) return null;
      const before = context.matchBefore(/(?:^|\s)\/[A-Za-z0-9_-]*/);
      if (!before) return null;
      const slashIdx = before.text.indexOf('/');
      const from = before.from + slashIdx;
      const query = before.text.slice(slashIdx + 1).toLowerCase();
      const today = new Date().toISOString().slice(0, 10);

      const commands = [
        { label: '/note', detail: 'Note callout', apply: '> [!note] Note\n> ' },
        { label: '/tip', detail: 'Tip callout', apply: '> [!tip] Tip\n> ' },
        { label: '/warning', detail: 'Warning callout', apply: '> [!warning] Warning\n> ' },
        { label: '/task', detail: 'Task checkbox', apply: '- [ ] ' },
        { label: '/table', detail: 'Markdown table', apply: '| Column 1 | Column 2 |\n| :--- | :--- |\n| Cell 1 | Cell 2 |\n' },
        { label: '/mermaid', detail: 'Mermaid diagram', apply: '```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n' },
        { label: '/code', detail: 'Code block', apply: '```\n\n```\n' },
        { label: '/date', detail: today, apply: today },
        { label: '/h1', detail: 'Heading 1', apply: '# ' },
        { label: '/h2', detail: 'Heading 2', apply: '## ' },
        { label: '/h3', detail: 'Heading 3', apply: '### ' },
        { label: '/hr', detail: 'Horizontal rule', apply: '\n---\n' },
        { label: '/link', detail: 'Wikilink', apply: '[[' },
      ];

      const options = commands.filter(
        (c) =>
          !query ||
          c.label.toLowerCase().includes(query) ||
          c.detail.toLowerCase().includes(query),
      );
      if (options.length === 0) return null;

      return { from, options, filter: false };
    };

    const extensions = [
      EditorState.readOnly.of(readOnly),
      EditorView.editable.of(!readOnly),
      EditorView.contentAttributes.of({ spellcheck: spellcheck ? 'true' : 'false' }),
      history(),
      drawSelection(),
      EditorView.lineWrapping,
      EditorState.tabSize.of(tabSize),
      indentUnit.of(' '.repeat(tabSize)),
      EditorView.theme({
        '&': {
          fontFamily: 'var(--editor-font-family)',
          lineHeight: 'var(--editor-line-height, 1.65)',
        },
        '.cm-scroller': {
          fontFamily: 'var(--editor-font-family)',
          lineHeight: 'var(--editor-line-height, 1.65)',
        },
        '.cm-content': {
          fontFamily: 'var(--editor-font-family)',
          lineHeight: 'var(--editor-line-height, 1.65)',
        },
      }),
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      syntaxHighlighting(rhyoliteHighlight),
      autocompletion({ override: [wikilinkSource, slashSource], activateOnTyping: true }),
      keymap.of([
        {
          key: 'Mod-s',
          run: () => {
            if (!readOnly) onSaveRef.current();
            return true;
          },
        },
        {
          key: 'Mod-b',
          run: () => {
            if (!readOnly) wrapSelection('**', '**', 'bold');
            return true;
          },
        },
        {
          key: 'Mod-i',
          run: () => {
            if (!readOnly) wrapSelection('*', '*', 'italic');
            return true;
          },
        },
        indentWithTab,
        ...defaultKeymap,
        ...historyKeymap,
        ...searchKeymap,
      ]),
      EditorView.domEventHandlers({
        click(event) {
          const target = event.target as HTMLElement | null;
          const linkEl = target?.closest('.cm-lp-wikilink') as HTMLElement | null;
          const wikiTarget = linkEl?.dataset.wikilink;
          if (wikiTarget && onOpenLinkRef.current && (event.metaKey || event.ctrlKey || readOnly || !event.shiftKey)) {
            onOpenLinkRef.current(wikiTarget);
            return true;
          }
          return false;
        },
        paste(event, view) {
          if (readOnly || !onUploadRef.current) return false;
          const items = Array.from(event.clipboardData?.items ?? []);
          const files = items
            .filter((item) => item.kind === 'file')
            .map((item) => item.getAsFile())
            .filter((f): f is File => f !== null);
          if (files.length === 0) return false;
          event.preventDefault();
          void insertUploadedFiles(view, files);
          return true;
        },
        drop(event, view) {
          if (readOnly || !onUploadRef.current) return false;
          const files = Array.from(event.dataTransfer?.files ?? []);
          if (files.length === 0) return false;
          event.preventDefault();
          void insertUploadedFiles(view, files);
          return true;
        },
      }),
      EditorView.updateListener.of((update) => {
        if (update.selectionSet && onCursorRef.current) {
          const head = update.state.selection.main.head;
          const line = update.state.doc.lineAt(head);
          onCursorRef.current(line.number, head - line.from + 1);
        }
        if (update.docChanged) {
          if (ignoreNextUpdateRef.current) {
            ignoreNextUpdateRef.current = false;
            return;
          }
          onChangeRef.current(update.state.doc.toString());
        }
      }),
    ];

    if (lineNumbers) {
      extensions.push(cmLineNumbers());
    }
    if (livePreview) {
      extensions.push(livePreviewPlugin);
    }

    const state = EditorState.create({
      doc: value,
      extensions,
    });

    const view = new EditorView({
      state,
      parent: container,
    });
    viewRef.current = view;

    const scroller = view.scrollDOM;
    if (scrollContainerRef) {
      scrollContainerRef.current = scroller;
    }
    const handleScroll = () => {
      if (!onScrollRef.current) return;
      const max = scroller.scrollHeight - scroller.clientHeight;
      if (max <= 0) return;
      onScrollRef.current(scroller.scrollTop / max);
    };
    scroller.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      scroller.removeEventListener('scroll', handleScroll);
      if (scrollContainerRef && scrollContainerRef.current === scroller) {
        scrollContainerRef.current = null;
      }
      view.destroy();
      viewRef.current = null;
    };
    // Recreate editor cleanly when switching notes or core editor options
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notePath, readOnly, livePreview, spellcheck, lineNumbers, tabSize]);

  // Keep external updates (like checkbox toggling in preview) synced into the editor
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      ignoreNextUpdateRef.current = true;
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  const btnClass =
    'rounded p-1.5 transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]';

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      {!readOnly && (
        <div
          className="flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b px-3 py-1.5"
          style={{
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <div className="flex items-center gap-0.5">
            <button type="button" title="Heading 1" className={btnClass} onClick={() => prefixLine('# ')}>
              <Heading1 size={14} />
            </button>
            <button type="button" title="Heading 2" className={btnClass} onClick={() => prefixLine('## ')}>
              <Heading2 size={14} />
            </button>
            <button type="button" title="Heading 3" className={btnClass} onClick={() => prefixLine('### ')}>
              <Heading3 size={14} />
            </button>
            <span className="mx-1 h-4 w-px" style={{ background: 'var(--border)' }} />
            <button type="button" title="Bold (Ctrl+B)" className={btnClass} onClick={() => wrapSelection('**', '**', 'bold')}>
              <Bold size={14} />
            </button>
            <button type="button" title="Italic (Ctrl+I)" className={btnClass} onClick={() => wrapSelection('*', '*', 'italic')}>
              <Italic size={14} />
            </button>
            <button type="button" title="Strikethrough" className={btnClass} onClick={() => wrapSelection('~~', '~~', 'text')}>
              <Strikethrough size={14} />
            </button>
            <button type="button" title="Inline code" className={btnClass} onClick={() => wrapSelection('`', '`', 'code')}>
              <Code size={14} />
            </button>
            <span className="mx-1 h-4 w-px" style={{ background: 'var(--border)' }} />
            <button type="button" title="Bullet list" className={btnClass} onClick={() => prefixLine('- ')}>
              <List size={14} />
            </button>
            <button type="button" title="Task checkbox" className={btnClass} onClick={() => prefixLine('- [ ] ')}>
              <CheckSquare size={14} />
            </button>
            <button type="button" title="Blockquote" className={btnClass} onClick={() => prefixLine('> ')}>
              <Quote size={14} />
            </button>
            <button type="button" title="Code block" className={btnClass} onClick={() => insertBlock('\n```\n\n```\n')}>
              <FileCode2 size={14} />
            </button>
            <button type="button" title="Wikilink" className={btnClass} onClick={() => wrapSelection('[[', ']]', 'Note')}>
              <Link2 size={14} />
            </button>
            <button type="button" title="Divider" className={btnClass} onClick={() => insertBlock('\n---\n')}>
              <Minus size={14} />
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleLivePreview}
            title="Toggle Live Preview (hides Markdown syntax on inactive lines)"
            className="flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors"
            style={{
              background: livePreview ? 'var(--accent-soft)' : 'var(--bg-base)',
              borderColor: livePreview ? 'var(--accent)' : 'var(--border)',
              color: livePreview ? 'var(--accent)' : 'var(--text-muted)',
            }}
          >
            <Sparkles size={11} />
            {livePreview ? 'Live' : 'Source'}
          </button>
        </div>
      )}
      <div ref={containerRef} className="min-h-0 flex-1 overflow-hidden" />
    </div>
  );
}
