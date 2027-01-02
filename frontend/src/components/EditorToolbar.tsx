import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
  inTable: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

export type TableAction =
  | 'row-above'
  | 'row-below'
  | 'col-left'
  | 'col-right'
  | 'delete-table'
  | 'format-table';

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
  onTableAction?: (action: TableAction) => void;
  onFind: () => void;
}

type OpenMenu = 'heading' | 'image' | 'insert' | null;

const CODE_LANGUAGES = ['yaml', 'json', 'bash', 'python', 'javascript', 'typescript', 'sql'];
const CALLOUT_TYPES = [
  'note',
  'info',
  'tip',
  'success',
  'warning',
  'caution',
  'important',
  'danger',
] as const;

type CalloutFold = '' | '+' | '-';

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
  onTableAction,
  onFind,
}: EditorToolbarProps) {
  const { t } = useTranslation();
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [menuPos, setMenuPos] = useState({ left: 0, top: 0 });
  const [imageFilter, setImageFilter] = useState('');
  const [calloutPickerOpen, setCalloutPickerOpen] = useState(false);
  const [calloutFold, setCalloutFold] = useState<CalloutFold>('');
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

  const toggleMenu = (menu: Exclude<OpenMenu, null>, anchor: HTMLElement, width: number) => {
    if (openMenu === menu) {
      setOpenMenu(null);
      return;
    }
    const rect = anchor.getBoundingClientRect();
    const viewportWidth = typeof window === 'undefined' ? 1024 : window.innerWidth;
    setMenuPos({
      left: Math.max(8, Math.min(rect.left, viewportWidth - width - 8)),
      top: rect.bottom + 4,
    });
    setOpenMenu(menu);
  };

  const btnClass = (isActive = false) =>
    `inline-flex items-center justify-center rounded p-1.5 transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none ${
      isActive ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : ''
    }`;

  const menuItemClass =
    'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-[var(--bg-hover)]';
  const tableActionClass =
    'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]';

  const filteredImages = availableImages
    .filter((p) => !imageFilter.trim() || p.toLowerCase().includes(imageFilter.trim().toLowerCase()))
    .slice(0, 20);

  return (
    <div
      ref={toolbarRef}
      className="shrink-0 border-b"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
    <div
      role="toolbar"
      aria-label={t('toolbar.ariaLabel')}
      className="relative flex items-center justify-between gap-2 px-3 py-1.5"
      style={{
        background: 'var(--bg-sidebar)',
        color: 'var(--text-secondary)',
      }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
        {/* History */}
        <button
          type="button"
          title={t('toolbar.undoTitle')}
          aria-label={t('toolbar.undo')}
          disabled={!active.canUndo}
          className={btnClass()}
          onClick={onUndo}
        >
          <Undo2 size={14} />
        </button>
        <button
          type="button"
          title={t('toolbar.redoTitle')}
          aria-label={t('toolbar.redo')}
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
            title={t('toolbar.heading')}
            aria-label={t('toolbar.heading')}
            aria-expanded={openMenu === 'heading'}
            className={`${btnClass(active.headingLevel > 0)} gap-0.5 px-1.5`}
            onClick={(e) => toggleMenu('heading', e.currentTarget, 232)}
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
              className="fixed z-40 w-56 rounded-lg border p-1 shadow-xl"
              style={{
                left: menuPos.left,
                top: menuPos.top,
                background: 'var(--bg-sidebar)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              {[1, 2, 3, 4, 5, 6].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  aria-keyshortcuts={`Control+Alt+${lvl}`}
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
                  <span>{t('toolbar.headingLevel', { level: lvl })}</span>
                  <kbd
                    aria-hidden="true"
                    className="ml-auto shrink-0 font-mono text-[10px] whitespace-nowrap"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Ctrl+Alt+{lvl}
                  </kbd>
                </button>
              ))}
              <button
                type="button"
                aria-keyshortcuts="Control+Alt+0"
                className={menuItemClass}
                onClick={() => {
                  onHeading(0);
                  setOpenMenu(null);
                }}
              >
                <span className="w-5 font-mono text-[11px]">P</span>
                <span>{t('toolbar.normalText')}</span>
                <kbd
                  aria-hidden="true"
                  className="ml-auto shrink-0 font-mono text-[10px] whitespace-nowrap"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Ctrl+Alt+0
                </kbd>
              </button>
            </div>
          )}
        </div>

        <span className="mx-1 h-4 w-px shrink-0" style={{ background: 'var(--border)' }} />

        {/* Inline formatting */}
        <button
          type="button"
          title={t('toolbar.boldTitle')}
          aria-label={t('toolbar.bold')}
          className={btnClass()}
          onClick={() => onWrap('**', '**', 'bold')}
        >
          <Bold size={14} />
        </button>
        <button
          type="button"
          title={t('toolbar.italicTitle')}
          aria-label={t('toolbar.italic')}
          className={btnClass()}
          onClick={() => onWrap('*', '*', 'italic')}
        >
          <Italic size={14} />
        </button>
        <button
          type="button"
          title={t('toolbar.strikethrough')}
          aria-label={t('toolbar.strikethrough')}
          className={btnClass()}
          onClick={() => onWrap('~~', '~~', 'text')}
        >
          <Strikethrough size={14} />
        </button>
        <button
          type="button"
          title={t('toolbar.highlight')}
          aria-label={t('toolbar.highlight')}
          className={btnClass()}
          onClick={() => onWrap('==', '==', 'highlight')}
        >
          <Highlighter size={14} />
        </button>
        <button
          type="button"
          title={t('toolbar.inlineCode')}
          aria-label={t('toolbar.inlineCode')}
          className={btnClass()}
          onClick={() => onWrap('`', '`', 'code')}
        >
          <Code size={14} />
        </button>

        <span className="mx-1 h-4 w-px shrink-0" style={{ background: 'var(--border)' }} />

        {/* Lists & quote */}
        <button
          type="button"
          title={t('toolbar.bulletList')}
          aria-label={t('toolbar.bulletList')}
          aria-pressed={active.inBulletList}
          className={btnClass(active.inBulletList)}
          onClick={() => onPrefixLine('- ')}
        >
          <List size={14} />
        </button>
        <button
          type="button"
          title={t('toolbar.numberedList')}
          aria-label={t('toolbar.numberedList')}
          aria-pressed={active.inOrderedList}
          className={btnClass(active.inOrderedList)}
          onClick={() => onPrefixLine('1. ')}
        >
          <ListOrdered size={14} />
        </button>
        <button
          type="button"
          title={t('toolbar.taskCheckbox')}
          aria-label={t('toolbar.taskCheckbox')}
          aria-pressed={active.inTaskList}
          className={btnClass(active.inTaskList)}
          onClick={() => onPrefixLine('- [ ] ')}
        >
          <CheckSquare size={14} />
        </button>
        <button
          type="button"
          title={t('toolbar.blockquote')}
          aria-label={t('toolbar.blockquote')}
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
          title={t('toolbar.wikilink')}
          aria-label={t('toolbar.wikilink')}
          className={btnClass()}
          onClick={() => onWrap('[[', ']]', 'Note')}
        >
          <Link2 size={14} />
        </button>
        <button
          type="button"
          title={t('toolbar.externalLink')}
          aria-label={t('toolbar.externalLink')}
          className={btnClass()}
          onClick={() => onWrap('[', '](https://)', 'label')}
        >
          <ExternalLink size={14} />
        </button>

        {/* Image dropdown */}
        <div className="relative">
          <button
            type="button"
            title={t('toolbar.image')}
            aria-label={t('toolbar.image')}
            aria-expanded={openMenu === 'image'}
            className={`${btnClass(openMenu === 'image')} gap-0.5 px-1.5`}
            onClick={(e) => {
              setImageFilter('');
              toggleMenu('image', e.currentTarget, 264);
            }}
          >
            <ImageIcon size={14} />
            <ChevronDown size={11} />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            aria-label={t('toolbar.uploadImageAria')}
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
              className="fixed z-40 w-64 rounded-lg border p-1.5 shadow-xl"
              style={{
                left: menuPos.left,
                top: menuPos.top,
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
                  <span>{t('toolbar.uploadImage')}</span>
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
                <span>{t('toolbar.insertFromUrl')}</span>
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
                    placeholder={t('toolbar.filterVaultImages')}
                    aria-label={t('toolbar.filterVaultImagesAria')}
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
                        {t('toolbar.noMatchingImages')}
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
            title={t('toolbar.insertBlock')}
            aria-label={t('toolbar.insertBlock')}
            aria-expanded={openMenu === 'insert'}
            className={`${btnClass(openMenu === 'insert' || active.inCodeBlock)} gap-0.5 px-1.5`}
            onClick={(e) => toggleMenu('insert', e.currentTarget, 214)}
          >
            <Plus size={14} />
            <ChevronDown size={11} />
          </button>
          {openMenu === 'insert' && (
            <div
              className="fixed z-40 w-52 rounded-lg border p-1.5 shadow-xl"
              style={{
                left: menuPos.left,
                top: menuPos.top,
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
                <span>{t('toolbar.table')}</span>
              </button>
              <button
                type="button"
                className={menuItemClass}
                aria-expanded={calloutPickerOpen}
                onClick={() => setCalloutPickerOpen((v) => !v)}
              >
                <Info size={13} style={{ color: 'var(--text-muted)' }} />
                <span className="flex-1">{t('toolbar.callout')}</span>
                <ChevronDown
                  size={12}
                  className={`transition-transform ${calloutPickerOpen ? 'rotate-180' : ''}`}
                  style={{ color: 'var(--text-muted)' }}
                />
              </button>
              {calloutPickerOpen && (
                <div
                  className="mx-1 mb-1 rounded-md border p-1.5"
                  style={{
                    background: 'var(--bg-base)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="mb-1.5 grid grid-cols-2 gap-1">
                    {CALLOUT_TYPES.map((kind) => {
                      const label = t(`toolbar.calloutTypes.${kind}`);
                      return (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => {
                            onInsertSnippet(`\n> [!${kind}${calloutFold}] ${label}\n> Content here.\n`);
                            setCalloutPickerOpen(false);
                            setOpenMenu(null);
                          }}
                          className="rounded px-1.5 py-1 text-left text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--accent)]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <div
                    className="flex items-center gap-1 border-t pt-1.5"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    {(
                      [
                        ['', 'toolbar.calloutFoldNone'],
                        ['+', 'toolbar.calloutFoldOpen'],
                        ['-', 'toolbar.calloutFoldClosed'],
                      ] as Array<[CalloutFold, string]>
                    ).map(([fold, labelKey]) => (
                      <button
                        key={fold || 'static'}
                        type="button"
                        onClick={() => setCalloutFold(fold)}
                        aria-pressed={calloutFold === fold}
                        className="flex-1 rounded px-1 py-0.5 text-[10px] font-medium transition-colors"
                        style={{
                          background: calloutFold === fold ? 'var(--accent-soft)' : undefined,
                          color: calloutFold === fold ? 'var(--accent)' : 'var(--text-muted)',
                        }}
                      >
                        {t(labelKey)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <button
                type="button"
                className={menuItemClass}
                onClick={() => {
                  onInsertSnippet('\n```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n');
                  setOpenMenu(null);
                }}
              >
                <GitBranch size={13} style={{ color: 'var(--text-muted)' }} />
                <span>{t('toolbar.mermaidDiagram')}</span>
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
                <span>{t('toolbar.mathBlock')}</span>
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
                <span>{t('toolbar.divider')}</span>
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
                  <span>{t('toolbar.codeBlockPlain')}</span>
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
          title={t('toolbar.findTitle')}
          aria-label={t('toolbar.find')}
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
        title={t('toolbar.toggleLivePreviewTitle')}
        aria-label={t('toolbar.toggleLivePreview')}
        aria-pressed={livePreview}
        className="flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors"
        style={{
          background: livePreview ? 'var(--accent-soft)' : 'var(--bg-base)',
          borderColor: livePreview ? 'var(--accent)' : 'var(--border)',
          color: livePreview ? 'var(--accent)' : 'var(--text-muted)',
        }}
      >
        <Sparkles size={11} />
        {livePreview ? t('toolbar.live') : t('toolbar.source')}
      </button>
    </div>
    {active.inTable && onTableAction && (
      <div
        role="toolbar"
        aria-label={t('tableEditor.label')}
        className="flex flex-wrap items-center gap-1 border-t px-3 py-1"
        style={{
          borderColor: 'var(--border-subtle)',
          background: 'var(--bg-base)',
          color: 'var(--text-secondary)',
        }}
      >
        <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium">
          <Table2 size={12} />
          {t('tableEditor.label')}
        </span>
        {(
          [
            ['row-above', 'tableEditor.addRowAbove'],
            ['row-below', 'tableEditor.addRowBelow'],
            ['col-left', 'tableEditor.addColumnLeft'],
            ['col-right', 'tableEditor.addColumnRight'],
            ['format-table', 'tableEditor.formatTable'],
            ['delete-table', 'tableEditor.deleteTable'],
          ] as Array<[TableAction, string]>
        ).map(([action, labelKey]) => (
          <button
            key={action}
            type="button"
            className={tableActionClass}
            style={{
              borderColor: 'var(--border)',
              background: 'var(--bg-base)',
              color: action === 'delete-table' ? 'var(--danger)' : 'var(--text-secondary)',
            }}
            onClick={() => onTableAction(action)}
          >
            {t(labelKey)}
          </button>
        ))}
      </div>
    )}
    </div>
  );
}
