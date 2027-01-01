import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, expect, it } from 'vitest';
import { buildDecorations, getDroppedDecorationCount } from './livePreview';

interface DecoItem {
  from: number;
  to: number;
  cls?: string;
  title?: string;
  widgetSrc?: string;
  widgetAlt?: string;
}

function makeView(doc: string, cursor = doc.length): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({
    doc,
    selection: { anchor: cursor },
  });
  return new EditorView({ state, parent });
}

function collect(view: EditorView, noteFolder = ''): DecoItem[] {
  const set = buildDecorations(view, noteFolder);
  const items: DecoItem[] = [];
  const iter = set.iter();
  while (iter.value) {
    const deco = iter.value;
    const widget = deco.spec.widget as { src?: string; alt?: string } | undefined;
    items.push({
      from: iter.from,
      to: iter.to,
      cls: deco.spec.class,
      title: deco.spec.attributes?.title,
      widgetSrc: widget?.src,
      widgetAlt: widget?.alt,
    });
    iter.next();
  }
  return items;
}

describe('Live Preview decorations', () => {
  it('decorates standard links, callouts, and underscore emphasis on inactive lines', () => {
    const doc = 'See [Docs](https://example.com) and _calm_ text\n> [!note] Tip\n\n';
    const view = makeView(doc);
    const items = collect(view);

    expect(items.some((i) => i.cls === 'cm-lp-link' && i.title === 'https://example.com')).toBe(
      true,
    );
    expect(items.some((i) => i.cls === 'cm-lp-callout')).toBe(true);
    expect(items.some((i) => i.cls === 'cm-lp-italic')).toBe(true);
    expect(getDroppedDecorationCount()).toBe(0);
    view.destroy();
  });

  it('styles ATX headings and hides markers on inactive lines', () => {
    const doc = '# Title\n## Sub\n\n';
    const view = makeView(doc);
    const items = collect(view);

    expect(items.some((i) => i.cls === 'cm-lp-h1' && i.from === 0)).toBe(true);
    expect(items.some((i) => i.cls === 'cm-lp-h2' && i.from === doc.indexOf('##'))).toBe(true);
    expect(getDroppedDecorationCount()).toBe(0);
    view.destroy();
  });

  it('resolves relative images against the containing note folder', () => {
    const doc = '![photo](img/a.png)\n\n';
    const view = makeView(doc);
    const items = collect(view, 'Projects/Alpha');

    const image = items.find((i) => i.widgetSrc !== undefined);
    expect(image?.widgetSrc).toBe('/api/attachment?path=Projects%2FAlpha%2Fimg%2Fa.png');
    expect(image?.widgetAlt).toBe('photo');
    expect(getDroppedDecorationCount()).toBe(0);
    view.destroy();
  });

  it('does not throw on malformed percent-encoding in image paths', () => {
    const doc = '![x](100%.jpg)\n\n';
    const view = makeView(doc);

    expect(() => collect(view)).not.toThrow();
    const image = collect(view).find((i) => i.widgetSrc !== undefined);
    expect(image?.widgetSrc).toBe('/api/attachment?path=100%25.jpg');
    view.destroy();
  });

  it('handles nested bold and italic markdown without dropping decorations', () => {
    const doc = '**bold _italic_ text** and [[Welcome|Home]]\n\n';
    const view = makeView(doc);
    const items = collect(view);

    expect(items.some((i) => i.cls === 'cm-lp-bold')).toBe(true);
    expect(items.some((i) => i.cls === 'cm-lp-wikilink')).toBe(true);
    expect(getDroppedDecorationCount()).toBe(0);
    view.destroy();
  });

  it('replaces task checkboxes on inactive lines with a checkbox widget', () => {
    const doc = '- [ ] todo item\n\n';
    const view = makeView(doc);
    const items = collect(view);

    const checkbox = items.find(
      (i) =>
        (view.state.doc.sliceString(i.from, i.to) === '[ ]' ||
          view.state.doc.sliceString(i.from, i.to) === '- [ ]'),
    );
    expect(checkbox).toBeDefined();
    expect(getDroppedDecorationCount()).toBe(0);
    view.destroy();
  });
});
