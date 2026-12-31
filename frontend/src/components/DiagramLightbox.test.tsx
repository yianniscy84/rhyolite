import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DiagramLightbox } from './DiagramLightbox';

const sampleDiagram = {
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" width="400" height="200"><rect width="400" height="200" fill="#eee"/><text x="20" y="40">Hello Diagram</text></svg>',
  title: 'Flowchart',
  source: 'flowchart LR\n  A[Start] --> B[End]',
};

describe('DiagramLightbox', () => {
  it('renders sanitized SVG, supports zoom/reset/fit, and closes on Escape or backdrop click', () => {
    const onClose = vi.fn();
    render(
      <DiagramLightbox
        diagram={{
          ...sampleDiagram,
          svg: `${sampleDiagram.svg.replace('</svg>', '<script>alert(1)</script></svg>')}`,
        }}
        onClose={onClose}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: /Diagram preview: Flowchart/i });
    expect(dialog).toBeInTheDocument();
    expect(dialog.querySelector('script')).toBeNull();
    expect(screen.getByText('Hello Diagram')).toBeInTheDocument();

    const transformEl = screen.getByTestId('diagram-transform');
    const initialTransform = transformEl.style.transform;

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(transformEl.style.transform).not.toBe(initialTransform);

    fireEvent.click(screen.getByTitle('Actual size (100%)'));
    expect(screen.getByRole('button', { name: 'Reset zoom to fit' })).toHaveTextContent('100%');

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(transformEl.style.transform).toContain('translate3d(-48px, 0px, 0px)');

    fireEvent.keyDown(window, { key: '0' });
    expect(transformEl.style.transform).toContain('translate3d(0px, 0px, 0px)');

    fireEvent.click(screen.getByTestId('diagram-stage'));
    expect(onClose).toHaveBeenCalledTimes(0);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('toggles Mermaid source panel and copies source to clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(<DiagramLightbox diagram={sampleDiagram} onClose={vi.fn()} />);

    expect(screen.queryByLabelText('Mermaid source')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTitle('Toggle Mermaid source'));

    const aside = screen.getByLabelText('Mermaid source');
    expect(aside).toBeInTheDocument();
    expect(aside).toHaveTextContent('flowchart LR');

    fireEvent.click(screen.getByTitle('Copy Mermaid source'));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(sampleDiagram.source);
    });
    expect(screen.getByText('Copied')).toBeInTheDocument();
  });

  it('handles SVGs without viewBox or numeric dimensions cleanly', () => {
    render(
      <DiagramLightbox
        diagram={{
          svg: '<svg xmlns="http://www.w3.org/2000/svg"><circle cx="20" cy="20" r="10"/></svg>',
          title: 'Mermaid diagram',
          source: 'pie title Test\n  "A" : 100',
        }}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog', { name: /Diagram preview: Mermaid diagram/i })).toBeInTheDocument();
  });
});
