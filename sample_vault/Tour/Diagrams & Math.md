---
tags:
  - tour
  - diagrams
  - math
---

# Diagrams & Math

Mermaid and KaTeX load lazily only when a note actually contains diagrams or math, keeping the app fast for everyday writing.

## Mermaid Flowchart

```mermaid
flowchart LR
    A["Write Markdown"] --> B["Saved as .md on disk"]
    B --> C["Obsidian Desktop"]
    B --> D["Rhyolite Web UI"]
    D --> E["Graph, Search, Tasks"]
```

## Mermaid Sequence Diagram

```mermaid
sequenceDiagram
    participant U as Browser
    participant R as Rhyolite
    participant D as Vault Folder
    U->>R: Save note (with mtime)
    R->>D: Atomic write to disk
    D-->>R: Updated mtime
    R-->>U: Saved cleanly
```

## KaTeX Math

Inline math works naturally: Einstein wrote $E = mc^2$, and the golden ratio is $\varphi = \frac{1 + \sqrt{5}}{2}$.

Display math centers automatically on its own line:

$$
f(x) = \int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}
$$

Back to [[Welcome]] or continue to [[Images & Attachments]].
