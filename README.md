<div align="center">

<img src="logo.png" alt="Rhyolite" width="360" />

<h3>A lightweight, self-hosted Markdown knowledge base for plain-file Obsidian vaults.</h3>

<p>
  Read and write directly to nested <code>.md</code> folders on disk. Zero database, zero Electron, zero remote desktop overhead.
</p>

<p>
  <img src="https://img.shields.io/badge/version-0.6.0-6366f1?style=flat-square" alt="Version 0.6.0" />
  <img src="https://img.shields.io/badge/license-AGPL--3.0-8b5cf6?style=flat-square" alt="License AGPL-3.0" />
  <img src="https://img.shields.io/badge/python-3.12+-3776ab?style=flat-square&logo=python&logoColor=white" alt="Python 3.12+" />
  <img src="https://img.shields.io/badge/react-19-087ea4?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/docker-ready-2496ed?style=flat-square&logo=docker&logoColor=white" alt="Docker Ready" />
</p>

<p>
  <a href="#features">Features</a> &middot;
  <a href="#quick-start">Quick Start</a> &middot;
  <a href="#configuration">Configuration</a> &middot;
  <a href="#local-development">Development</a> &middot;
  <a href="#api-overview">API</a> &middot;
  <a href="CHANGELOG.md">Changelog</a> &middot;
  <a href="#contributing">Contributing</a>
</p>

<br />

<img src="docs/preview.png" alt="Rhyolite workspace preview in Split mode with Mermaid diagrams and Inspector" width="100%" />

</div>

---

## Why Rhyolite?

Obsidian shines on the desktop, yet accessing your vault from another machine usually means streaming a full desktop app or syncing notes into a database-backed alternative. **Rhyolite** gives you a fast, browser-native window straight into the folders you already own:

- **No lock-in:** Edit a note in Rhyolite and Obsidian sees it immediately. Rename a file in Obsidian and Rhyolite picks it up.
- **No extra stack:** Runs as a single container with Docker Compose, with a lightweight PWA service worker for faster repeat loads.
- **Safe by default:** Atomic writes with `expected_mtime` conflict detection, in-app multi-user authentication with per-user vault isolation, upload/header hardening, and a fail-closed `READ_ONLY` mode.

---

## Features

### Writing & Obsidian Compatibility
- **CodeMirror 6 editor** with **Edit**, **Split**, and **Preview** modes, Obsidian-style **Live Preview**, **Typewriter mode**, collapsible headings, `/` slash commands, debounced auto-save, `Ctrl+S` save, and `expected_mtime` conflict protection.
- **Customizable editor:** Font family (`sans` / `serif` / `mono`), line spacing, indent width (`2` / `4`), line numbers, and spellcheck.
- **Plain-file Obsidian vaults:** Nested folders, collapsible YAML frontmatter, `[[wikilinks]]` with autocomplete and aliases, `![[image.jpg]]` and resized `![[image.jpg|320]]` embeds, callouts, and interactive task checkboxes.
- **Automatic link refactoring:** Renaming or moving a note updates `[[references]]` across your vault while preserving aliases, headings, and code blocks.
- **Table editor:** Edit Markdown tables in place in Live Preview with `Tab` / `Shift+Tab` cell navigation, `Enter` to add a row, hover row and column controls, alignment toggles, click-to-sort headers in Live Preview and Preview, CSV/TSV paste, and a contextual table toolbar. Padded column alignment on save can be turned off under **Settings > Editor**.
- **Heading shortcuts:** Press `Ctrl+Alt+1` through `Ctrl+Alt+6` for headings and `Ctrl+Alt+0` for normal text. The heading menu includes H5 and H6 and shows shortcut hints.
- **Properties & aliases:** Edit YAML frontmatter properties in the Inspector and in a collapsible inline **Properties** card in Preview/Split views, with typed fields for tags and aliases (lists), dates (date picker), true/false values (checkbox), status (select), and text. Add or remove custom keys while keeping unknown keys untouched. Aliases resolve in `[[wikilinks]]` and appear in link autocomplete and Quick Switcher.
- **Templates & Quick Capture:** Use `{{date}}`, `{{time}}`, `{{title}}`, `{{folder}}`, and `{{prompt:Field}}` placeholders inside templates, insert them with `/template`, and press `Ctrl+Shift+C` (or click the lightning icon) to append quick notes or tasks to today's daily note or a custom inbox note.

