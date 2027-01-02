import { useEffect, useRef, useState } from 'react';
import {
  autocompletion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  redo,
  redoDepth,
  undo,
  undoDepth,
} from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, codeFolding, foldGutter, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { openSearchPanel, searchKeymap } from '@codemirror/search';
import { Annotation, EditorState, Transaction } from '@codemirror/state';
import { EditorView, drawSelection, keymap, lineNumbers as cmLineNumbers } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import i18n from '../i18n';
import type { NoteSummary } from '../types';
import { TREE_DRAG_TYPE, treeDropLink } from '../utils/dropLink';
import { hasRichHtml, htmlToMarkdown } from '../utils/htmlToMarkdown';
import { computeTextChanges } from '../utils/textChanges';
import { buildWikilinkCompletions } from '../utils/noteAliases';
import {
  addColumn,
  addRow,
  clipboardTableToMarkdown,
  findTableAtLine,
  serializeTable,
} from '../utils/markdownTable';
import { EditorToolbar, type ActiveFormatState, type TableAction } from './EditorToolbar';
import { createLivePreviewPlugin } from './livePreview';


const externalSync = Annotation.define<boolean>();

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
  { tag: [t.propertyName, t.attributeName], color: '#60a5fa' },
  { tag: [t.number, t.bool], color: '#fbbf24' },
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
  typewriterMode?: boolean;
  tabSize?: 2 | 4;
  availableImages?: string[];
  onToggleLivePreview: () => void;
  onChange: (value: string) => void;
  onSave: () => void;
  onUploadFile?: (file: File) => Promise<string | null>;
  onOpenWikilink?: (target: string) => void;
  onScrollRatio?: (ratio: number) => void;
  scrollContainerRef?: React.MutableRefObject<HTMLElement | null>;
  onCursorChange?: (line: number, col: number) => void;
  onOpenTemplatePicker?: () => void;
  insertRequest?: { text: string; seq: number } | null;
  onInsertHandled?: () => void;
}

