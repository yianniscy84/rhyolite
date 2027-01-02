import { RangeSetBuilder, StateField } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import i18n from '../i18n';
import { parseFrontmatter } from '../utils/frontmatter';
import { isExternalUrl, joinVaultPath, safeDecodeURIComponent } from '../utils/markdown';
import {
  addColumn,
  addRow,
  deleteColumn,
  deleteRow,
  findTableAtStart,
  findTablesInLines,
  isColumnSorted,
  moveColumn,
  moveRow,
  serializeTable,
  setColumnAlignment,
  setTableCell,
  sortTable,
  type MarkdownTable,
} from '../utils/markdownTable';

class CheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly pos: number,
  ) {
    super();
  }

  eq(other: CheckboxWidget): boolean {
    return other.checked === this.checked && other.pos === this.pos;
  }

  toDOM(view: EditorView): HTMLElement {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = this.checked;
    input.className = 'cm-lp-checkbox';
    input.setAttribute('aria-label', this.checked ? 'Mark incomplete' : 'Mark complete');
    input.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });
    input.addEventListener('change', () => {
      const nextChar = input.checked ? 'x' : ' ';
      const docText = view.state.doc.sliceString(this.pos, this.pos + 3);
      if (docText.startsWith('[') && docText.endsWith(']')) {
        view.dispatch({
          changes: { from: this.pos + 1, to: this.pos + 2, insert: nextChar },
        });
      }
    });
    return input;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

class HrWidget extends WidgetType {
  eq(): boolean {
    return true;
  }

  toDOM(): HTMLElement {
    const hr = document.createElement('div');
    hr.className = 'cm-lp-hr';
    return hr;
  }
}

class ImageWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly alt: string,
    readonly from: number,
    readonly to: number,
    readonly width?: string,
    readonly isWikilinkEmbed = false,
  ) {
    super();
  }

  eq(other: ImageWidget): boolean {
    return (
      other.src === this.src &&
      other.alt === this.alt &&
      other.width === this.width &&
      other.from === this.from &&
      other.to === this.to &&
      other.isWikilinkEmbed === this.isWikilinkEmbed
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'cm-lp-image-wrap';
    const img = document.createElement('img');
    img.src = this.src;
    img.alt = this.alt;
    img.loading = 'lazy';
    img.className = 'cm-lp-image';
    if (this.width) img.style.maxWidth = `${this.width}px`;
    wrap.appendChild(img);

    if (!view.state.readOnly) {
      const actions = document.createElement('div');
      actions.className = 'cm-lp-image-actions';

      const stop = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
      };

      if (this.isWikilinkEmbed) {
        const presets: Array<{ label: string; value: string | null }> = [
          { label: 'S', value: '320' },
          { label: 'M', value: '560' },
          { label: 'Full', value: null },
        ];
        for (const preset of presets) {
          const isCurrent = (preset.value ?? undefined) === this.width;
          const sizeBtn = document.createElement('button');
          sizeBtn.type = 'button';
          sizeBtn.className = `cm-lp-image-action-btn${isCurrent ? ' is-active' : ''}`;
          sizeBtn.textContent = preset.label;
          sizeBtn.title = preset.value ? `Resize to ${preset.value}px` : 'Reset to full width';
          sizeBtn.addEventListener('mousedown', stop);
          sizeBtn.addEventListener('click', (e) => {
            stop(e);
            const nextEmbed = preset.value
              ? `![[${this.alt}|${preset.value}]]`
              : `![[${this.alt}]]`;
            view.dispatch({
              changes: { from: this.from, to: this.to, insert: nextEmbed },
            });
            view.focus();
          });
          actions.appendChild(sizeBtn);
        }
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cm-lp-image-remove';
      btn.title = 'Remove image from note';
      btn.setAttribute('aria-label', 'Remove image from note');
      btn.textContent = '×';
      btn.addEventListener('mousedown', stop);
      btn.addEventListener('click', (e) => {
        stop(e);
        const doc = view.state.doc;
        const line = doc.lineAt(this.from);
        let delFrom = this.from;
        let delTo = this.to;
        if (line.text.trim() === doc.sliceString(this.from, this.to).trim()) {
          delFrom = line.from;
          delTo = line.number < doc.lines ? line.to + 1 : line.to;
          if (line.number === doc.lines && line.from > 0) {
            delFrom = line.from - 1;
          }
        }
        view.dispatch({ changes: { from: delFrom, to: delTo, insert: '' } });
        view.focus();
      });
      actions.appendChild(btn);
      wrap.appendChild(actions);
    }
    return wrap;
  }

  ignoreEvent(event: Event): boolean {
    const target = event.target as HTMLElement | null;
    return Boolean(target?.closest('.cm-lp-image-actions'));
  }
}

const hideDecoration = Decoration.replace({});
const boldMark = Decoration.mark({ class: 'cm-lp-bold' });
const italicMark = Decoration.mark({ class: 'cm-lp-italic' });
const strikeMark = Decoration.mark({ class: 'cm-lp-strike' });
const codeMark = Decoration.mark({ class: 'cm-lp-code' });
const tagMark = Decoration.mark({ class: 'cm-lp-tag' });
const calloutMark = Decoration.mark({ class: 'cm-lp-callout' });

const codeBlockLineDeco = Decoration.line({ class: 'cm-lp-codeblock' });
const codeBlockStartDeco = Decoration.line({ class: 'cm-lp-codeblock cm-lp-codeblock-start' });
const codeBlockEndDeco = Decoration.line({ class: 'cm-lp-codeblock cm-lp-codeblock-end' });

