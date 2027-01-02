import { RangeSetBuilder } from '@codemirror/state';
import { Decoration, type DecorationSet, type EditorView, WidgetType } from '@codemirror/view';
import i18n from '../../i18n';
import { parseFrontmatter } from '../../utils/frontmatter';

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

function findFrontmatterRange(
  doc: { lines: number; line: (n: number) => { text: string; to: number } },
): number {
  if (doc.lines < 2 || doc.line(1).text.trim() !== '---') return 0;
  for (let ln = 2; ln <= doc.lines; ln++) {
    if (doc.line(ln).text.trim() === '---') return doc.line(ln).to;
  }
  return 0;
}

export function buildFrontmatterDecorations(state: {
  doc: {
    lines: number;
    line: (n: number) => { text: string; to: number };
    toString: () => string;
  };
  selection: { main: { from: number; to: number } };
}): DecorationSet {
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
