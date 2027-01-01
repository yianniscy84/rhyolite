import { undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { formatMarkdownTables } from '../utils/markdownTable';
import { MarkdownEditor } from './MarkdownEditor';

function renderEditor(value = 'Hello', readOnly = false, livePreview = false) {
  const onChange = vi.fn();
  const utils = render(
    <MarkdownEditor
      notePath="Test.md"
      value={value}
      notes={[]}
      readOnly={readOnly}
      livePreview={livePreview}
      onToggleLivePreview={vi.fn()}
      onChange={onChange}
      onSave={vi.fn()}
    />,
  );
  const content = utils.container.querySelector('.cm-content') as HTMLElement;
  return { ...utils, onChange, content };
}

function pressHeadingShortcut(content: HTMLElement, digit: string) {
  fireEvent.keyDown(content, {
    key: digit,
    code: `Digit${digit}`,
    ctrlKey: true,
    altKey: true,
    bubbles: true,
    cancelable: true,
  });
}

describe('MarkdownEditor heading shortcuts', () => {
  it('applies heading levels 1 to 6 and normal text with Ctrl+Alt shortcuts', () => {
    const { content, onChange } = renderEditor();

    for (let level = 1; level <= 6; level += 1) {
      pressHeadingShortcut(content, String(level));
      expect(onChange).toHaveBeenLastCalledWith(`${'#'.repeat(level)} Hello`);
    }

    pressHeadingShortcut(content, '0');
    expect(onChange).toHaveBeenLastCalledWith('Hello');
  });

  it('does not change read-only editors with heading shortcuts', () => {
    const { content, onChange } = renderEditor('Hello', true);

    pressHeadingShortcut(content, '2');
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('MarkdownEditor table editing', () => {
  const tableDoc = [
    '| Name | Score |',
    '| --- | --- |',
    '| Beta | 2 |',
    '| Alpha | 10 |',
  ].join('\n');

  it('renders an interactive table in Live Preview and updates cells', () => {
    const { container, onChange } = renderEditor(tableDoc, false, true);
    const shell = container.querySelector('.cm-lp-table-shell') as HTMLElement;
    expect(shell).not.toBeNull();
    const inputs = container.querySelectorAll<HTMLInputElement>('.cm-lp-table-input');
    expect(inputs).toHaveLength(6);
    expect(inputs[0].value).toBe('Name');
    expect(inputs[2].value).toBe('Beta');

    const cell = inputs[2];
    cell.focus();
    fireEvent.input(cell, { target: { value: 'Gamma' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('Gamma'));
    expect(container.querySelector('.cm-lp-table-shell')).toBe(shell);
  });

  it('adds a row on Enter and shows table controls in Live Preview', () => {
    const { container, onChange } = renderEditor(tableDoc, false, true);
    const cells = container.querySelectorAll<HTMLInputElement>('.cm-lp-table-input');
    cells[2].focus();
    fireEvent.keyDown(cells[2], { key: 'Enter' });
    const last = onChange.mock.calls[onChange.mock.calls.length - 1][0] as string;
    expect(last.split('\n')).toHaveLength(5);
    expect(container.querySelectorAll('.cm-lp-table-btn').length).toBeGreaterThan(0);

    const callsBefore = onChange.mock.calls.length;
    const addRowBelow = container.querySelector<HTMLButtonElement>(
      '.cm-lp-table-btn[title="Add row below"]',
    );
    expect(addRowBelow).not.toBeNull();
    addRowBelow?.click();
    expect(onChange.mock.calls.length).toBeGreaterThan(callsBefore);
    const afterAdd = onChange.mock.calls[onChange.mock.calls.length - 1][0] as string;
    expect(afterAdd.split('\n')).toHaveLength(6);
  });

  it('sorts table rows from a Live Preview header control', () => {
    const { container, onChange } = renderEditor(tableDoc, false, true);
    const sortButton = container.querySelector<HTMLButtonElement>('.cm-lp-table-sort');
    expect(sortButton).not.toBeNull();
    sortButton?.click();
    const updated = onChange.mock.calls[onChange.mock.calls.length - 1][0] as string;
    expect(updated.indexOf('Alpha')).toBeLessThan(updated.indexOf('Beta'));
  });

  it('renders read-only tables without inputs or controls', () => {
    const { container } = renderEditor(tableDoc, true, true);
    expect(container.querySelector('.cm-lp-table-shell')).not.toBeNull();
    expect(container.querySelector('.cm-lp-table-input')).toBeNull();
    expect(container.querySelector('.cm-lp-table-btn')).toBeNull();
    expect(container.textContent).toContain('Beta');
  });

  it('pastes TSV text as a formatted Markdown table', () => {
    const { content, onChange } = renderEditor('', false, false);
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: {
        getData: (type: string) => (type === 'text/plain' ? 'Name\tScore\nOne\t2' : ''),
        items: [],
      },
    });
    content.dispatchEvent(event);
    expect(onChange).toHaveBeenCalledWith(expect.stringContaining('| Name '));
    expect(onChange).toHaveBeenCalledWith(expect.stringContaining('| One '));
  });

  it('syncs externally formatted content without moving the cursor or breaking undo', () => {
    const onChange = vi.fn();
    const element = (value: string) => (
      <MarkdownEditor
        notePath="Test.md"
        value={value}
        notes={[]}
        livePreview={false}
        onToggleLivePreview={vi.fn()}
        onChange={onChange}
        onSave={vi.fn()}
      />
    );
    const { container, rerender } = render(element(tableDoc));
    const content = container.querySelector('.cm-content') as HTMLElement;
    const view = EditorView.findFromDOM(content);
    expect(view).not.toBeNull();
    if (!view) return;

    const betaEnd = view.state.doc.toString().indexOf('Beta') + 'Beta'.length;
    view.dispatch({ changes: { from: betaEnd, insert: 'X' } });
    const edited = view.state.doc.toString();
    expect(edited).toContain('BetaX');

    const alphaStart = edited.indexOf('Alpha');
    const cursor = alphaStart + 'Alpha'.length;
    view.dispatch({ selection: { anchor: cursor } });
    const cursorLine = view.state.doc.lineAt(cursor).number;
    const cursorCol = cursor - view.state.doc.lineAt(cursor).from;

    const formatted = formatMarkdownTables(edited);
    rerender(element(formatted));

    expect(view.state.doc.toString()).toBe(formatted);
    const line = view.state.doc.line(cursorLine);
    expect(view.state.selection.main.head - line.from).toBe(cursorCol);
    expect(line.text).toContain('Alpha');

    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).not.toContain('BetaX');
    expect(view.state.doc.toString()).toContain('Beta');
  });

  it('shows the table toolbar when the cursor is inside a table in source mode', () => {
    const { container, onChange } = renderEditor(tableDoc, false, false);
    expect(container.querySelector('[aria-label="Table"]')).not.toBeNull();
    const addCol = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent === 'Add column right',
    );
    expect(addCol).toBeDefined();
    addCol?.click();
    const updated = onChange.mock.calls[onChange.mock.calls.length - 1][0] as string;
    expect(updated.split('\n')[0].split('|').slice(1, -1)).toHaveLength(3);
  });
});