function headingLineDeco(level: number): Decoration {
  return Decoration.line({ class: `cm-lp-h${level}` });
}

export function buildTableDecorations(
  doc: EditorView['state']['doc'],
  readOnly = false,
): DecorationSet {
  const blocks = findTablesInLines(doc.toString().split('\n'));
  const builder = new RangeSetBuilder<Decoration>();
  for (const block of blocks) {
    const from = doc.line(block.startLine + 1).from;
    const to = doc.line(block.endLine + 1).to;
    builder.add(
      from,
      to,
      Decoration.replace({
        widget: new TableWidget(block.table, block.startLine, from, to, readOnly),
        block: true,
      }),
    );
  }
  return builder.finish();
}

function sameTableShape(a: MarkdownTable, b: MarkdownTable): boolean {
  return (
    a.headers.length === b.headers.length &&
    a.rows.length === b.rows.length &&
    a.alignments.length === b.alignments.length
  );
}

const tableSortState = new WeakMap<
  EditorView,
  Map<number, { col: number; direction: 'asc' | 'desc' }>
>();

// Tracks tables currently receiving raw keystrokes so eq() can preserve input focus
// without swallowing rebuilds from toolbar actions, sorting, or alignment changes.
const tableTypingState = new WeakMap<EditorView, Set<number>>();

function markTableTyping(view: EditorView, startLine: number): void {
  let set = tableTypingState.get(view);
  if (!set) {
    set = new Set();
    tableTypingState.set(view, set);
  }
  set.add(startLine);
}

function consumeTableTyping(view: EditorView, startLine: number): boolean {
  const set = tableTypingState.get(view);
  if (!set?.has(startLine)) return false;
  set.delete(startLine);
  return true;
}

function getTableSort(
  view: EditorView,
  startLine: number,
): { col: number; direction: 'asc' | 'desc' } | undefined {
  return tableSortState.get(view)?.get(startLine);
}

function setTableSort(
  view: EditorView,
  startLine: number,
  state: { col: number; direction: 'asc' | 'desc' } | null,
): void {
  let map = tableSortState.get(view);
  if (!state) {
    map?.delete(startLine);
    return;
  }
  if (!map) {
    map = new Map();
    tableSortState.set(view, map);
  }
  map.set(startLine, state);
}

class TableWidget extends WidgetType {
  shell: HTMLElement | null = null;
  view: EditorView | null = null;

  constructor(
    readonly table: MarkdownTable,
    readonly startLine: number,
    readonly from: number,
    readonly to: number,
    readonly readOnly: boolean,
  ) {
    super();
  }

  eq(other: TableWidget): boolean {
    const view = this.view ?? other.view;
    const activeShell = this.shell ?? other.shell;
    if (
      view &&
      activeShell &&
      activeShell.contains(document.activeElement) &&
      other.startLine === this.startLine &&
      other.readOnly === this.readOnly &&
      sameTableShape(other.table, this.table) &&
      JSON.stringify(other.table.alignments) === JSON.stringify(this.table.alignments) &&
      consumeTableTyping(view, this.startLine)
    ) {
      // Keep the live input focused while cell text is updated beneath it.
      return true;
    }
    return (
      this.from === other.from &&
      this.to === other.to &&
      this.readOnly === other.readOnly &&
      JSON.stringify(this.table) === JSON.stringify(other.table)
    );
  }

  ignoreEvent(): boolean {
    return true;
  }

