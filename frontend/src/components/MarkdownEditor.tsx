import { useEffect, useRef } from 'react';
import {
  autocompletion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { searchKeymap } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import type { NoteSummary } from '../types';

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
  onChange: (value: string) => void;
  onSave: () => void;
  onUploadFile?: (file: File) => Promise<string | null>;
}

export function MarkdownEditor({
  notePath,
  value,
  notes,
  readOnly = false,
  onChange,
  onSave,
  onUploadFile,
}: MarkdownEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const notesRef = useRef<NoteSummary[]>(notes);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onUploadRef = useRef(onUploadFile);
  const ignoreNextUpdateRef = useRef(false);

  notesRef.current = notes;
  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onUploadRef.current = onUploadFile;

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

    const state = EditorState.create({
      doc: value,
      extensions: [
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
        history(),
        EditorView.lineWrapping,
        markdown({ base: markdownLanguage, codeLanguages: languages }),
        syntaxHighlighting(rhyoliteHighlight),
        autocompletion({ override: [wikilinkSource], activateOnTyping: true }),
        keymap.of([
          {
            key: 'Mod-s',
            run: () => {
              if (!readOnly) onSaveRef.current();
              return true;
            },
          },
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
        ]),
        EditorView.domEventHandlers({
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
          if (update.docChanged) {
            if (ignoreNextUpdateRef.current) {
              ignoreNextUpdateRef.current = false;
              return;
            }
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: container,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Recreate editor cleanly when switching notes or toggling read-only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notePath, readOnly]);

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

  return <div ref={containerRef} className="h-full w-full overflow-hidden" />;
}
