import { describe, expect, it } from 'vitest';
import {
  addColumn,
  addRow,
  clipboardTableToMarkdown,
  deleteColumn,
  deleteRow,
  findMarkdownTables,
  formatMarkdownTables,
  isColumnSorted,
  moveColumn,
  moveRow,
  parseClipboardTable,
  replaceTableInContent,
  serializeTable,
  setColumnAlignment,
  setTableCell,
  sortTable,
  type MarkdownTable,
} from './markdownTable';

const baseTable: MarkdownTable = {
  headers: ['Name', 'Score'],
  alignments: ['left', 'right'],
  rows: [
    ['Beta', '2'],
    ['Alpha', '10'],
  ],
};

describe('markdownTable', () => {
  it('parses tables with alignment and escaped pipes, then serializes aligned pipes', () => {
    const content = [
      '| Name | Note | Score |',
      '| :--- | :---: | ---: |',
      '| Beta | a \\| b | 2 |',
      '| Alpha | plain | 10 |',
    ].join('\n');
    const [block] = findMarkdownTables(content);
    expect(block).toBeDefined();
    expect(block.startLine).toBe(0);
    expect(block.endLine).toBe(3);
    expect(block.table.headers).toEqual(['Name', 'Note', 'Score']);
    expect(block.table.alignments).toEqual(['left', 'center', 'right']);
    expect(block.table.rows[0][1]).toBe('a | b');

    const formatted = serializeTable(block.table, true);
    const lines = formatted.split('\n');
    expect(lines[0]).toContain('| Name');
    const sepCells = lines[1]
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());
    expect(sepCells[0].startsWith(':') && sepCells[0].endsWith('-')).toBe(true);
    expect(sepCells[1].startsWith(':') && sepCells[1].endsWith(':')).toBe(true);
    expect(sepCells[2].startsWith('-') && sepCells[2].endsWith(':')).toBe(true);
    expect(lines[2]).toContain('a \\| b');
    expect(lines.every((line) => line.startsWith('| ') && line.endsWith(' |'))).toBe(true);
  });

  it('does not treat tables inside frontmatter or code fences as tables', () => {
    const content = [
      '---',
      '| a | b |',
      '| --- | --- |',
      '---',
      '```',
      '| x | y |',
      '| --- | --- |',
      '```',
      '| Real | Table |',
      '| --- | --- |',
      '| one | two |',
    ].join('\n');
    const blocks = findMarkdownTables(content);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].startLine).toBe(8);
  });

  it('edits cells, rows, columns, and alignment', () => {
    const edited = setTableCell(baseTable, 1, 1, '5');
    expect(edited.rows[0][1]).toBe('5');
    expect(baseTable.rows[0][1]).toBe('2');

    const withRow = addRow(edited, 1, ['Gamma', '7']);
    expect(withRow.rows.map((r) => r[0])).toEqual(['Beta', 'Gamma', 'Alpha']);
    expect(deleteRow(withRow, 0).rows.map((r) => r[0])).toEqual(['Gamma', 'Alpha']);
    expect(moveRow(withRow, 2, 0).rows.map((r) => r[0])).toEqual(['Alpha', 'Beta', 'Gamma']);

    const withCol = addColumn(baseTable, 1, 'Status', 'center');
    expect(withCol.headers).toEqual(['Name', 'Status', 'Score']);
    expect(withCol.alignments[1]).toBe('center');
    expect(withCol.rows[0][1]).toBe('');
    const movedCol = moveColumn(withCol, 1, 2);
    expect(movedCol.headers).toEqual(['Name', 'Score', 'Status']);
    expect(deleteColumn(movedCol, 2).headers).toEqual(['Name', 'Score']);
    expect(setColumnAlignment(baseTable, 0, 'center').alignments[0]).toBe('center');
  });

  it('sorts rows with numeric-aware comparison and toggles direction', () => {
    const desc = sortTable(baseTable, 1, 'desc');
    expect(desc.rows.map((r) => r[0])).toEqual(['Alpha', 'Beta']);
    const asc = sortTable(baseTable, 1, 'asc');
    expect(asc.rows.map((r) => r[0])).toEqual(['Beta', 'Alpha']);
    expect(isColumnSorted(asc.rows, 1, 'asc')).toBe(true);
    expect(isColumnSorted(asc.rows, 1, 'desc')).toBe(false);

    const names = sortTable(baseTable, 0, 'asc');
    expect(names.rows.map((r) => r[0])).toEqual(['Alpha', 'Beta']);
  });

  it('formats every table in content without changing other lines', () => {
    const content = [
      '# Title',
      '',
      '| A | LongerHeader |',
      '| --- | :---: |',
      '| 1 | x |',
      '',
      'Text after.',
    ].join('\n');
    const formatted = formatMarkdownTables(content);
    expect(formatted.startsWith('# Title\n\n')).toBe(true);
    expect(formatted.endsWith('\n\nText after.')).toBe(true);
    expect(formatted).toContain('| LongerHeader |');
    // Formatting again is stable.
    expect(formatMarkdownTables(formatted)).toBe(formatted);
    expect(formatMarkdownTables(content)).toBe(formatted);
  });

  it('replaces only the target table block in content', () => {
    const content = ['Before', '| A | B |', '| --- | --- |', '| 1 | 2 |', 'After'].join('\n');
    const [block] = findMarkdownTables(content);
    const updated = replaceTableInContent(content, block, addRow(block.table, 0, ['3', '4']));
    expect(updated.startsWith('Before\n')).toBe(true);
    expect(updated.endsWith('\nAfter')).toBe(true);
    expect(updated).toMatch(/\| 3\s+\| 4\s+\|/);
  });

  it('parses TSV and CSV clipboard text into a markdown table and escapes pipes', () => {
    expect(parseClipboardTable('a\tb\n1\t2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseClipboardTable('"Name","a|b"\n"One","Two, three"')).toEqual([
      ['Name', 'a|b'],
      ['One', 'Two, three'],
    ]);
    expect(parseClipboardTable('just one line')).toBeNull();
    const markdown = clipboardTableToMarkdown('Name\tValue\nOne\ta|b');
    expect(markdown).not.toBeNull();
    expect(markdown).toContain('| Name ');
    expect(markdown).toContain('a\\|b');
    expect(markdown).toMatch(/\| -{3,} \|/);
  });
});
