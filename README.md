<div align="center">

<img src="logo.png" alt="Rhyolite" width="360" />

<h3>A lightweight, self-hosted Markdown knowledge base for plain-file Obsidian vaults.</h3>

<p>
  Read and write directly to nested <code>.md</code> folders on disk. Zero database, zero Electron, zero remote desktop overhead.
</p>

<p>
  <img src="https://img.shields.io/badge/version-0.4.0-6366f1?style=flat-square" alt="Version 0.4.0" />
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

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>Editor &amp; Live Preview</h4>
      CodeMirror 6 with <strong>Edit</strong>, <strong>Split</strong>, and <strong>Preview</strong> modes, Obsidian-style Live Preview (headings, formatting, checkboxes, clickable wikilinks, inline image thumbnails), slash commands (<code>/</code>), debounced auto-save, <code>Ctrl+S</code> manual save, conflict protection, and configurable font family (sans/serif/mono), line spacing, indent width, and line numbers.
    </td>
    <td width="50%" valign="top">
      <h4>Obsidian Compatibility</h4>
      Plain-file vaults with nested folders, collapsible YAML frontmatter, <code>[[wikilinks]]</code> with autocomplete and aliases, <code>![[image.jpg]]</code> and resized <code>![[image.jpg|320]]</code> embeds, relative Markdown images, callouts, and interactive task checkboxes.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>Multi-Vault Management</h4>
      Point <code>VAULTS_DIR</code> at a parent folder to switch, create, rename, assign vault nicknames, close/reopen (hide without deleting), spin up a fresh sample vault, export/import <code>.zip</code> archives, ignore sync folders (like <code>_gsdata_</code>) per vault, and recover deleted notes from the dedicated <strong>Settings &gt; Trash</strong> tab.
    </td>
    <td width="50%" valign="top">
      <h4>Vault Info &amp; Maintenance</h4>
      Inspect live vault metadata (location, note/attachment counts, oldest file date, disk size), run a <strong>Space Usage Analyzer</strong> (category breakdown + largest files), perform safe <strong>Cleanup</strong> (previewed trash &amp; empty-folder removal + reindex), scan <strong>Consistency Issues</strong> (broken wikilinks, missing embeds, invalid frontmatter, duplicate titles, orphan notes, index drift) with clickable note links and safe auto-fix, and run filesystem <strong>Integrity Checks</strong>.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>Discovery &amp; Graph View</h4>
      Sidebar tabs for <strong>Files</strong> (with <strong>Pinned</strong> &amp; <strong>Recent</strong> notes), <strong>Search</strong> (inline <code>tag:#</code>, <code>path:</code>, <code>has:task</code> filters + keyboard navigation), <strong>Tags</strong>, and a vault-wide <strong>Tasks</strong> aggregator (grouped by note with quick filter &amp; optimistic toggling). Right inspector with <strong>Links</strong> (Backlinks, Unlinked Mentions with one-click linkification, Outgoing Links), <strong>Outline</strong>, and <strong>Info</strong>. Includes <code>Ctrl+K</code> Command Palette and an interactive <code>d3-force</code> graph (Global and Local 1 to 3 hops, folder color-coding, legend filter, orphan toggle).
    </td>
    <td width="50%" valign="top">
      <h4>Calendar, Diagrams &amp; Extras</h4>
      Built-in month calendar with day preview panel, writing streaks, quick month/year jump, ISO week numbers, and customizable daily notes (<code>templatesFolder</code>, <code>YYYY-MM-DD</code> or <code>YYYY/MM/YYYY-MM-DD</code>, auto-applied template). Paste or drag-and-drop uploads (<code>POST /api/upload</code>, 25 MB limit) with a zoomable lightbox. Mermaid diagrams and KaTeX math load lazily on demand, and diagrams open in an interactive full-screen viewer with zoom, pan, fit-to-screen, SVG download, and a source panel.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>Themes, Searchable Settings &amp; Sync Split</h4>
      Grouped Settings modal with live <strong>Search settings</strong> filtering and 6 color palettes (Indigo, Emerald, Sky, Violet, Rose, Amber). <strong>Device-local</strong> preferences (theme, palette, language, font size, column width, default view mode, sidebar widths) stay per browser in <code>localStorage</code>; <strong>vault-synced</strong> preferences save to <code>.rhyolite/settings.json</code>.
    </td>
    <td width="50%" valign="top">
      <h4>Auth, Users &amp; Permissions</h4>
      In-app first-run admin setup with <code>scrypt</code>-hashed accounts in <code>/data/auth.json</code>, <strong>Admin</strong> / <strong>Member</strong> roles, per-vault permissions (<strong>Hidden</strong>, <strong>Read only</strong>, <strong>Read &amp; write</strong>), toggles under <strong>Settings &gt; Account &amp; Security</strong> to disable sign-in or allow/block self-registration, HMAC-SHA256 <code>HttpOnly</code> cookies with login rate limiting and logout revocation, and fail-closed <code>READ_ONLY</code> mode.
    </td>
  </tr>
</table>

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
| **Trash** | `GET /api/trash`, `POST /api/trash/restore`, `DELETE /api/trash` | List, restore, and empty `.trash/` |
| **Tree** | `GET /api/tree`, `GET /api/notes` | Nested folder, note, and attachment tree + flat note list |
| **Notes** | `GET\|POST\|PUT\|DELETE /api/note` | Read, create, save atomically (`expected_mtime`), and delete notes |
| **Folders & Move** | `POST\|DELETE /api/folder`, `POST /api/rename` | Create/delete folders and rename/move notes (refactors wikilinks) |
| **Tasks & Templates** | `GET /api/tasks`, `POST /api/tasks/toggle`, `GET /api/templates` | Vault-wide tasks, line toggling, and configured templates listing |
| **Attachments** | `POST /api/upload`, `GET /api/attachment` | Upload and serve vault attachments safely |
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
