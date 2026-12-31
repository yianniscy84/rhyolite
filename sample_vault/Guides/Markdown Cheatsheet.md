---
title: Markdown Cheatsheet
status: reference
updated: 2026-12-31
tags:
  - guide
  - markdown
  - reference
---

# Markdown Cheatsheet

Rhyolite supports standard Markdown plus Obsidian-style enhancements.

## Links & Tags

- Internal link: [[Welcome]]
- Aliased link: [[Daily/2026-12-31|Today's Daily Note]]
- Template example: [[Templates/Project Note|Project Note Template]]
- Inline tags: #reference #formatting

## Callouts

> [!note] Note Callout
> Callouts render with clean accent borders in preview mode.

> [!tip] Tip Callout
> Type `/` in the editor to insert callouts, tables, code blocks, or Mermaid diagrams quickly.

> [!warning] Heads Up
> Changes save directly to plain `.md` files in your vault folder.

## Tasks

- [x] Nested folder tree
- [x] CodeMirror 6 editor with Live Preview
- [x] Backlinks, outgoing links, and unlinked mentions
- [x] Interactive force-directed graph view
- [ ] Try checking off this task from Preview mode or the Tasks tab

## Code Block

```python
def hello(vault: str) -> str:
    return f"Hello from {vault}!"
```

## Math (KaTeX)

Inline Euler's identity: $e^{i\pi} + 1 = 0$.

Display form:

$$
\text{link density} = \frac{2E}{V(V - 1)}
$$

## Diagram (Mermaid)

```mermaid
sequenceDiagram
  participant User
  participant Rhyolite
  participant Disk
  User->>Rhyolite: Save note
  Rhyolite->>Disk: Write .md file
  Disk-->>Rhyolite: Reindex links & tags
  Rhyolite-->>User: Updated backlinks
```

## Related

- [[Welcome]]
- [[Guides/Keyboard Shortcuts|Keyboard Shortcuts]]
