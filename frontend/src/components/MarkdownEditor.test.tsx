import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MarkdownEditor } from './MarkdownEditor';

function renderEditor(value = 'Hello', readOnly = false) {
  const onChange = vi.fn();
  const utils = render(
    <MarkdownEditor
      notePath="Test.md"
      value={value}
      notes={[]}
      readOnly={readOnly}
      livePreview={false}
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
