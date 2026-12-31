import { useEffect, useRef, useState } from 'react';
import {
  Bold,
  ChevronDown,
  Code,
  FileCode2,
  Heading,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link2,
  ExternalLink,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Redo2,
  Search,
  Sparkles,
  Strikethrough,
  Table2,
  Undo2,
  Upload,
  Plus,
  Minus,
  Info,
  GitBranch,
  Sigma,
} from 'lucide-react';

export interface ActiveFormatState {
  headingLevel: number; // 0 = normal, 1-6 = heading
  inBulletList: boolean;
  inOrderedList: boolean;
  inTaskList: boolean;
  inQuote: boolean;
  inCodeBlock: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

export interface EditorToolbarProps {
  livePreview: boolean;
  active: ActiveFormatState;
  availableImages?: string[];
  onToggleLivePreview: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onHeading: (level: number) => void;
  onWrap: (before: string, after: string, placeholder: string) => void;
  onPrefixLine: (prefix: string) => void;
  onInsertSnippet: (snippet: string, cursorOffset?: number) => void;
  onUploadFile?: (file: File) => void;
  onFind: () => void;
}

type OpenMenu = 'heading' | 'image' | 'insert' | null;

const CODE_LANGUAGES = ['yaml', 'json', 'bash', 'python', 'javascript', 'typescript', 'sql'];

export function EditorToolbar({
  livePreview,
  active,
  availableImages = [],
  onToggleLivePreview,
  onUndo,
  onRedo,
  onHeading,
  onWrap,
  onPrefixLine,
  onInsertSnippet,
  onUploadFile,
  onFind,
}: EditorToolbarProps) {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [imageFilter, setImageFilter] = useState('');
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!toolbarRef.current?.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const toggleMenu = (menu: Exclude<OpenMenu, null>) => {
    setOpenMenu((prev) => (prev === menu ? null : menu));
  };

  const btnClass = (isActive = false) =>
    `inline-flex items-center justify-center rounded p-1.5 transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none ${
      isActive ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : ''
    }`;

  const menuItemClass =
    'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-[var(--bg-hover)]';

  const filteredImages = availableImages
    .filter((p) => !imageFilter.trim() || p.toLowerCase().includes(imageFilter.trim().toLowerCase()))
    .slice(0, 20);

  return (
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label="Editor formatting toolbar"
      className="relative flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5"
      style={{
        background: 'var(--bg-sidebar)',
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-secondary)',
      }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
        {/* History */}
        <button
          type="button"
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          disabled={!active.canUndo}
          className={btnClass()}
          onClick={onUndo}
        >
          <Undo2 size={14} />
        </button>
        <button
          type="button"
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
          disabled={!active.canRedo}
          className={btnClass()}
          onClick={onRedo}
        >
          <Redo2 size={14} />
        </button>

        <span className="mx-1 h-4 w-px shrink-0" style={{ background: 'var(--border)' }} />

        {/* Heading dropdown */}
        <div className="relative">
          <button
            type="button"
            title="Heading"
            aria-label="Heading"
            aria-expanded={openMenu === 'heading'}
            className={`${btnClass(active.headingLevel > 0)} gap-0.5 px-1.5`}
            onClick={() => toggleMenu('heading')}
          >
            {active.headingLevel > 0 ? (
              <span className="text-[11px] font-bold">H{active.headingLevel}</span>
            ) : (
              <Heading size={14} />
            )}
            <ChevronDown size={11} />
          </button>
          {openMenu === 'heading' && (
            <div
              className="fixed z-40 mt-1 w-36 rounded-lg border p-1 shadow-xl sm:absolute sm:left-0 sm:top-full"
              style={{
                background: 'var(--bg-sidebar)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              {[1, 2, 3, 4].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className={menuItemClass}
                  style={{
                    color: active.headingLevel === lvl ? 'var(--accent)' : undefined,
                  }}
                  onClick={() => {
                    onHeading(lvl);
                    setOpenMenu(null);
                  }}
                >
                  <span className="w-5 font-mono text-[11px] font-bold">H{lvl}</span>
                  <span>Heading {lvl}</span>
                </button>
              ))}
              <button
                type="button"
                className={menuItemClass}
                onClick={() => {
                  onHeading(0);
                  setOpenMenu(null);
                }}
              >
                <span className="w-5 font-mono text-[11px]">P</span>
                <span>Normal text</span>
              </button>
            </div>
          )}
        </div>

        <span className="mx-1 h-4 w-px shrink-0" style={{ background: 'var(--border)' }} />

        {/* Inline formatting */}
        <button
          type="button"
          title="Bold (Ctrl+B)"
          aria-label="Bold"
          className={btnClass()}
          onClick={() => onWrap('**', '**', 'bold')}
        >
          <Bold size={14} />
        </button>
        <button
          type="button"
          title="Italic (Ctrl+I)"
          aria-label="Italic"
          className={btnClass()}
          onClick={() => onWrap('*', '*', 'italic')}
        >
          <Italic size={14} />
        </button>
        <button
          type="button"
          title="Strikethrough"
          aria-label="Strikethrough"
          className={btnClass()}
          onClick={() => onWrap('~~', '~~', 'text')}
        >
          <Strikethrough size={14} />
        </button>
        <button
          type="button"
          title="Highlight"
          aria-label="Highlight"
          className={btnClass()}
          onClick={() => onWrap('==', '==', 'highlight')}
        >
          <Highlighter size={14} />
        </button>
        <button
          type="button"
          title="Inline code"
          aria-label="Inline code"
          className={btnClass()}
          onClick={() => onWrap('`', '`', 'code')}
        >
          <Code size={14} />
        </button>

        <span className="mx-1 h-4 w-px shrink-0" style={{ background: 'var(--border)' }} />

        {/* Lists & quote */}
        <button
          type="button"
          title="Bullet list"
          aria-label="Bullet list"
          aria-pressed={active.inBulletList}
          className={btnClass(active.inBulletList)}
          onClick={() => onPrefixLine('- ')}
        >
          <List size={14} />
        </button>
        <button
          type="button"
          title="Numbered list"
          aria-label="Numbered list"
          aria-pressed={active.inOrderedList}
          className={btnClass(active.inOrderedList)}
          onClick={() => onPrefixLine('1. ')}
        >
          <ListOrdered size={14} />
        </button>
        <button
          type="button"
          title="Task checkbox"
          aria-label="Task checkbox"
          aria-pressed={active.inTaskList}
          className={btnClass(active.inTaskList)}
          onClick={() => onPrefixLine('- [ ] ')}
        >
          <CheckSquare size={14} />
        </button>
        <button
          type="button"
          title="Blockquote"
          aria-label="Blockquote"
          aria-pressed={active.inQuote}
          className={btnClass(active.inQuote)}
          onClick={() => onPrefixLine('> ')}
        >
          <Quote size={14} />
        </button>

        <span className="mx-1 h-4 w-px shrink-0" style={{ background: 'var(--border)' }} />

        {/* Links & Images */}
        <button
          type="button"
          title="Wikilink"
          aria-label="Wikilink"
          className={btnClass()}
          onClick={() => onWrap('[[', ']]', 'Note')}
        >
          <Link2 size={14} />
        </button>
        <button
          type="button"
          title="External link"
          aria-label="External link"
          className={btnClass()}
          onClick={() => onWrap('[', '](https://)', 'label')}
        >
          <ExternalLink size={14} />
        </button>

        {/* Image dropdown */}
        <div className="relative">
          <button
            type="button"
            title="Image"
            aria-label="Image"
            aria-expanded={openMenu === 'image'}
            className={`${btnClass(openMenu === 'image')} gap-0.5 px-1.5`}
            onClick={() => {
              setImageFilter('');
              toggleMenu('image');
            }}
          >
            <ImageIcon size={14} />
            <ChevronDown size={11} />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            aria-label="Upload image file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file && onUploadFile) {
                onUploadFile(file);
              }
              e.target.value = '';
              setOpenMenu(null);
            }}
          />
          {openMenu === 'image' && (
            <div
              className="fixed z-40 mt-1 w-64 rounded-lg border p-1.5 shadow-xl sm:absolute sm:left-0 sm:top-full"
              style={{
                background: 'var(--bg-sidebar)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              {onUploadFile && (
                <button
                  type="button"
                  className={menuItemClass}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={13} style={{ color: 'var(--text-muted)' }} />
                  <span>Upload image...</span>
                </button>
              )}
              <button
                type="button"
                className={menuItemClass}
                onClick={() => {
                  onInsertSnippet('![alt](https://)', 15);
                  setOpenMenu(null);
                }}
              >
                <ExternalLink size={13} style={{ color: 'var(--text-muted)' }} />
                <span>Insert from URL</span>
              </button>

              {availableImages.length > 0 && (
                <div
                  className="mt-1.5 border-t pt-1.5"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <input
                    id="editor-image-filter"
                    name="imageFilter"
                    type="text"
                    value={imageFilter}
                    onChange={(e) => setImageFilter(e.target.value)}
                    placeholder="Filter vault images..."
                    aria-label="Filter vault images"
                    className="mb-1 w-full rounded-md border px-2 py-1 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                    style={{
                      background: 'var(--bg-base)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <div className="max-h-40 overflow-y-auto">
                    {filteredImages.length === 0 ? (
                      <div className="px-2 py-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        No matching images.
                      </div>
                    ) : (
                      filteredImages.map((imgPath) => {
                        const fileName = imgPath.split('/').pop() ?? imgPath;
                        return (
                          <button
                            key={imgPath}
                            type="button"
                            title={imgPath}
                            className={`${menuItemClass} truncate text-[11px]`}
                            onClick={() => {
                              onInsertSnippet(`\n![[${fileName}]]\n`);
                              setOpenMenu(null);
                            }}
                          >
                            <ImageIcon size={12} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
                            <span className="truncate">{fileName}</span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Insert dropdown */}
        <div className="relative">
          <button
            type="button"
            title="Insert block"
            aria-label="Insert block"
            aria-expanded={openMenu === 'insert'}
            className={`${btnClass(openMenu === 'insert' || active.inCodeBlock)} gap-0.5 px-1.5`}
            onClick={() => toggleMenu('insert')}
          >
            <Plus size={14} />
            <ChevronDown size={11} />
          </button>
          {openMenu === 'insert' && (
            <div
              className="fixed z-40 mt-1 w-52 rounded-lg border p-1.5 shadow-xl sm:absolute sm:left-0 sm:top-full"
              style={{
                background: 'var(--bg-sidebar)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <button
                type="button"
                className={menuItemClass}
                onClick={() => {
                  onInsertSnippet('\n| Column 1 | Column 2 |\n| --- | --- |\n| Value 1 | Value 2 |\n');
                  setOpenMenu(null);
                }}
              >
                <Table2 size={13} style={{ color: 'var(--text-muted)' }} />
                <span>Table</span>
              </button>
              <button
                type="button"
                className={menuItemClass}
                onClick={() => {
                  onInsertSnippet('\n> [!note] Title\n> Content here.\n');
                  setOpenMenu(null);
                }}
              >
                <Info size={13} style={{ color: 'var(--text-muted)' }} />
                <span>Callout</span>
              </button>
              <button
                type="button"
                className={menuItemClass}
                onClick={() => {
                  onInsertSnippet('\n```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n');
                  setOpenMenu(null);
                }}
              >
                <GitBranch size={13} style={{ color: 'var(--text-muted)' }} />
                <span>Mermaid diagram</span>
              </button>
              <button
                type="button"
                className={menuItemClass}
                onClick={() => {
                  onInsertSnippet('\n$$\n\n$$\n', 4);
                  setOpenMenu(null);
                }}
              >
                <Sigma size={13} style={{ color: 'var(--text-muted)' }} />
                <span>Math block</span>
              </button>
              <button
                type="button"
                className={menuItemClass}
                onClick={() => {
                  onInsertSnippet('\n---\n');
                  setOpenMenu(null);
                }}
              >
                <Minus size={13} style={{ color: 'var(--text-muted)' }} />
                <span>Divider</span>
              </button>

              <div
                className="mt-1 border-t pt-1"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <button
                  type="button"
                  className={menuItemClass}
                  onClick={() => {
                    onInsertSnippet('\n```\n\n```\n', 5);
                    setOpenMenu(null);
                  }}
                >
                  <FileCode2 size={13} style={{ color: 'var(--text-muted)' }} />
                  <span>Code block (plain)</span>
                </button>
                <div className="flex flex-wrap gap-1 px-2 py-1">
                  {CODE_LANGUAGES.map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => {
                        onInsertSnippet(`\n\`\`\`${lang}\n\n\`\`\`\n`, 5 + lang.length);
                        setOpenMenu(null);
                      }}
                      className="rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      style={{
                        borderColor: 'var(--border)',
                        background: 'var(--bg-base)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <span className="mx-1 h-4 w-px shrink-0" style={{ background: 'var(--border)' }} />

        <button
          type="button"
          title="Find (Ctrl+F)"
          aria-label="Find"
          className={btnClass()}
          onClick={onFind}
        >
          <Search size={14} />
        </button>
      </div>

      {/* Pinned Live / Source toggle so it never clips in Split mode */}
      <button
        type="button"
        onClick={onToggleLivePreview}
        title="Toggle Live Preview (hides Markdown syntax on inactive lines)"
        aria-label="Toggle Live Preview"
        aria-pressed={livePreview}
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
  );
}