export function MarkdownEditor({
  notePath,
  value,
  notes,
  readOnly = false,
  livePreview,
  spellcheck = false,
  lineNumbers = false,
  typewriterMode = false,
  tabSize = 2,
  availableImages = [],
  onToggleLivePreview,
  onChange,
  onSave,
  onUploadFile,
  onOpenWikilink,
  onScrollRatio,
  scrollContainerRef,
  onCursorChange,
  onOpenTemplatePicker,
  insertRequest,
  onInsertHandled,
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
  const onOpenTemplatePickerRef = useRef(onOpenTemplatePicker);
  const onInsertHandledRef = useRef(onInsertHandled);
  const [dropMarker, setDropMarker] = useState<{ left: number; top: number; height: number } | null>(
    null,
  );
  const [activeFormat, setActiveFormat] = useState<ActiveFormatState>({
    headingLevel: 0,
    inBulletList: false,
    inOrderedList: false,
    inTaskList: false,
    inQuote: false,
    inCodeBlock: false,
    inTable: false,
    canUndo: false,
    canRedo: false,
  });

  const computeActiveFormat = (view: EditorView): ActiveFormatState => {
    const doc = view.state.doc;
    const head = view.state.selection.main.head;
    const line = doc.lineAt(head);
    const text = line.text;
    const headingMatch = text.match(/^(#{1,6})\s+/);
    const inTaskList = /^\s*[-*+]\s+\[[ xX]\]\s*/.test(text);
    const inBulletList = !inTaskList && /^\s*[-*+]\s+/.test(text);
    const inOrderedList = /^\s*\d+\.\s+/.test(text);
    const inQuote = /^\s*>\s*/.test(text);
    let inFence = false;
    for (let ln = 1; ln <= line.number; ln += 1) {
      if (/^\s*(```|~~~)/.test(doc.line(ln).text)) {
        inFence = !inFence;
      }
    }
    const inTable = !inFence && findTableAtLine(doc.toString().split('\n'), line.number - 1) !== null;
    return {
      headingLevel: headingMatch ? headingMatch[1].length : 0,
      inBulletList,
      inOrderedList,
      inTaskList,
      inQuote,
      inCodeBlock: inFence,
      inTable,
      canUndo: undoDepth(view.state) > 0,
      canRedo: redoDepth(view.state) > 0,
    };
  };

  notesRef.current = notes;
  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onUploadRef.current = onUploadFile;
  onOpenLinkRef.current = onOpenWikilink;
  onScrollRef.current = onScrollRatio;
  onCursorRef.current = onCursorChange;
  onOpenTemplatePickerRef.current = onOpenTemplatePicker;
  onInsertHandledRef.current = onInsertHandled;

  const wrapSelection = (before: string, after = before, placeholder = 'text') => {
    const view = viewRef.current;
    if (!view || readOnly) return;
    const { from, to } = view.state.selection.main;
    const doc = view.state.doc;
    const selected = doc.sliceString(from, to);

    // Unwrap if already wrapped outside the selection
    const outerBefore = from >= before.length ? doc.sliceString(from - before.length, from) : '';
    const outerAfter = to + after.length <= doc.length ? doc.sliceString(to, to + after.length) : '';
    if (selected && outerBefore === before && outerAfter === after) {
      view.dispatch({
        changes: [
          { from: from - before.length, to: from, insert: '' },
          { from: to, to: to + after.length, insert: '' },
        ],
        selection: {
          anchor: from - before.length,
          head: to - before.length,
        },
      });
      view.focus();
      return;
    }

    // Unwrap if the selection itself includes the wrapper
    if (
      selected.length >= before.length + after.length &&
      selected.startsWith(before) &&
      selected.endsWith(after)
    ) {
      const inner = selected.slice(before.length, selected.length - after.length);
      view.dispatch({
        changes: { from, to, insert: inner },
        selection: { anchor: from, head: from + inner.length },
      });
      view.focus();
      return;
    }

    const body = selected || placeholder;
    view.dispatch({
      changes: { from, to, insert: `${before}${body}${after}` },
      selection: {
        anchor: from + before.length,
        head: from + before.length + body.length,
      },
    });
    view.focus();
  };

  const applyHeading = (level: number) => {
    const view = viewRef.current;
    if (!view || readOnly) return;
    const doc = view.state.doc;
    const { from, to } = view.state.selection.main;
    const startLine = doc.lineAt(from).number;
    const endLine = doc.lineAt(to).number;
    const changes: Array<{ from: number; to: number; insert: string }> = [];
    for (let ln = startLine; ln <= endLine; ln += 1) {
      const line = doc.line(ln);
      const match = line.text.match(/^(#{1,6})\s+/);
      const existingLen = match ? match[0].length : 0;
      const replacement =
        level === 0 || (match && match[1].length === level) ? '' : `${'#'.repeat(level)} `;
      changes.push({ from: line.from, to: line.from + existingLen, insert: replacement });
    }
    view.dispatch({ changes });
    view.focus();
  };

  const columnIndexAt = (lineText: string, offset: number): number => {
    let pipes = 0;
    for (let i = 0; i < Math.min(offset, lineText.length); i += 1) {
      if (lineText[i] === '|' && lineText[i - 1] !== '\\') pipes += 1;
    }
    const leadingPipe = lineText.trimStart().startsWith('|');
    return Math.max(0, leadingPipe ? pipes - 1 : pipes);
  };

  const applyTableAction = (action: TableAction) => {
    const view = viewRef.current;
    if (!view || readOnly) return;
    const doc = view.state.doc;
    const pos = view.state.selection.main.head;
    const line = doc.lineAt(pos);
    const lines = doc.toString().split('\n');
    const block = findTableAtLine(lines, line.number - 1);
    if (!block) return;
    const lineOffset = line.number - 1 - block.startLine;
    const col = columnIndexAt(line.text, pos - line.from);

    if (action === 'delete-table') {
      let from = doc.line(block.startLine + 1).from;
      let to = doc.line(block.endLine + 1).to;
      if (block.endLine + 1 < doc.lines) {
        to += 1;
      } else if (block.startLine > 0) {
        from -= 1;
      }
      view.dispatch({ changes: { from, to, insert: '' } });
      view.focus();
      return;
    }

    let next = block.table;
    if (action === 'row-above') {
      const at = lineOffset >= 2 ? lineOffset - 2 : 0;
      next = addRow(next, Math.max(0, Math.min(at, next.rows.length)));
    } else if (action === 'row-below') {
      const at = lineOffset >= 2 ? lineOffset - 1 : 0;
      next = addRow(next, Math.max(0, Math.min(at, next.rows.length)));
    } else if (action === 'col-left') {
      next = addColumn(next, col);
    } else if (action === 'col-right') {
      next = addColumn(next, col + 1);
    }

    const replacement = serializeTable(next, true);
    const from = doc.line(block.startLine + 1).from;
    const to = doc.line(block.endLine + 1).to;
    if (doc.sliceString(from, to) === replacement) return;
    view.dispatch({ changes: { from, to, insert: replacement } });
    view.focus();
  };

  const prefixLine = (prefix: string) => {
    const view = viewRef.current;
    if (!view || readOnly) return;
    const doc = view.state.doc;
    const { from, to } = view.state.selection.main;
    const startLine = doc.lineAt(from).number;
    const endLine = doc.lineAt(to).number;
    const changes: Array<{ from: number; to: number; insert: string }> = [];
    for (let ln = startLine; ln <= endLine; ln += 1) {
      const line = doc.line(ln);
      if (line.text.startsWith(prefix)) {
        changes.push({ from: line.from, to: line.from + prefix.length, insert: '' });
      } else {
        changes.push({ from: line.from, to: line.from, insert: prefix });
      }
    }
    view.dispatch({ changes });
    view.focus();
  };

  const insertSnippet = (snippet: string, cursorOffset?: number) => {
    const view = viewRef.current;
    if (!view || readOnly) return;
    const { from, to } = view.state.selection.main;
    const offset = cursorOffset ?? snippet.length;
    view.dispatch({
      changes: { from, to, insert: snippet },
      selection: { anchor: from + offset },
    });
    view.focus();
  };

  const handleToolbarUpload = (file: File) => {
    const view = viewRef.current;
    if (!view || !onUploadRef.current || readOnly) return;
    void onUploadRef.current(file).then((uploadedPath) => {
      if (!uploadedPath) return;
      const embed = file.type.startsWith('image/')
        ? `![[${uploadedPath}]]\n`
        : `[[${uploadedPath}]]\n`;
      const { from, to } = view.state.selection.main;
      view.dispatch({
        changes: { from, to, insert: embed },
        selection: { anchor: from + embed.length },
      });
      view.focus();
    });
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const treeDropPosition = (event: DragEvent, view: EditorView): number =>
      view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head;

    const showTreeDropMarker = (view: EditorView, pos: number) => {
      const coords = view.coordsAtPos(pos);
      if (!coords) return;
      const rect = container.getBoundingClientRect();
      setDropMarker({
        left: coords.left - rect.left,
        top: coords.top - rect.top,
        height: Math.max(16, coords.bottom - coords.top),
      });
    };

    const insertTreeLink = (view: EditorView, path: string, pos: number) => {
      const link = treeDropLink(path);
      if (!link) return;
      view.dispatch({
        changes: { from: pos, insert: link },
        selection: { anchor: pos + link.length },
      });
      view.focus();
    };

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

      const options = buildWikilinkCompletions(notesRef.current, query);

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
        ...(onOpenTemplatePickerRef.current
          ? [
              {
                label: '/template',
                detail: 'Insert template',
                apply: (view: EditorView, _completion: unknown, from: number, to: number) => {
                  view.dispatch({ changes: { from, to, insert: '' } });
                  onOpenTemplatePickerRef.current?.();
                },
              },
            ]
          : []),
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
        ...[0, 1, 2, 3, 4, 5, 6].map((level) => ({
          key: `Ctrl-Alt-${level}`,
          run: () => {
            if (!readOnly) applyHeading(level);
            return true;
          },
        })),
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
          // Plain click places the caret (activating the line); only
          // Ctrl/Cmd-click (or any click in read-only mode) follows wikilinks.
          if (wikiTarget && onOpenLinkRef.current && (event.metaKey || event.ctrlKey || readOnly)) {
            onOpenLinkRef.current(wikiTarget);
            return true;
          }
          return false;
        },
        paste(event, view) {
          if (readOnly) return false;
          const html = event.clipboardData?.getData('text/html') ?? '';
          const items = Array.from(event.clipboardData?.items ?? []);
          const filesInClip = items.some((item) => item.kind === 'file');
          if (html && hasRichHtml(html) && !filesInClip) {
            const md = htmlToMarkdown(html);
            if (md) {
              event.preventDefault();
              const { from, to } = view.state.selection.main;
              view.dispatch({
                changes: { from, to, insert: md },
                selection: { anchor: from + md.length },
              });
              view.focus();
              return true;
            }
          }
          const text = event.clipboardData?.getData('text/plain') ?? '';
          if (text) {
            const tableMarkdown = clipboardTableToMarkdown(text);
            if (tableMarkdown) {
              event.preventDefault();
              const { from, to } = view.state.selection.main;
              const insert = `${tableMarkdown}\n`;
              view.dispatch({
                changes: { from, to, insert },
                selection: { anchor: from + insert.length },
              });
              view.focus();
              return true;
            }
          }
          if (!onUploadRef.current) return false;
          const files = items
            .filter((item) => item.kind === 'file')
            .map((item) => item.getAsFile())
            .filter((f): f is File => f !== null);
          if (files.length === 0) return false;
          event.preventDefault();
          void insertUploadedFiles(view, files);
          return true;
        },
        dragover(event, view) {
          if (readOnly) return false;
          const types = Array.from(event.dataTransfer?.types ?? []);
          if (!types.includes(TREE_DRAG_TYPE)) return false;
          event.preventDefault();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
          const pos = treeDropPosition(event, view);
          showTreeDropMarker(view, pos);
          return true;
        },
        dragleave(event) {
          const next = event.relatedTarget as Node | null;
          if (!next || !view.contentDOM.contains(next)) {
            setDropMarker(null);
          }
          return false;
        },
        drop(event, view) {
          const treePath = event.dataTransfer?.getData(TREE_DRAG_TYPE) ?? '';
          if (treePath) {
            if (readOnly) return false;
            event.preventDefault();
            setDropMarker(null);
            insertTreeLink(view, treePath, treeDropPosition(event, view));
            return true;
          }
          if (readOnly || !onUploadRef.current) return false;
          const files = Array.from(event.dataTransfer?.files ?? []);
          if (files.length === 0) return false;
          event.preventDefault();
          void insertUploadedFiles(view, files);
          return true;
        },
      }),
      EditorView.updateListener.of((update) => {
        if (update.selectionSet || update.docChanged) {
          setActiveFormat(computeActiveFormat(update.view));
        }
        if (update.selectionSet && onCursorRef.current) {
          const head = update.state.selection.main.head;
          const line = update.state.doc.lineAt(head);
          onCursorRef.current(line.number, head - line.from + 1);
        }
        if (typewriterMode && (update.selectionSet || update.docChanged)) {
          const head = update.state.selection.main.head;
          window.requestAnimationFrame(() => {
            update.view.dispatch({
              effects: EditorView.scrollIntoView(head, { y: 'center' }),
            });
          });
        }
        if (update.docChanged) {
          const isExternalSync = update.transactions.some((tr) =>
            tr.annotation(externalSync),
          );
          if (!isExternalSync) {
            onChangeRef.current(update.state.doc.toString());
          }
        }
      }),
    ];

    if (lineNumbers) {
      extensions.push(cmLineNumbers());
    }
    extensions.push(
      codeFolding({
        placeholderDOM: (_view, onclick) => {
          const el = document.createElement('button');
          el.type = 'button';
          el.className = 'cm-fold-pill';
          el.textContent = '›';
          el.title = i18n.t('livePreview.unfoldSection');
          el.setAttribute('aria-label', i18n.t('livePreview.unfoldSection'));
          el.addEventListener('click', onclick);
          return el;
        },
      }),
      foldGutter({
        markerDOM: (open) => {
          const el = document.createElement('span');
          el.className = open ? 'cm-fold-marker cm-fold-open' : 'cm-fold-marker cm-fold-closed';
          el.textContent = open ? '⌄' : '›';
          el.setAttribute(
            'aria-label',
            open ? i18n.t('livePreview.foldSection') : i18n.t('livePreview.unfoldSection'),
          );
          return el;
        },
      }),
    );
    if (typewriterMode) {
      extensions.push(
        EditorView.theme({
          '.cm-content': {
            paddingBottom: '45vh',
          },
        }),
      );
    }
    if (livePreview) {
      const noteFolder = notePath?.includes('/')
        ? notePath.slice(0, notePath.lastIndexOf('/'))
        : '';
      extensions.push(createLivePreviewPlugin(noteFolder, readOnly));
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
    setActiveFormat(computeActiveFormat(view));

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
  }, [notePath, readOnly, livePreview, spellcheck, lineNumbers, typewriterMode, tabSize]);

  // Keep external updates (like checkbox toggling in preview) synced into the editor
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      const changes = computeTextChanges(current, value);
      if (changes.length > 0) {
        view.dispatch({
          changes,
          annotations: [externalSync.of(true), Transaction.addToHistory.of(false)],
        });
      }
    }
  }, [value]);

  const lastInsertSeqRef = useRef<number>(0);
  useEffect(() => {
    if (!insertRequest || insertRequest.seq === lastInsertSeqRef.current) return;
    lastInsertSeqRef.current = insertRequest.seq;
    const view = viewRef.current;
    if (!view) return;
    const { from, to } = view.state.selection.main;
    view.dispatch({
      changes: { from, to, insert: insertRequest.text },
      selection: { anchor: from + insertRequest.text.length },
    });
    view.focus();
    onInsertHandledRef.current?.();
  }, [insertRequest]);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      {!readOnly && (
        <EditorToolbar
          livePreview={livePreview}
          active={activeFormat}
          availableImages={availableImages}
          onToggleLivePreview={onToggleLivePreview}
          onUndo={() => {
            const view = viewRef.current;
            if (view) {
              undo(view);
              view.focus();
            }
          }}
          onRedo={() => {
            const view = viewRef.current;
            if (view) {
              redo(view);
              view.focus();
            }
          }}
          onHeading={applyHeading}
          onWrap={wrapSelection}
          onPrefixLine={prefixLine}
          onInsertSnippet={insertSnippet}
          onUploadFile={onUploadFile ? handleToolbarUpload : undefined}
          onTableAction={applyTableAction}
          onFind={() => {
            const view = viewRef.current;
            if (view) openSearchPanel(view);
          }}
        />
      )}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div ref={containerRef} className="h-full overflow-hidden" />
        {dropMarker && (
          <div
            aria-hidden="true"
            data-testid="tree-drop-marker"
            className="pointer-events-none absolute w-0.5 rounded-full"
            style={{
              left: dropMarker.left,
              top: dropMarker.top,
              height: dropMarker.height,
              background: 'var(--accent)',
            }}
          />
        )}
      </div>
    </div>
  );
}
