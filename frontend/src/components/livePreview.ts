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

class TableWidget extends WidgetType {
  shell: HTMLElement | null = null;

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
    if (this.shell?.dataset.forceRebuild === '1') {
      delete this.shell.dataset.forceRebuild;
      return false;
    }
    if (
      this.shell &&
      this.shell.contains(document.activeElement) &&
      other.startLine === this.startLine &&
      other.readOnly === this.readOnly &&
      sameTableShape(other.table, this.table)
    ) {
      // Keep the live input focused while the document is updated beneath it.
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

    const currentBlock = () => {
      const lines = view.state.doc.toString().split('\n');
      return findTableAtStart(lines, this.startLine);
    };

    const focusCellDom = (row: number, col: number) => {
      window.setTimeout(() => {
        const root = view.dom.querySelector<HTMLElement>(
          `.cm-lp-table-shell[data-start="${this.startLine}"]`,
        );
        const input = root?.querySelector<HTMLInputElement>(
          `input[data-table-row="${row}"][data-table-col="${col}"]`,
        );
        if (input) {
          input.focus();
          input.select();
        }
      }, 0);
    };

    const dispatchTable = (next: MarkdownTable, focus?: { row: number; col: number }, force = true) => {
      const block = currentBlock();
      if (!block) return;
      const doc = view.state.doc;
      const from = doc.line(block.startLine + 1).from;
      const to = doc.line(block.endLine + 1).to;
      const replacement = serializeTable(next, true);
      if (doc.sliceString(from, to) === replacement) return;
      if (force) shell.dataset.forceRebuild = '1';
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
      shell.dataset.forceRebuild = '1';
      view.dispatch({ changes: { from, to, insert: '' } });
      view.focus();
    };

    const active = { row: this.table.rows.length > 0 ? 1 : 0, col: 0 };

    const buildControls = () => {
      const bar = document.createElement('div');
      bar.className = 'cm-lp-table-controls';
      const addBtn = (text: string, title: string, onClick: () => void) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cm-lp-table-btn';
        btn.textContent = text;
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

      addBtn('↑+', i18n.t('tableEditor.addRowAbove'), () => {
        const block = currentBlock();
        if (!block) return;
        const insertAt = active.row <= 1 ? 0 : active.row - 1;
        dispatchTable(addRow(block.table, insertAt), { row: insertAt + 1, col: active.col });
      });
      addBtn('↓+', i18n.t('tableEditor.addRowBelow'), () => {
        const block = currentBlock();
        if (!block) return;
        const insertAt = active.row === 0 ? 0 : active.row;
        dispatchTable(addRow(block.table, insertAt), { row: insertAt + 1, col: active.col });
      });
      addBtn('−R', i18n.t('tableEditor.deleteRow'), () => {
        const block = currentBlock();
        if (!block || active.row < 1) return;
        const dataIndex = active.row - 1;
        const nextRow = Math.min(active.row, Math.max(1, block.table.rows.length - 1));
        dispatchTable(deleteRow(block.table, dataIndex), { row: nextRow, col: active.col });
      });
      addBtn('↑R', i18n.t('tableEditor.moveRowUp'), () => {
        const block = currentBlock();
        if (!block || active.row < 1) return;
        const dataIndex = active.row - 1;
        if (dataIndex <= 0) return;
        dispatchTable(moveRow(block.table, dataIndex, dataIndex - 1), {
          row: active.row - 1,
          col: active.col,
        });
      });
      addBtn('↓R', i18n.t('tableEditor.moveRowDown'), () => {
        const block = currentBlock();
        if (!block || active.row < 1) return;
        const dataIndex = active.row - 1;
        if (dataIndex >= block.table.rows.length - 1) return;
        dispatchTable(moveRow(block.table, dataIndex, dataIndex + 1), {
          row: active.row + 1,
          col: active.col,
        });
      });
      addBtn('←+', i18n.t('tableEditor.addColumnLeft'), () => {
        const block = currentBlock();
        if (!block) return;
        dispatchTable(addColumn(block.table, active.col), {
          row: active.row,
          col: active.col,
        });
      });
      addBtn('→+', i18n.t('tableEditor.addColumnRight'), () => {
        const block = currentBlock();
        if (!block) return;
        dispatchTable(addColumn(block.table, active.col + 1), {
          row: active.row,
          col: active.col + 1,
        });
      });
      addBtn('−C', i18n.t('tableEditor.deleteColumn'), () => {
        const block = currentBlock();
        if (!block) return;
        dispatchTable(deleteColumn(block.table, active.col), {
          row: active.row,
          col: Math.max(0, active.col - 1),
        });
      });
      addBtn('←C', i18n.t('tableEditor.moveColumnLeft'), () => {
        const block = currentBlock();
        if (!block || active.col <= 0) return;
        dispatchTable(moveColumn(block.table, active.col, active.col - 1), {
          row: active.row,
          col: active.col - 1,
        });
      });
      addBtn('→C', i18n.t('tableEditor.moveColumnRight'), () => {
        const block = currentBlock();
        if (!block || active.col >= block.table.headers.length - 1) return;
        dispatchTable(moveColumn(block.table, active.col, active.col + 1), {
          row: active.row,
          col: active.col + 1,
        });
      });
      addBtn('L', i18n.t('tableEditor.alignColumnLeft'), () => {
        const block = currentBlock();
        if (!block) return;
        dispatchTable(setColumnAlignment(block.table, active.col, 'left'), {
          row: active.row,
          col: active.col,
        });
      });
      addBtn('C', i18n.t('tableEditor.alignColumnCenter'), () => {
        const block = currentBlock();
        if (!block) return;
        dispatchTable(setColumnAlignment(block.table, active.col, 'center'), {
          row: active.row,
          col: active.col,
        });
      });
      addBtn('R', i18n.t('tableEditor.alignColumnRight'), () => {
        const block = currentBlock();
        if (!block) return;
        dispatchTable(setColumnAlignment(block.table, active.col, 'right'), {
          row: active.row,
          col: active.col,
        });
      });
      addBtn('▦', i18n.t('tableEditor.formatTable'), () => {
        const block = currentBlock();
        if (!block) return;
        dispatchTable(block.table, { row: active.row, col: active.col });
      });
      addBtn('×', i18n.t('tableEditor.deleteTable'), deleteTable);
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
      input.addEventListener('focus', () => {
        active.row = row;
        active.col = col;
        input.select();
      });
      input.addEventListener('input', () => {
        const block = currentBlock();
        if (!block) return;
        const current = block.table;
        const existing = row === 0 ? current.headers[col] : current.rows[row - 1]?.[col];
        if (existing === input.value) return;
        dispatchTable(setTableCell(current, row, col, input.value), undefined, false);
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
              focusCellDom(target.row, target.col);
            }
          } else if (idx >= 0 && idx < order.length - 1) {
            const target = order[idx + 1];
            focusCellDom(target.row, target.col);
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
      cell.appendChild(input);
      if (tag === 'th') {
        const sortBtn = document.createElement('button');
        sortBtn.type = 'button';
        sortBtn.className = 'cm-lp-table-sort';
        const currentAsc = isColumnSorted(this.table.rows, col, 'asc');
        sortBtn.textContent = currentAsc ? '↕' : '↓';
        sortBtn.title = i18n.t('tableEditor.sortColumn');
        sortBtn.setAttribute('aria-label', i18n.t('tableEditor.sortColumnAria', { column: value }));
        sortBtn.addEventListener('mousedown', (e) => e.preventDefault());
        sortBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const latest = currentBlock();
          if (!latest) return;
          const asc = isColumnSorted(latest.table.rows, col, 'asc');
          const direction = asc ? 'desc' : 'asc';
          dispatchTable(sortTable(latest.table, col, direction), {
            row: active.row,
            col,
          });
        });
        cell.appendChild(sortBtn);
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

export function createLivePreviewPlugin(noteFolder = '', readOnly = false) {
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
  return [tableField, plugin];
}

export const livePreviewPlugin = createLivePreviewPlugin();
