---
title: Welcome to Rhyolite
status: active
updated: 2026-12-31
docs: https://github.com/yianniscy84/rhyolite
tags:
  - welcome
  - rhyolite
---

# Welcome to Rhyolite

**Rhyolite** is a lightweight, browser-based Markdown knowledge base built for plain `.md` vaults. It stays fast and tiny inside a Docker container or Home Assistant add-on while keeping your files 100% portable and Obsidian-compatible.

> [!tip] Quick Navigation
> Press `Ctrl+K` (or `Cmd+K`) to open the **Command Palette** to jump between notes, toggle Focus Mode, switch themes, or open Settings.

## Explore the Starter Vault

### Active Projects
- [[Projects/Home Assistant Setup|Home Assistant Setup]]: HAOS add-on notes and service topology
- [[Projects/Home Lab Network|Home Lab Network]]: VLANs, DNS, and reverse proxy plan
- [[Projects/Solar Battery Automation|Solar Battery Automation]]: energy rules and charge math
- [[Projects/Rhyolite Roadmap|Rhyolite Roadmap]]: milestones and upcoming ideas

### Areas & Guides
- [[Areas/Personal Knowledge System|Personal Knowledge System]]: how this vault is organized
- [[Areas/Home Maintenance|Home Maintenance]]: seasonal checklist and reminders
- [[Guides/Markdown Cheatsheet|Markdown Cheatsheet]]: callouts, tables, math, and diagrams
- [[Guides/Images & Attachments|Images & Attachments]]: embeds, relative images, and lightbox preview
- [[Guides/Keyboard Shortcuts|Keyboard Shortcuts]]: navigate and edit without leaving the keyboard
- [[Guides/Docker Backup Routine|Docker Backup Routine]]: safe plain-file backup workflow

### Daily & Ideas
- [[Daily/2026-12-31|Today (2026-12-31)]] (previous: [[Daily/2026-12-30|Dec 30]], [[Daily/2026-12-29|Dec 29]])
- [[Ideas/Reading List|Reading List]]: books and articles worth revisiting
- [[Ideas/Zettelkasten Notes|Zettelkasten Notes]]: building atomic evergreen notes
- [[Ideas/Recipe Notes|Recipe Notes]]: sourdough hydration notes

## How Everything Connects

```mermaid
flowchart LR
  W[Welcome] --> P[Projects]
  W --> A[Areas]
  W --> G[Guides]
  W --> D[Daily]
  W --> I[Ideas]
  P --> HA[Home Assistant]
  P --> HL[Home Lab]
  P --> SB[Solar Battery]
  G --> MC[Markdown Cheatsheet]
  A --> PK[PKM System]
  PK --> ZK[Zettelkasten]
```

## Why Rhyolite?

| Feature | Details |
| :--- | :--- |
| Storage | Plain `.md` files and folders on disk |
| Links | `[[wikilinks]]`, aliases, backlinks, and unlinked mentions |
| Discovery | Full-text search, `#tags`, task aggregator, and `d3-force` graph |
| Rendering | Live Preview, callouts, KaTeX math, and Mermaid diagrams |
| Footprint | Tiny FastAPI + React container with multi-vault support |

Try switching between **Edit**, **Split**, and **Preview** modes in the top bar, or open the **Graph View** to explore how these clusters connect.