  toDOM(view: EditorView): HTMLElement {
    const shell = document.createElement('div');
    shell.className = 'cm-lp-table-shell group';
    shell.dataset.start = String(this.startLine);
    shell.contentEditable = 'false';
    this.shell = shell;
    this.view = view;

    const currentBlock = () => {
      const lines = view.state.doc.toString().split('\n');
      return findTableAtStart(lines, this.startLine);
    };

    const focusCellDom = (row: number, col: number, selectAll = true) => {
      window.setTimeout(() => {
        const root = view.dom.querySelector<HTMLElement>(
          `.cm-lp-table-shell[data-start="${this.startLine}"]`,
        );
        const input = root?.querySelector<HTMLInputElement>(
          `input[data-table-row="${row}"][data-table-col="${col}"]`,
        );
        if (input) {
          input.focus();
          if (selectAll) input.select();
        }
      }, 0);
    };

    const dispatchTable = (next: MarkdownTable, focus?: { row: number; col: number }, isTyping = false) => {
      const block = currentBlock();
      if (!block) return;
      const doc = view.state.doc;
      const from = doc.line(block.startLine + 1).from;
      const to = doc.line(block.endLine + 1).to;
      const replacement = serializeTable(next, true);
      if (doc.sliceString(from, to) === replacement) return;
      if (isTyping) markTableTyping(view, block.startLine);
      view.dispatch({ changes: { from, to, insert: replacement } });
      if (focus) focusCellDom(focus.row, focus.col);
    };

    const deleteTable = () => {
      const block = currentBlock();
      if (!block) return;
      const doc = view.state.doc;
      let from = doc.line(block.startLine + 1).from;
      let to = doc.line(block.endLine + 1).to;
      if (block.endLine + 1 < doc.lines) {
        to += 1;
      } else if (block.startLine > 0) {
        from -= 1;
      }
      view.dispatch({ changes: { from, to, insert: '' } });
      view.focus();
    };

    const active = { row: this.table.rows.length > 0 ? 1 : 0, col: 0 };

    const svgIcon = (paths: string) =>
      `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

    const ICONS = {
      rowAbove: svgIcon('<path d="M5 12h14"/><path d="M12 5v14"/><path d="M5 5h14" opacity="0.45"/>'),
      rowBelow: svgIcon('<path d="M5 12h14"/><path d="M12 5v14"/><path d="M5 19h14" opacity="0.45"/>'),
      rowUp: svgIcon('<path d="m18 15-6-6-6 6"/>'),
      rowDown: svgIcon('<path d="m6 9 6 6 6-6"/>'),
      deleteRow: svgIcon('<rect x="3" y="9" width="18" height="6" rx="1"/><path d="M10 12h4"/>'),
      colLeft: svgIcon('<path d="M5 5v14" opacity="0.45"/><path d="M12 5v14"/><path d="M9 12h10"/>'),
      colRight: svgIcon('<path d="M19 5v14" opacity="0.45"/><path d="M12 5v14"/><path d="M5 12h10"/>'),
      colMoveLeft: svgIcon('<path d="m15 18-6-6 6-6"/>'),
      colMoveRight: svgIcon('<path d="m9 18 6-6-6-6"/>'),
      deleteCol: svgIcon('<rect x="9" y="3" width="6" height="18" rx="1"/><path d="M12 10v4"/>'),
      alignLeft: svgIcon('<path d="M17 10H3"/><path d="M21 6H3"/><path d="M21 14H3"/><path d="M17 18H3"/>'),
      alignCenter: svgIcon('<path d="M17 10H7"/><path d="M21 6H3"/><path d="M21 14H3"/><path d="M17 18H7"/>'),
      alignRight: svgIcon('<path d="M21 10H7"/><path d="M21 6H3"/><path d="M21 14H3"/><path d="M21 18H7"/>'),
      format: svgIcon('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M12 3v18"/>'),
      deleteTable: svgIcon('<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'),
    };

    const controlRefs: {
      deleteRow?: HTMLButtonElement;
      rowUp?: HTMLButtonElement;
      rowDown?: HTMLButtonElement;
      deleteCol?: HTMLButtonElement;
      colLeft?: HTMLButtonElement;
      colRight?: HTMLButtonElement;
      alignLeft?: HTMLButtonElement;
      alignCenter?: HTMLButtonElement;
      alignRight?: HTMLButtonElement;
    } = {};

    const syncControlStates = () => {
      const table = currentBlock()?.table ?? this.table;
      const inBody = active.row >= 1;
      const dataIdx = active.row - 1;
      if (controlRefs.deleteRow) controlRefs.deleteRow.disabled = !inBody;
      if (controlRefs.rowUp) controlRefs.rowUp.disabled = !inBody || dataIdx <= 0;
      if (controlRefs.rowDown) {
        controlRefs.rowDown.disabled = !inBody || dataIdx >= table.rows.length - 1;
      }
      if (controlRefs.deleteCol) controlRefs.deleteCol.disabled = table.headers.length <= 1;
      if (controlRefs.colLeft) controlRefs.colLeft.disabled = active.col <= 0;
      if (controlRefs.colRight) {
        controlRefs.colRight.disabled = active.col >= table.headers.length - 1;
      }
      const align = table.alignments[active.col] ?? 'left';
      const resolvedAlign = align === 'default' ? 'left' : align;
      if (controlRefs.alignLeft) {
        controlRefs.alignLeft.setAttribute('aria-pressed', String(resolvedAlign === 'left'));
      }
      if (controlRefs.alignCenter) {
        controlRefs.alignCenter.setAttribute('aria-pressed', String(resolvedAlign === 'center'));
      }
      if (controlRefs.alignRight) {
        controlRefs.alignRight.setAttribute('aria-pressed', String(resolvedAlign === 'right'));
      }
    };

    const buildControls = () => {
      const bar = document.createElement('div');
      bar.className = 'cm-lp-table-controls';
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', i18n.t('tableEditor.label'));

      const addDivider = () => {
        const div = document.createElement('span');
        div.className = 'cm-lp-table-divider';
        div.setAttribute('aria-hidden', 'true');
        bar.appendChild(div);
      };

      const addBtn = (
        iconHtml: string,
        title: string,
        onClick: () => void,
        extraClass = '',
      ) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `cm-lp-table-btn${extraClass ? ` ${extraClass}` : ''}`;
        btn.innerHTML = iconHtml;
        btn.title = title;
        btn.setAttribute('aria-label', title);
        btn.addEventListener('mousedown', (e) => e.preventDefault());
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          onClick();
        });
        bar.appendChild(btn);
        return btn;
      };

      // Row actions
      addBtn(ICONS.rowAbove, i18n.t('tableEditor.addRowAbove'), () => {
        const block = currentBlock();
        if (!block) return;
        const insertAt = active.row <= 1 ? 0 : active.row - 1;
        dispatchTable(addRow(block.table, insertAt), { row: insertAt + 1, col: active.col });
      });
      addBtn(ICONS.rowBelow, i18n.t('tableEditor.addRowBelow'), () => {
        const block = currentBlock();
        if (!block) return;
        const insertAt = active.row === 0 ? 0 : active.row;
        dispatchTable(addRow(block.table, insertAt), { row: insertAt + 1, col: active.col });
      });
      controlRefs.rowUp = addBtn(ICONS.rowUp, i18n.t('tableEditor.moveRowUp'), () => {
        const block = currentBlock();
        if (!block || active.row < 1) return;
        const dataIndex = active.row - 1;
        if (dataIndex <= 0) return;
        dispatchTable(moveRow(block.table, dataIndex, dataIndex - 1), {
          row: active.row - 1,
          col: active.col,
        });
      });
      controlRefs.rowDown = addBtn(ICONS.rowDown, i18n.t('tableEditor.moveRowDown'), () => {
        const block = currentBlock();
        if (!block || active.row < 1) return;
        const dataIndex = active.row - 1;
        if (dataIndex >= block.table.rows.length - 1) return;
        dispatchTable(moveRow(block.table, dataIndex, dataIndex + 1), {
          row: active.row + 1,
          col: active.col,
        });
      });
      controlRefs.deleteRow = addBtn(
        ICONS.deleteRow,
        i18n.t('tableEditor.deleteRow'),
        () => {
          const block = currentBlock();
          if (!block || active.row < 1) return;
          const dataIndex = active.row - 1;
          const nextRow = Math.min(active.row, Math.max(1, block.table.rows.length - 1));
          dispatchTable(deleteRow(block.table, dataIndex), { row: nextRow, col: active.col });
        },
        'cm-lp-table-btn-danger',
      );

      addDivider();

      // Column actions
      addBtn(ICONS.colLeft, i18n.t('tableEditor.addColumnLeft'), () => {
        const block = currentBlock();
        if (!block) return;
        dispatchTable(addColumn(block.table, active.col), {
          row: active.row,
          col: active.col,
        });
      });
      addBtn(ICONS.colRight, i18n.t('tableEditor.addColumnRight'), () => {
        const block = currentBlock();
        if (!block) return;
        dispatchTable(addColumn(block.table, active.col + 1), {
          row: active.row,
          col: active.col + 1,
        });
      });
      controlRefs.colLeft = addBtn(ICONS.colMoveLeft, i18n.t('tableEditor.moveColumnLeft'), () => {
        const block = currentBlock();
        if (!block || active.col <= 0) return;
        dispatchTable(moveColumn(block.table, active.col, active.col - 1), {
          row: active.row,
          col: active.col - 1,
        });
      });
      controlRefs.colRight = addBtn(
        ICONS.colMoveRight,
        i18n.t('tableEditor.moveColumnRight'),
        () => {
          const block = currentBlock();
          if (!block || active.col >= block.table.headers.length - 1) return;
          dispatchTable(moveColumn(block.table, active.col, active.col + 1), {
            row: active.row,
            col: active.col + 1,
          });
        },
      );
      controlRefs.deleteCol = addBtn(
        ICONS.deleteCol,
        i18n.t('tableEditor.deleteColumn'),
        () => {
          const block = currentBlock();
          if (!block) return;
          dispatchTable(deleteColumn(block.table, active.col), {
            row: active.row,
            col: Math.max(0, active.col - 1),
          });
        },
        'cm-lp-table-btn-danger',
      );

      addDivider();

      // Alignment actions
      controlRefs.alignLeft = addBtn(ICONS.alignLeft, i18n.t('tableEditor.alignColumnLeft'), () => {
        const block = currentBlock();
        if (!block) return;
        dispatchTable(setColumnAlignment(block.table, active.col, 'left'), {
          row: active.row,
          col: active.col,
        });
      });
      controlRefs.alignCenter = addBtn(
        ICONS.alignCenter,
        i18n.t('tableEditor.alignColumnCenter'),
        () => {
          const block = currentBlock();
          if (!block) return;
          dispatchTable(setColumnAlignment(block.table, active.col, 'center'), {
            row: active.row,
            col: active.col,
          });
        },
      );
      controlRefs.alignRight = addBtn(
        ICONS.alignRight,
        i18n.t('tableEditor.alignColumnRight'),
        () => {
          const block = currentBlock();
          if (!block) return;
          dispatchTable(setColumnAlignment(block.table, active.col, 'right'), {
            row: active.row,
            col: active.col,
          });
        },
      );

      addDivider();

      // Table actions
      addBtn(ICONS.format, i18n.t('tableEditor.formatTable'), () => {
        const block = currentBlock();
        if (!block) return;
        dispatchTable(block.table, { row: active.row, col: active.col });
      });
      addBtn(ICONS.deleteTable, i18n.t('tableEditor.deleteTable'), deleteTable, 'cm-lp-table-btn-danger');

      syncControlStates();
      return bar;
    };

    if (!this.readOnly) {
      shell.appendChild(buildControls());
    }

    const wrap = document.createElement('div');
    wrap.className = 'cm-lp-table-wrap';
    const tableEl = document.createElement('table');
    tableEl.className = 'cm-lp-table';

    const makeCell = (row: number, col: number, value: string, tag: 'th' | 'td') => {
      const cell = document.createElement(tag);
      const colAlign = this.table.alignments[col] ?? 'default';
      const cssAlign = colAlign === 'default' ? 'left' : colAlign;
      cell.style.textAlign = cssAlign;

      if (this.readOnly) {
        const span = document.createElement('span');
        span.textContent = value;
        cell.appendChild(span);
        return cell;
      }
      const input = document.createElement('input');
      input.type = 'text';
      input.value = value;
      input.dataset.tableRow = String(row);
      input.dataset.tableCol = String(col);
      input.className = 'cm-lp-table-input';
      input.style.textAlign = cssAlign;
      input.addEventListener('focus', () => {
        active.row = row;
        active.col = col;
        syncControlStates();
      });
      input.addEventListener('input', () => {
        const block = currentBlock();
        if (!block) return;
        const current = block.table;
        const existing = row === 0 ? current.headers[col] : current.rows[row - 1]?.[col];
        if (existing === input.value) return;
        setTableSort(view, this.startLine, null);
        dispatchTable(setTableCell(current, row, col, input.value), undefined, true);
      });
      input.addEventListener('keydown', (event) => {
        const block = currentBlock();
        if (!block) return;
        const rowCount = block.table.rows.length + 1;
        const colCount = block.table.headers.length;
        if (event.key === 'Escape') {
          event.preventDefault();
          input.blur();
          view.focus();
          return;
        }
        if (event.key === 'Tab') {
          event.preventDefault();
          const order: Array<{ row: number; col: number }> = [];
          for (let r = 0; r < rowCount; r += 1) {
            for (let c = 0; c < colCount; c += 1) order.push({ row: r, col: c });
          }
          const idx = order.findIndex((item) => item.row === row && item.col === col);
          if (event.shiftKey) {
            if (idx > 0) {
              const target = order[idx - 1];
              focusCellDom(target.row, target.col, true);
            }
          } else if (idx >= 0 && idx < order.length - 1) {
            const target = order[idx + 1];
            focusCellDom(target.row, target.col, true);
          } else {
            const insertAt = block.table.rows.length;
            dispatchTable(addRow(block.table, insertAt), {
              row: insertAt + 1,
              col: 0,
            });
          }
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          const insertAt = row === 0 ? 0 : row;
          dispatchTable(addRow(block.table, insertAt), { row: insertAt + 1, col });
        }
      });

      if (tag === 'th') {
        const inner = document.createElement('div');
        inner.className = 'cm-lp-table-th-inner';
        inner.appendChild(input);

        const sortBtn = document.createElement('button');
        sortBtn.type = 'button';
        sortBtn.className = 'cm-lp-table-sort';
        const activeSort = getTableSort(view, this.startLine);
        const isSortedHere = activeSort?.col === col && this.table.rows.length > 1;
        sortBtn.textContent = isSortedHere ? (activeSort.direction === 'asc' ? '↑' : '↓') : '↕';
        if (isSortedHere) sortBtn.dataset.sorted = activeSort.direction;
        sortBtn.title = i18n.t('tableEditor.sortColumn');
        sortBtn.setAttribute('aria-label', i18n.t('tableEditor.sortColumnAria', { column: value }));
        sortBtn.addEventListener('mousedown', (e) => e.preventDefault());
        sortBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const latest = currentBlock();
          if (!latest) return;
          const prev = getTableSort(view, this.startLine);
          const direction =
            prev?.col === col
              ? prev.direction === 'asc'
                ? 'desc'
                : 'asc'
              : isColumnSorted(latest.table.rows, col, 'asc') && latest.table.rows.length > 1
                ? 'desc'
                : 'asc';
          setTableSort(view, this.startLine, { col, direction });
          dispatchTable(sortTable(latest.table, col, direction), {
            row: active.row,
            col,
          });
        });
        inner.appendChild(sortBtn);
        cell.appendChild(inner);
      } else {
        cell.appendChild(input);
      }
      return cell;
    };

    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    this.table.headers.forEach((header, col) => {
      headRow.appendChild(makeCell(0, col, header, 'th'));
    });
    thead.appendChild(headRow);
    tableEl.appendChild(thead);

    const tbody = document.createElement('tbody');
    this.table.rows.forEach((row, rowIdx) => {
      const tr = document.createElement('tr');
      row.forEach((cellValue, col) => {
        tr.appendChild(makeCell(rowIdx + 1, col, cellValue, 'td'));
      });
      tbody.appendChild(tr);
    });
    tableEl.appendChild(tbody);
    wrap.appendChild(tableEl);
    shell.appendChild(wrap);
    return shell;
  }
}

function getActiveLines(view: EditorView): Set<number> {
  const active = new Set<number>();
  for (const range of view.state.selection.ranges) {
    const startLine = view.state.doc.lineAt(range.from).number;
    const endLine = view.state.doc.lineAt(range.to).number;
    for (let ln = startLine; ln <= endLine; ln += 1) {
      active.add(ln);
    }
  }
  return active;
}

let droppedDecorations = 0;

/** Count of decorations skipped in the most recent buildDecorations() pass. */
export function getDroppedDecorationCount(): number {
  return droppedDecorations;
}

export function buildDecorations(view: EditorView, noteFolder = ''): DecorationSet {
  droppedDecorations = 0;
  const builder = new RangeSetBuilder<Decoration>();
  const doc = view.state.doc;
  const activeLines = getActiveLines(view);
  const tableBlocks = findTablesInLines(doc.toString().split('\n'));
  const tableByStartLine = new Map(tableBlocks.map((block) => [block.startLine + 1, block]));
  let tableEndLine = 0;

  // Detect YAML frontmatter range at top of document
  let frontmatterEndLine = 0;
  if (doc.lines >= 2 && doc.line(1).text.trim() === '---') {
    for (let ln = 2; ln <= Math.min(doc.lines, 500); ln += 1) {
      if (doc.line(ln).text.trim() === '---') {
        frontmatterEndLine = ln;
        break;
      }
    }
  }

  const collected: Array<{ from: number; to: number; deco: Decoration }> = [];
  const push = (from: number, to: number, deco: Decoration) => {
    collected.push({ from, to, deco });
  };

  let fenceMarker: string | null = null;

  for (let ln = 1; ln <= doc.lines; ln += 1) {
    const line = doc.line(ln);
    const text = line.text;

    if (ln <= frontmatterEndLine) continue;
    if (ln <= tableEndLine) continue;
    const tableBlock = tableByStartLine.get(ln);
    if (tableBlock) {
      tableEndLine = tableBlock.endLine + 1;
      continue;
    }

    // Fences close only on the same marker character with at least the
    // opening length, so a ```` fence may contain ``` lines (and vice versa).
    const fenceMatch = text.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!fenceMarker) {
        fenceMarker = marker;
        push(line.from, line.from, codeBlockStartDeco);
      } else if (
        marker[0] === fenceMarker[0] &&
        marker.length >= fenceMarker.length &&
        text.trim() === marker
      ) {
        fenceMarker = null;
        push(line.from, line.from, codeBlockEndDeco);
      } else if (fenceMarker) {
        push(line.from, line.from, codeBlockLineDeco);
      }
      continue;
    }
    if (fenceMarker) {
      push(line.from, line.from, codeBlockLineDeco);
      continue;
    }

    const isActive = activeLines.has(ln);

    // Headings (always apply size class; hide # prefix when line is inactive)
    const headingMatch = text.match(/^(#{1,6})\s+/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      push(line.from, line.from, headingLineDeco(level));
      if (!isActive) {
        push(line.from, line.from + headingMatch[0].length, hideDecoration);
      }
    }

    if (isActive) continue;

    // Horizontal rule
    if (/^\s{0,3}(?:---|\*\*\*|___)\s*$/.test(text)) {
      push(line.from, line.to, Decoration.replace({ widget: new HrWidget() }));
      continue;
    }

    // Task checkbox: - [ ] or - [x]
    const taskMatch = text.match(/^(\s*[-*+]\s+)(\[([ xX])\])/);
    if (taskMatch) {
      const prefixLen = taskMatch[1].length;
      const bracketStart = line.from + prefixLen;
      const bracketEnd = bracketStart + 3;
      const checked = taskMatch[3].toLowerCase() === 'x';
      push(
        line.from + taskMatch[0].length - taskMatch[0].trimStart().length,
        bracketEnd,
        Decoration.replace({ widget: new CheckboxWidget(checked, bracketStart) }),
      );
    }

    // Track inline code spans so we don't decorate inside them
    const codeSpans: Array<[number, number]> = [];
    const inlineCodeRe = /`([^`\n]+)`/g;
    let cm: RegExpExecArray | null;
    while ((cm = inlineCodeRe.exec(text)) !== null) {
      const start = line.from + cm.index;
      const end = start + cm[0].length;
      codeSpans.push([start, end]);
      push(start, start + 1, hideDecoration);
      push(start + 1, end - 1, codeMark);
      push(end - 1, end, hideDecoration);
    }

    const insideCode = (pos: number) =>
      codeSpans.some(([s, e]) => pos >= s && pos < e);

    // Obsidian image embeds: ![[photo.jpg]] or ![[photo.jpg|400]]
    const embedImgRe = /!\[\[([^[\]\n]+)\]\]/g;
    let em: RegExpExecArray | null;
    while ((em = embedImgRe.exec(text)) !== null) {
      const start = line.from + em.index;
      if (insideCode(start)) continue;
      const end = start + em[0].length;
      const parts = em[1].split('|');
      const filePath = parts[0].trim();
      const sizeMatch = parts[1]?.trim().match(/^(\d+)(?:x(\d+))?$/);
      const width = sizeMatch ? sizeMatch[1] : undefined;
      if (/\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(filePath)) {
        const resolvedPath = filePath.startsWith('.')
          ? joinVaultPath(noteFolder, safeDecodeURIComponent(filePath))
          : filePath;
        const src = `/api/attachment?path=${encodeURIComponent(resolvedPath)}`;
        push(
          start,
          end,
          Decoration.replace({ widget: new ImageWidget(src, filePath, start, end, width, true) }),
        );
      }
    }

    // Standard Markdown images: ![alt](path)
    const mdImgRe = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
    let mm: RegExpExecArray | null;
    while ((mm = mdImgRe.exec(text)) !== null) {
      const start = line.from + mm.index;
      if (insideCode(start)) continue;
      const end = start + mm[0].length;
      const alt = mm[1];
      const rawUrl = mm[2].trim();
      const src = isExternalUrl(rawUrl)
        ? rawUrl
        : `/api/attachment?path=${encodeURIComponent(
            joinVaultPath(noteFolder, safeDecodeURIComponent(rawUrl)),
          )}`;
      push(start, end, Decoration.replace({ widget: new ImageWidget(src, alt, start, end) }));
    }

    // Wikilinks: [[Target]] or [[Target|Alias]]
    const wikiRe = /(?<!!)\[\[([^[\]\n]+)\]\]/g;
    let wm: RegExpExecArray | null;
    while ((wm = wikiRe.exec(text)) !== null) {
      const start = line.from + wm.index;
      if (insideCode(start)) continue;
      const end = start + wm[0].length;
      const inner = wm[1];
      const pipeIdx = inner.indexOf('|');
      const target = (pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner).split('#', 1)[0].trim();

      const labelStart = pipeIdx >= 0 ? start + 2 + pipeIdx + 1 : start + 2;
      const labelEnd = end - 2;

      push(start, labelStart, hideDecoration);
      push(
        labelStart,
        labelEnd,
        Decoration.mark({
          class: 'cm-lp-wikilink',
          attributes: { 'data-wikilink': target },
        }),
      );
      push(labelEnd, end, hideDecoration);
    }

    // Standard Markdown links: [label](url) — show the label, hide the syntax.
    const mdLinkRe = /(?<!!)\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
    let lm: RegExpExecArray | null;
    while ((lm = mdLinkRe.exec(text)) !== null) {
      const start = line.from + lm.index;
      if (insideCode(start)) continue;
      const end = start + lm[0].length;
      const labelStart = start + 1;
      const labelEnd = labelStart + lm[1].length;
      push(start, labelStart, hideDecoration);
      push(
        labelStart,
        labelEnd,
        Decoration.mark({
          class: 'cm-lp-link',
          attributes: { title: lm[2] },
        }),
      );
      push(labelEnd, end, hideDecoration);
    }

    // Obsidian callout marker line: > [!note] Title
    if (/^\s*>\s*\[![A-Za-z][A-Za-z0-9_-]*\]/.test(text)) {
      push(line.from, line.to, calloutMark);
    }

    // Bold: **text**
    const boldRe = /\*\*([^*\n]+?)\*\*/g;
    let bm: RegExpExecArray | null;
    while ((bm = boldRe.exec(text)) !== null) {
      const start = line.from + bm.index;
      if (insideCode(start)) continue;
      const end = start + bm[0].length;
      push(start, start + 2, hideDecoration);
      push(start + 2, end - 2, boldMark);
      push(end - 2, end, hideDecoration);
    }

    // Strikethrough: ~~text~~
    const strikeRe = /~~([^~\n]+?)~~/g;
    let sm: RegExpExecArray | null;
    while ((sm = strikeRe.exec(text)) !== null) {
      const start = line.from + sm.index;
      if (insideCode(start)) continue;
      const end = start + sm[0].length;
      push(start, start + 2, hideDecoration);
      push(start + 2, end - 2, strikeMark);
      push(end - 2, end, hideDecoration);
    }

    // Italic: *text* (single asterisk, not **)
    const italicRe = /(?<!\*)\*([^*\n]+?)\*(?!\*)/g;
    let im: RegExpExecArray | null;
    while ((im = italicRe.exec(text)) !== null) {
      const start = line.from + im.index;
      if (insideCode(start)) continue;
      const end = start + im[0].length;
      push(start, start + 1, hideDecoration);
      push(start + 1, end - 1, italicMark);
      push(end - 1, end, hideDecoration);
    }

    // Bold/italic with underscores: __text__ / _text_ (not inside words like snake_case)
    const boldUnderscoreRe = /__([^_\n]+?)__/g;
    let bum: RegExpExecArray | null;
    while ((bum = boldUnderscoreRe.exec(text)) !== null) {
      const start = line.from + bum.index;
      if (insideCode(start)) continue;
      const end = start + bum[0].length;
      push(start, start + 2, hideDecoration);
      push(start + 2, end - 2, boldMark);
      push(end - 2, end, hideDecoration);
    }

    const italicUnderscoreRe = /(?<![A-Za-z0-9_])_([^_\n]+?)_(?![A-Za-z0-9_])/g;
    let ium: RegExpExecArray | null;
    while ((ium = italicUnderscoreRe.exec(text)) !== null) {
      const start = line.from + ium.index;
      if (insideCode(start)) continue;
      const end = start + ium[0].length;
      push(start, start + 1, hideDecoration);
      push(start + 1, end - 1, italicMark);
      push(end - 1, end, hideDecoration);
    }

    // Inline #tags
    const tagRe = /(?:^|[\s(])(#[A-Za-z][A-Za-z0-9_/-]*)/g;
    let tm: RegExpExecArray | null;
    while ((tm = tagRe.exec(text)) !== null) {
      const tagStr = tm[1];
      const offset = tm[0].length - tagStr.length;
      const start = line.from + tm.index + offset;
      if (insideCode(start)) continue;
      push(start, start + tagStr.length, tagMark);
    }
  }

  // Sort decorations as required by RangeSetBuilder
  collected.sort((a, b) => {
    if (a.from !== b.from) return a.from - b.from;
    const aSide = a.deco.startSide;
    const bSide = b.deco.startSide;
    if (aSide !== bSide) return aSide - bSide;
    return a.to - b.to;
  });

  // Skip overlapping replace ranges gracefully
  let lastEnd = -1;
  for (const item of collected) {
    if (item.deco.spec.replace !== undefined || (item.from !== item.to && !item.deco.spec.class)) {
      if (item.from < lastEnd) continue;
      lastEnd = item.to;
    }
    try {
      builder.add(item.from, item.to, item.deco);
    } catch (error) {
      // Nested markdown can produce overlapping decorations. Skip the unsafe
      // range, but keep a count and report it in development builds.
      droppedDecorations += 1;
      if (import.meta.env.DEV) {
        console.warn('Live Preview skipped a decoration', item.from, item.to, error);
      }
    }
  }

  return builder.finish();
}

class FrontmatterWidget extends WidgetType {
  constructor(
    readonly data: Record<string, unknown>,
    readonly rawEnd: number,
  ) {
    super();
  }

  eq(other: FrontmatterWidget): boolean {
    return (
      this.rawEnd === other.rawEnd &&
      JSON.stringify(this.data) === JSON.stringify(other.data)
    );
  }

  ignoreEvent(): boolean {
    return true;
  }

  toDOM(view: EditorView): HTMLElement {
    const entries = Object.entries(this.data);
    const card = document.createElement('div');
    card.className = 'cm-fm-card';

    let collapsed = false;
    try {
      collapsed = localStorage.getItem('rhyolite_properties_collapsed') === 'true';
    } catch {
      collapsed = false;
    }

    const header = document.createElement('div');
    header.className = 'cm-fm-header';

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'cm-fm-toggle';
    toggle.setAttribute('aria-expanded', String(!collapsed));

    const chevron = document.createElement('span');
    chevron.className = 'cm-fm-chevron';
    chevron.textContent = collapsed ? '›' : '⌄';

    const title = document.createElement('span');
    title.textContent = i18n.t('livePreview.propertiesCount', { count: entries.length });

    toggle.append(chevron, title);

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'cm-fm-edit';
    editBtn.textContent = i18n.t('livePreview.editYaml');
    editBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      view.dispatch({
        selection: { anchor: Math.min(4, this.rawEnd) },
        scrollIntoView: true,
      });
      view.focus();
    });

    header.append(toggle, editBtn);
    card.appendChild(header);

    const body = document.createElement('div');
    body.className = 'cm-fm-body';
    if (collapsed) body.style.display = 'none';

    for (const [key, value] of entries) {
      const row = document.createElement('div');
      row.className = 'cm-fm-row';

      const k = document.createElement('span');
      k.className = 'cm-fm-key';
      k.textContent = key;

      const v = document.createElement('div');
      v.className = 'cm-fm-val';

      if (Array.isArray(value)) {
        for (const item of value) {
          const chip = document.createElement('span');
          chip.className = 'cm-fm-chip';
          chip.textContent = String(item);
          v.appendChild(chip);
        }
      } else if (typeof value === 'boolean') {
        const badge = document.createElement('span');
        badge.className = 'cm-fm-chip';
        badge.textContent = value ? 'true' : 'false';
        v.appendChild(badge);
      } else if (value === null || value === undefined || value === '') {
        const empty = document.createElement('span');
        empty.className = 'cm-fm-empty';
        empty.textContent = 'empty';
        v.appendChild(empty);
      } else {
        v.textContent = String(value);
      }

      row.append(k, v);
      body.appendChild(row);
    }

    toggle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      collapsed = !collapsed;
      body.style.display = collapsed ? 'none' : '';
      chevron.textContent = collapsed ? '›' : '⌄';
      toggle.setAttribute('aria-expanded', String(!collapsed));
      try {
        localStorage.setItem('rhyolite_properties_collapsed', String(collapsed));
      } catch {
        // ignore storage errors
      }
    });

    card.appendChild(body);
    return card;
  }
}

function findFrontmatterRange(doc: { lines: number; line: (n: number) => { text: string; to: number } }): number {
  if (doc.lines < 2 || doc.line(1).text.trim() !== '---') return 0;
  for (let ln = 2; ln <= doc.lines; ln++) {
    if (doc.line(ln).text.trim() === '---') return doc.line(ln).to;
  }
  return 0;
}

function buildFrontmatterDecorations(
  state: { doc: { lines: number; line: (n: number) => { text: string; to: number }; toString: () => string }; selection: { main: { from: number; to: number } } },
): DecorationSet {
  const fmEnd = findFrontmatterRange(state.doc);
  if (fmEnd <= 0) return Decoration.none;
  // Reveal raw YAML while the cursor is explicitly inside the frontmatter block.
  // Position 0 is CodeMirror's default initial cursor on note open, so keep the
  // formatted Properties card visible until the user clicks Edit YAML or moves in.
  const sel = state.selection.main;
  if (sel.from > 0 && sel.from <= fmEnd) return Decoration.none;
  const parsed = parseFrontmatter(state.doc.toString());
  if (!parsed.data || Object.keys(parsed.data).length === 0) return Decoration.none;
  const builder = new RangeSetBuilder<Decoration>();
  builder.add(
    0,
    fmEnd,
    Decoration.replace({
      widget: new FrontmatterWidget(parsed.data, fmEnd),
      block: true,
    }),
  );
  return builder.finish();
}

export function createLivePreviewPlugin(noteFolder = '', readOnly = false) {
  const frontmatterField = StateField.define<DecorationSet>({
    create(state) {
      return buildFrontmatterDecorations(state);
    },
    update(decorations, tr) {
      if (tr.docChanged || tr.selection) {
        return buildFrontmatterDecorations(tr.state);
      }
      return decorations;
    },
    provide: (field) => EditorView.decorations.from(field),
  });
  const tableField = StateField.define<DecorationSet>({
    create(state) {
      return buildTableDecorations(state.doc, readOnly);
    },
    update(decorations, tr) {
      return tr.docChanged ? buildTableDecorations(tr.state.doc, readOnly) : decorations;
    },
    provide: (field) => EditorView.decorations.from(field),
  });
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildDecorations(view, noteFolder);
      }

      update(update: ViewUpdate) {
        if (update.docChanged || update.selectionSet || update.viewportChanged) {
          this.decorations = buildDecorations(update.view, noteFolder);
        }
      }
    },
    {
      decorations: (v) => v.decorations,
    },
  );
  return [frontmatterField, tableField, plugin];
}

export const livePreviewPlugin = createLivePreviewPlugin();