### Discovery, Visuals & Daily Workflow
- **Sidebar & Inspector:** Files (with **Pinned** & **Recent**), full-text Search (`tag:#`, `path:`, `has:task`, `before:YYYY-MM-DD`, `after:YYYY-MM-DD`, **Match case**, **Whole word**, **Saved Searches**, and **Global Search & Replace** with diff preview), Tags (with **Rename & Merge**), vault-wide Tasks aggregator, `Ctrl+K` Command Palette, multi-select in the file tree (`Ctrl`/`Shift`-click, then Move or Trash together), a **Move to...** folder picker (`Ctrl+Shift+M`), a right-click context menu on tree rows and empty areas, and an Inspector (auto-hidden on Canvas, Calendar, Graph, and PDF tabs) with **Backlinks** (expandable context snippets), **Unlinked Mentions** (one-click linkification), **Outgoing Links**, **Outline**, **Info**, and a **Local Graph** mini-pane.
- **JSON Canvas (`.canvas`):** Create, view, and edit Obsidian-compatible `.canvas` boards with text cards, live Markdown note previews (with collapsed YAML properties), images, links, groups, color presets, directional arrows, drag-to-connect ports, Undo/Redo, right-click context menu, automatic fit-to-view on open, and a vertical control rail (**Snap to grid**, **Snap to objects**, **Read-only**, zoom, undo/redo).
- **Graph & Calendar:** Interactive `d3-force` graph (Global & Local 1 to 3 hops, folder colors, tag/daily filters, timelapse playback, and a matching vertical right control rail) plus a redesigned month calendar with writing streaks, day previews, previous/today/next day navigation, ISO week numbers, and configurable daily notes (`templatesFolder`, `YYYY-MM-DD` or `YYYY/MM/YYYY-MM-DD`, auto-applied template).
- **Rich media & PDFs:** Paste (clean HTML-to-Markdown) or drag-and-drop uploads (25 MB limit, SHA-256 deduplication, opt-in PNG-to-WebP compression, and batch **WebP Image Converter** in Maintenance) with a zoomable image lightbox. PDFs open inline both as embedded `![[doc.pdf]]` cards and as dedicated tabs with **Open** and **Download**. Mermaid diagrams and KaTeX math load lazily on demand, with a full-screen diagram viewer (zoom, pan, fit, SVG download, source copy).

### Multi-Vault, Maintenance & Security
- **Multi-vault management:** Switch, create, rename, nickname, open an existing server folder as a vault, close vaults (files stay on disk), spin up a sample vault, export/import `.zip` archives, ignore sync folders (like `_gsdata_`) per vault, and restore deleted files from the dedicated **Settings > Trash** tab.
- **Vault Info & Maintenance:** Live vault metadata (location, counts, oldest file, size), **Space Usage Analyzer**, previewed **Cleanup** (trash, empty folders, reindex), **Consistency Scanner** (broken wikilinks, missing embeds, invalid frontmatter, duplicate titles, orphans, index drift) with clickable note links and safe auto-fix, and filesystem **Integrity Checks**.
- **Searchable Settings & Themes:** Grouped Settings modal with live search, searchable **Browse** folder picker modals for all folder fields (**Daily**, **Templates**, **Attachments**, **Quick capture target**, and **Ignored folders**), and redesigned **Appearance** settings (Color mode, 8 background surfaces + custom hex, and 7 accent presets + custom hex). Device-local UI prefs stay in `localStorage`; vault prefs sync to `.rhyolite/settings.json`.
- **Auth & Access Control:** First-run admin setup with `scrypt` hashes in `/data/auth.json`, **Admin** / **Member** roles, per-vault permissions (**Hidden**, **Read only**, **Read & write**), registration/login toggles, `HttpOnly` signed cookies with rate limiting, and fail-closed `READ_ONLY` mode.

---

## Quick Start

### Docker Compose

1. **Clone the repository:**

   ```bash
   git clone https://github.com/yianniscy84/rhyolite.git
   cd rhyolite
   ```

2. **Customize [docker-compose.yml](docker-compose.yml)** if needed. By default it runs in multi-vault mode (`VAULTS_DIR=/data/vaults`), mounts `./vaults`, and stores auth state and signing secret in the `rhyolite_data` volume (`/data/auth.json`, `/data/auth_secret`).

3. **Build and start:**

   ```bash
   docker compose up -d --build
   ```

