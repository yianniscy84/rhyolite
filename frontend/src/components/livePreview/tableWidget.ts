import { RangeSetBuilder } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import i18n from '../../i18n';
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
} from '../../utils/markdownTable';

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
