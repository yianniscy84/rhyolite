---
tags:
  - guide
  - markdown
---

# Markdown Cheatsheet

Rhyolite supports standard Markdown plus Obsidian-style enhancements.

## Links & Tags

- Internal link: [[Welcome]]
- Aliased link: [[Daily/2026-12-31|Today's Daily Note]]
- Inline tags: #reference #formatting

## Callouts

> [!note] Note Callout
> Callouts render with clean accent borders in preview mode.

> [!warning] Heads Up
> Changes save directly to plain `.md` files in your vault folder.

## Tasks

- [x] Nested folder tree
- [x] CodeMirror 6 Markdown editor
- [x] Backlinks and outgoing links panel
- [x] Interactive force-directed graph view

## Code Block

```python
def hello(vault: str) -> str:
    return f"Hello from {vault}!"
```