4. **Open** [http://localhost:8090](http://localhost:8090) in your browser and create your first **Admin** account. You can allow/block self-registration, manage per-vault permissions, or turn login off anytime under **Settings > Account & Security**.

> **Tip:** To mount your own Obsidian vault, add it under `/data/vaults/<VaultName>` in `docker-compose.yml`, or switch to single-vault mode with `VAULT_DIR=/data/vault`.

---

## Configuration

| Variable | Default | Description |
| :--- | :--- | :--- |
| `VAULTS_DIR` | *(unset)* | Parent directory for multi-vault mode (recommended; overrides `VAULT_DIR`) |
| `VAULT_OPEN_ROOTS` | *(unset)* | Comma-separated folders that **Open existing folder** may browse and open. Unset means any folder the server can read |
| `VAULT_DIR` | `./sample_vault` (`/data/vault` in Docker) | Path to a single Markdown vault directory |
| `AUTH_FILE` | `/data/auth.json` (when `/data` exists) | Path to the persisted multi-user auth store (`scrypt` password hashes, roles, vault folders) |
| `AUTH_SECRET` | *(auto-persisted in `/data/auth_secret`)* | Optional fixed signing secret string |
| `AUTH_SECRET_FILE` | `/data/auth_secret` | Where the auto-generated secret is saved |
| `AUTH_COOKIE_SECURE` | `false` | Set `true` when serving over HTTPS (for example behind Cloudflare Tunnel) |
| `TRUST_CF_CONNECTING_IP` | `false` | Set `true` behind Cloudflare Tunnel so rate limiting uses `CF-Connecting-IP` |
| `CORS_ORIGINS` | *(disabled)* | Optional comma-separated allowed origins (same-origin needs none) |
| `READ_ONLY` | `false` | Set `true` to block all mutating API endpoints (`403`) and disable editing UI |

---

## Local Development

The project is split into a **Python 3.12 + FastAPI** backend and a **Node 22 + React 19 + Vite 8 + TypeScript 7** frontend.

<details>
<summary><strong>Backend (FastAPI, port 8090)</strong></summary>

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8090
```

Run lint and tests (unit + FastAPI integration):

```bash
cd backend
pip install -r requirements-dev.txt
python -m ruff check .
python -m pytest -v
```

</details>

<details>
<summary><strong>Frontend (React 19 + Vite 8, port 5173)</strong></summary>

```bash
cd frontend
npm ci
npm run dev
```

The Vite dev server runs on `http://localhost:5173` and proxies `/api` requests to `http://127.0.0.1:8090`.

Lint, type-check, test, and build:

```bash
cd frontend
npm run lint
npm run typecheck
npm test
npm run build
```

</details>

---

## API Overview

<details>
<summary><strong>View all REST endpoints</strong></summary>

| Group | Endpoints | Description |
| :--- | :--- | :--- |
| **System** | `GET /api/health` | Service health (minimal response when unauthenticated) |
| **Auth** | `GET /api/auth/status`, `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `PUT /api/auth/settings`, `GET\|POST /api/auth/users`, `PUT\|DELETE /api/auth/users/{username}`, `GET\|PUT /api/auth/vault-permissions` | In-app registration, cookie sessions, auth toggles, user management, and per-vault permissions |
| **Vaults** | `GET /api/vaults`, `POST /api/vaults`, `POST /api/vaults/sample`, `POST /api/vaults/select`, `POST /api/vaults/rename`, `POST /api/vaults/close`, `POST /api/vaults/reopen`, `GET /api/vaults/export`, `POST /api/vaults/import`, `DELETE /api/vaults/{name}` | Multi-vault management, sample vault creation, and `.zip` backup/import |
| **Maintenance** | `GET /api/vault/maintenance/info`, `GET /api/vault/maintenance/analyze`, `POST /api/vault/maintenance/cleanup`, `GET /api/vault/maintenance/consistency`, `POST /api/vault/maintenance/consistency/fix`, `GET /api/vault/maintenance/integrity` | Vault metadata, space analyzer, safe cleanup, consistency scan/fix, and integrity checks |
| **Trash** | `GET /api/trash`, `POST /api/trash/restore`, `POST /api/trash/purge`, `DELETE /api/trash` | List, restore, purge items older than N days (`dry_run` previews), and empty `.trash/` |
| **Tree** | `GET /api/tree`, `GET /api/notes` | Nested folder, note, and attachment tree + flat note list |
| **Notes** | `GET\|POST\|PUT\|DELETE /api/note` | Read, create, save atomically (`expected_mtime`), and delete notes |
| **Folders & Move** | `POST\|DELETE /api/folder`, `POST /api/rename` | Create/delete folders and rename/move notes (refactors wikilinks) |
| **Tasks & Templates** | `GET /api/tasks`, `POST /api/tasks/toggle`, `GET /api/templates` | Vault-wide tasks, line toggling, and configured templates listing |
| **Canvas** | `GET\|POST\|PUT /api/canvas` | Read, create, and atomically save Obsidian-compatible `.canvas` JSON files |
| **Attachments** | `POST /api/upload`, `GET /api/attachment` | Upload (SHA-256 dedupe) and serve vault attachments safely (`?inline=1` for PDFs) |
| **Settings** | `GET\|PUT /api/settings` | Read/write vault-synced settings in `.rhyolite/settings.json` |
| **Discovery** | `GET /api/tags`, `GET /api/search`, `GET /api/graph`, `POST /api/reindex` | Tags, full-text search, graph data, and manual reindex |

</details>

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

This project is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**. See [LICENSE](LICENSE) for details.

<div align="center">
  <br />
  <sub>Built for people who like their notes as plain text files in a folder.</sub>
</div>
