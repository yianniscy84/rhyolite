---
tags:
  - tour
  - editor
  - markdown
status: complete
---

# Editor & Live Preview

Rhyolite uses CodeMirror 6 with an Obsidian-style Live Preview. Formatting syntax hides on inactive lines and reveals itself as soon as your cursor enters the line.

## Inline Formatting

You can mix **bold**, *italic*, ~~strikethrough~~, and `inline code` seamlessly. Add `#tags` anywhere in a note to filter them from the **Tags** sidebar tab.

> [!NOTE] Slash Commands
> Type `/` on a blank line in the editor to quickly insert headings, callouts, task lists, code blocks, or tables.

> [!WARNING] External Edit Protection
> If a note is modified on disk while you are editing it, Rhyolite detects the conflict before overwriting your work.

## Tables

| Mode | Best For | Shortcut / Location |
| :--- | :--- | :--- |
| **Edit** | Distraction-free writing | Toolbar toggle |
| **Split** | Writing while checking diagrams or math | Toolbar toggle |
| **Preview** | Clean reading and clicking checkboxes | Toolbar toggle |

## Code Blocks

```python
def greet(vault_name: str) -> str:
    return f"Welcome to {vault_name}!"
```

Next up: [[Wikilinks & Graph View|Explore Wikilinks & Graph View]] or go back to [[Welcome]].
