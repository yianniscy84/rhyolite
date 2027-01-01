import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EditorToolbar, type ActiveFormatState } from './EditorToolbar';

const BASE_ACTIVE: ActiveFormatState = {
  headingLevel: 0,
  inBulletList: false,
  inOrderedList: false,
  inTaskList: false,
  inQuote: false,
  inCodeBlock: false,
  inTable: false,
  canUndo: false,
  canRedo: true,
};

describe('EditorToolbar', () => {
  it('renders accessible buttons, undo/redo disabled state, and active heading state', () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    render(
      <EditorToolbar
        livePreview
        active={{ ...BASE_ACTIVE, headingLevel: 2, inBulletList: true }}
        onToggleLivePreview={vi.fn()}
        onUndo={onUndo}
        onRedo={onRedo}
        onHeading={vi.fn()}
        onWrap={vi.fn()}
        onPrefixLine={vi.fn()}
        onInsertSnippet={vi.fn()}
        onFind={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Redo' })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: 'Bullet list' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Heading' })).toHaveTextContent('H2');

    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
    expect(onRedo).toHaveBeenCalledTimes(1);
  });

  it('opens the heading menu outside toolbar scroll clipping and applies a level', () => {
    const onHeading = vi.fn();
    render(
      <EditorToolbar
        livePreview
        active={BASE_ACTIVE}
        onToggleLivePreview={vi.fn()}
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onHeading={onHeading}
        onWrap={vi.fn()}
        onPrefixLine={vi.fn()}
        onInsertSnippet={vi.fn()}
        onFind={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Heading' }));
    const item = screen.getByRole('button', { name: /Heading 2/ });
    const menu = item.closest('div');
    expect(menu).toHaveClass('fixed');
    for (let level = 1; level <= 6; level += 1) {
      const headingItem = screen.getByRole('button', { name: new RegExp(`Heading ${level}`) });
      expect(headingItem).toHaveTextContent(`H${level}`);
      expect(headingItem).toHaveTextContent(`Ctrl+Alt+${level}`);
      expect(headingItem).toHaveAttribute('aria-keyshortcuts', `Control+Alt+${level}`);
    }
    const normal = screen.getByRole('button', { name: /Normal text/ });
    expect(normal).toHaveTextContent('Ctrl+Alt+0');
    expect(normal).toHaveAttribute('aria-keyshortcuts', 'Control+Alt+0');
    fireEvent.click(item);
    expect(onHeading).toHaveBeenCalledWith(2);
  });

  it('shows the contextual table toolbar when the cursor is inside a table', () => {
    const onTableAction = vi.fn();
    render(
      <EditorToolbar
        livePreview
        active={{ ...BASE_ACTIVE, inTable: true }}
        onToggleLivePreview={vi.fn()}
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onHeading={vi.fn()}
        onWrap={vi.fn()}
        onPrefixLine={vi.fn()}
        onInsertSnippet={vi.fn()}
        onTableAction={onTableAction}
        onFind={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Add row above' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add row below' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add column left' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add column right' }));
    fireEvent.click(screen.getByRole('button', { name: 'Format table' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete table' }));
    expect(onTableAction.mock.calls.map(([action]) => action)).toEqual([
      'row-above',
      'row-below',
      'col-left',
      'col-right',
      'format-table',
      'delete-table',
    ]);
  });

  it('opens Insert menu and inserts Mermaid diagram or language code block', () => {
    const onInsertSnippet = vi.fn();
    render(
      <EditorToolbar
        livePreview
        active={BASE_ACTIVE}
        onToggleLivePreview={vi.fn()}
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onHeading={vi.fn()}
        onWrap={vi.fn()}
        onPrefixLine={vi.fn()}
        onInsertSnippet={onInsertSnippet}
        onFind={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Insert block' }));
    fireEvent.click(screen.getByRole('button', { name: 'yaml' }));
    expect(onInsertSnippet).toHaveBeenCalledWith('\n```yaml\n\n```\n', 9);
  });

  it('filters existing vault images in Image dropdown and inserts wikilink embed', () => {
    const onInsertSnippet = vi.fn();
    render(
      <EditorToolbar
        livePreview
        active={BASE_ACTIVE}
        availableImages={['Attachments/floorplan.png', 'Attachments/photo.jpg']}
        onToggleLivePreview={vi.fn()}
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onHeading={vi.fn()}
        onWrap={vi.fn()}
        onPrefixLine={vi.fn()}
        onInsertSnippet={onInsertSnippet}
        onUploadFile={vi.fn()}
        onFind={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Image' }));
    fireEvent.change(screen.getByPlaceholderText('Filter vault images...'), {
      target: { value: 'floor' },
    });
    expect(screen.queryByRole('button', { name: 'photo.jpg' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'floorplan.png' }));
    expect(onInsertSnippet).toHaveBeenCalledWith('\n![[floorplan.png]]\n');
  });

  it('toggles Live / Source mode and triggers Find', () => {
    const onToggleLivePreview = vi.fn();
    const onFind = vi.fn();
    render(
      <EditorToolbar
        livePreview={false}
        active={BASE_ACTIVE}
        onToggleLivePreview={onToggleLivePreview}
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onHeading={vi.fn()}
        onWrap={vi.fn()}
        onPrefixLine={vi.fn()}
        onInsertSnippet={vi.fn()}
        onFind={onFind}
      />,
    );

    const toggle = screen.getByRole('button', { name: 'Toggle Live Preview' });
    expect(toggle).toHaveTextContent('Source');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(onToggleLivePreview).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(onFind).toHaveBeenCalledTimes(1);
  });
});
