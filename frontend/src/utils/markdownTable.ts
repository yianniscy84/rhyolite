export type TableAlignment = 'default' | 'left' | 'center' | 'right';
export type SortDirection = 'asc' | 'desc';

export interface MarkdownTable {
  headers: string[];
  alignments: TableAlignment[];
  rows: string[][];
}

export interface MarkdownTableBlock {
  startLine: number;
  endLine: number;
  table: MarkdownTable;
}

const FENCE_RE = /^\s*(`{3,}|~{3,})/;
const SEPARATOR_CELL_RE = /^:?-{3,}:?$/;

function splitTableRow(line: string): string[] {
  let text = line.trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (text.endsWith('|') && !text.endsWith('\\|')) text = text.slice(0, -1);
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\\' && text[i + 1] === '|') {
      current += '|';
      i += 1;
    } else if (ch === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseAlignment(cell: string): TableAlignment {
  const value = cell.trim();
  if (value.startsWith(':') && value.endsWith(':')) return 'center';
  if (value.startsWith(':')) return 'left';
  if (value.endsWith(':')) return 'right';
  return 'default';
}

function isSeparatorRow(line: string): boolean {
  if (!line.includes('|')) return false;
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => SEPARATOR_CELL_RE.test(cell.trim()));
}

function escapeCell(value: string): string {
  return value.replace(/\r?\n/g, '<br>').replace(/\|/g, '\\|').trim();
}

function normalizeTable(table: MarkdownTable): MarkdownTable {
  const cols = Math.max(1, table.headers.length);
  const headers = Array.from({ length: cols }, (_, i) => table.headers[i] ?? '');
  const alignments = Array.from({ length: cols }, (_, i) => table.alignments[i] ?? 'default');
  const rows = table.rows.map((row) =>
    Array.from({ length: cols }, (_, i) => row[i] ?? ''),
  );
  return { headers, alignments, rows };
}

function cloneTable(table: MarkdownTable): MarkdownTable {
  const norm = normalizeTable(table);
  return {
    headers: [...norm.headers],
    alignments: [...norm.alignments],
    rows: norm.rows.map((row) => [...row]),
  };
}

function frontmatterEnd(lines: string[]): number {
  if (lines.length < 2 || lines[0].trim() !== '---') return -1;
  for (let i = 1; i < Math.min(lines.length, 500); i += 1) {
    if (lines[i].trim() === '---') return i;
  }
  return -1;
}

export function findTablesInLines(lines: string[]): MarkdownTableBlock[] {
  const blocks: MarkdownTableBlock[] = [];
  const fmEnd = frontmatterEnd(lines);
  let fence: string | null = null;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (i <= fmEnd) {
      i += 1;
      continue;
    }
    const fenceMatch = line.match(FENCE_RE);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!fence) {
        fence = marker;
      } else if (marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker) {
        fence = null;
      }
      i += 1;
      continue;
    }
    if (fence) {
      i += 1;
      continue;
    }
    if (i + 1 < lines.length && line.includes('|') && isSeparatorRow(lines[i + 1])) {
      const headers = splitTableRow(line);
      const sepCells = splitTableRow(lines[i + 1]);
      if (headers.length > 0 && sepCells.length === headers.length) {
        const alignments = sepCells.map(parseAlignment);
        const rows: string[][] = [];
        let j = i + 2;
        while (
          j < lines.length &&
          lines[j].trim() !== '' &&
          lines[j].includes('|') &&
          !FENCE_RE.test(lines[j])
        ) {
          const cells = splitTableRow(lines[j]);
          rows.push(
            Array.from({ length: headers.length }, (_, colIdx) => cells[colIdx] ?? ''),
          );
          j += 1;
        }
        blocks.push({ startLine: i, endLine: j - 1, table: { headers, alignments, rows } });
        i = j;
        continue;
      }
    }
    i += 1;
  }
  return blocks;
}

export function findTableAtLine(lines: string[], lineIndex: number): MarkdownTableBlock | null {
  return (
    findTablesInLines(lines).find(
      (block) => lineIndex >= block.startLine && lineIndex <= block.endLine,
    ) ?? null
  );
}

export function findTableAtStart(lines: string[], startLine: number): MarkdownTableBlock | null {
  return findTablesInLines(lines).find((block) => block.startLine === startLine) ?? null;
}

export function findMarkdownTables(content: string): MarkdownTableBlock[] {
  return findTablesInLines(content.split('\n'));
}

export function serializeTable(rawTable: MarkdownTable, align = true): string {
  const table = normalizeTable(rawTable);
  const cols = table.headers.length;
  const headerCells = table.headers.map(escapeCell);
  const rowCells = table.rows.map((row) => row.map(escapeCell));

  const separatorCell = (alignment: TableAlignment, width: number): string => {
    if (alignment === 'left') return `:${'-'.repeat(Math.max(3, width - 1))}`;
    if (alignment === 'right') return `${'-'.repeat(Math.max(3, width - 1))}:`;
    if (alignment === 'center') return `:${'-'.repeat(Math.max(3, width - 2))}:`;
    return '-'.repeat(Math.max(3, width));
  };

  const widths = Array.from({ length: cols }, (_, colIdx) => {
    const alignment = table.alignments[colIdx];
    const minWidth =
      alignment === 'center' ? 5 : alignment === 'left' || alignment === 'right' ? 4 : 3;
    const cells = [headerCells[colIdx], ...rowCells.map((row) => row[colIdx])];
    return cells.reduce((max, cell) => Math.max(max, cell.length), minWidth);
  });

  if (!align) {
    const formatRow = (cells: string[]) => `| ${cells.join(' | ')} |`;
    return [
      formatRow(headerCells),
      formatRow(table.alignments.map((alignment, colIdx) => separatorCell(alignment, widths[colIdx]))),
      ...rowCells.map(formatRow),
    ].join('\n');
  }

  const pad = (value: string, width: number) => value.padEnd(width, ' ');
  const formatRow = (cells: string[]) =>
    `| ${cells.map((cell, colIdx) => pad(cell, widths[colIdx])).join(' | ')} |`;
  return [
    formatRow(headerCells),
    formatRow(table.alignments.map((alignment, colIdx) => separatorCell(alignment, widths[colIdx]))),
    ...rowCells.map((row) => formatRow(row)),
  ].join('\n');
}

export function replaceTableInContent(
  content: string,
  block: MarkdownTableBlock,
  table: MarkdownTable,
  align = true,
): string {
  const lines = content.split('\n');
  const replacement = serializeTable(table, align).split('\n');
  lines.splice(block.startLine, block.endLine - block.startLine + 1, ...replacement);
  return lines.join('\n');
}

export function formatMarkdownTables(content: string): string {
  const lines = content.split('\n');
  const blocks = findTablesInLines(lines);
  if (blocks.length === 0) return content;
  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    const block = blocks[i];
    const replacement = serializeTable(block.table, true).split('\n');
    lines.splice(block.startLine, block.endLine - block.startLine + 1, ...replacement);
  }
  return lines.join('\n');
}

export function setTableCell(
  table: MarkdownTable,
  rowIndex: number,
  colIndex: number,
  value: string,
): MarkdownTable {
  const next = cloneTable(table);
  if (colIndex < 0 || colIndex >= next.headers.length) return next;
  if (rowIndex === 0) {
    next.headers[colIndex] = value;
  } else if (rowIndex - 1 >= 0 && rowIndex - 1 < next.rows.length) {
    next.rows[rowIndex - 1][colIndex] = value;
  }
  return next;
}

export function addRow(table: MarkdownTable, index: number, values?: string[]): MarkdownTable {
  const next = cloneTable(table);
  const cols = next.headers.length;
  const row = Array.from({ length: cols }, (_, i) => values?.[i] ?? '');
  const at = Math.max(0, Math.min(index, next.rows.length));
  next.rows.splice(at, 0, row);
  return next;
}

export function deleteRow(table: MarkdownTable, dataIndex: number): MarkdownTable {
  const next = cloneTable(table);
  if (dataIndex >= 0 && dataIndex < next.rows.length) {
    next.rows.splice(dataIndex, 1);
  }
  return next;
}

export function moveRow(table: MarkdownTable, from: number, to: number): MarkdownTable {
  const next = cloneTable(table);
  if (
    from < 0 ||
    from >= next.rows.length ||
    to < 0 ||
    to >= next.rows.length ||
    from === to
  ) {
    return next;
  }
  const [row] = next.rows.splice(from, 1);
  next.rows.splice(to, 0, row);
  return next;
}

export function addColumn(
  table: MarkdownTable,
  index: number,
  header = '',
  alignment: TableAlignment = 'default',
): MarkdownTable {
  const next = cloneTable(table);
  const at = Math.max(0, Math.min(index, next.headers.length));
  next.headers.splice(at, 0, header);
  next.alignments.splice(at, 0, alignment);
  for (const row of next.rows) row.splice(at, 0, '');
  return next;
}

export function deleteColumn(table: MarkdownTable, index: number): MarkdownTable {
  const next = cloneTable(table);
  if (next.headers.length <= 1 || index < 0 || index >= next.headers.length) return next;
  next.headers.splice(index, 1);
  next.alignments.splice(index, 1);
  for (const row of next.rows) row.splice(index, 1);
  return next;
}

export function moveColumn(table: MarkdownTable, from: number, to: number): MarkdownTable {
  const next = cloneTable(table);
  const cols = next.headers.length;
  if (from < 0 || from >= cols || to < 0 || to >= cols || from === to) return next;
  const [header] = next.headers.splice(from, 1);
  next.headers.splice(to, 0, header);
  const [alignment] = next.alignments.splice(from, 1);
  next.alignments.splice(to, 0, alignment);
  for (const row of next.rows) {
    const [cell] = row.splice(from, 1);
    row.splice(to, 0, cell);
  }
  return next;
}

export function setColumnAlignment(
  table: MarkdownTable,
  index: number,
  alignment: TableAlignment,
): MarkdownTable {
  const next = cloneTable(table);
  if (index >= 0 && index < next.alignments.length) next.alignments[index] = alignment;
  return next;
}

function compareCellValues(a: string, b: string): number {
  const numA = a.trim() === '' ? Number.NaN : Number(a.replace(/,/g, '').trim());
  const numB = b.trim() === '' ? Number.NaN : Number(b.replace(/,/g, '').trim());
  if (Number.isFinite(numA) && Number.isFinite(numB)) return numA - numB;
  const cleanA = a.trim().toLocaleLowerCase();
  const cleanB = b.trim().toLocaleLowerCase();
  if (cleanA === cleanB) return 0;
  return cleanA < cleanB ? -1 : 1;
}

export function sortTable(
  table: MarkdownTable,
  colIndex: number,
  direction: SortDirection,
): MarkdownTable {
  const next = cloneTable(table);
  if (colIndex < 0 || colIndex >= next.headers.length) return next;
  const factor = direction === 'asc' ? 1 : -1;
  next.rows = next.rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const cmp = compareCellValues(a.row[colIndex] ?? '', b.row[colIndex] ?? '');
      if (cmp !== 0) return cmp * factor;
      return a.index - b.index;
    })
    .map((item) => item.row);
  return next;
}

export function isColumnSorted(
  rows: string[][],
  colIndex: number,
  direction: SortDirection,
): boolean {
  if (rows.length < 2) return true;
  const factor = direction === 'asc' ? 1 : -1;
  for (let i = 1; i < rows.length; i += 1) {
    if (compareCellValues(rows[i - 1][colIndex] ?? '', rows[i][colIndex] ?? '') * factor > 0) {
      return false;
    }
  }
  return true;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"' && current === '') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function parseClipboardTable(text: string): string[][] | null {
  const normalized = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  if (!normalized.trim()) return null;
  const lines = normalized.split('\n');
  const hasTab = normalized.includes('\t');
  const hasComma = normalized.includes(',');
  let rows: string[][];
  if (hasTab) {
    rows = lines.map((line) => line.split('\t').map((cell) => cell.trim()));
  } else if (hasComma && lines.length >= 2) {
    rows = lines.map(parseCsvLine);
  } else {
    return null;
  }
  const maxCols = rows.reduce((max, row) => Math.max(max, row.length), 0);
  if (maxCols < 2 || rows.length === 0) return null;
  return rows.map((row) =>
    Array.from({ length: maxCols }, (_, i) => row[i] ?? ''),
  );
}

export function tableFromRows(rows: string[][]): MarkdownTable {
  if (rows.length === 0) return { headers: [''], alignments: ['default'], rows: [] };
  const cols = Math.max(1, ...rows.map((row) => row.length));
  return {
    headers: Array.from({ length: cols }, (_, i) => rows[0]?.[i] ?? ''),
    alignments: Array.from({ length: cols }, () => 'default' as TableAlignment),
    rows: rows.slice(1).map((row) => Array.from({ length: cols }, (_, i) => row[i] ?? '')),
  };
}

export function clipboardTableToMarkdown(text: string): string | null {
  const rows = parseClipboardTable(text);
  if (!rows) return null;
  return serializeTable(tableFromRows(rows), true);
}
