<div align="center">

<img src="logo.png" alt="Rhyolite" width="380" />

<h3>A lightweight, self-hosted Markdown knowledge base for plain-file Obsidian vaults.</h3>

<p>
  Read and write directly to nested <code>.md</code> folders on disk. Zero database, zero Electron, zero remote desktop overhead.
</p>

<p>
  <img src="https://img.shields.io/badge/version-0.2.2-6366f1?style=flat-square" alt="Version 0.2.2" />
  <img src="https://img.shields.io/badge/license-AGPL--3.0-8b5cf6?style=flat-square" alt="License AGPL-3.0" />
  <img src="https://img.shields.io/badge/python-3.12+-3776ab?style=flat-square&logo=python&logoColor=white" alt="Python 3.12+" />
  <img src="https://img.shields.io/badge/react-19-087ea4?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/docker-ready-2496ed?style=flat-square&logo=docker&logoColor=white" alt="Docker Ready" />
  <img src="https://img.shields.io/badge/Home%20Assistant-Add--on-18bcf2?style=flat-square&logo=homeassistant&logoColor=white" alt="Home Assistant Add-on" />
</p>

<p>
  <a href="#features">Features</a> &middot;
  <a href="#quick-start">Quick Start</a> &middot;
  <a href="#configuration">Configuration</a> &middot;
  <a href="#local-development">Development</a> &middot;
  <a href="#api-overview">API</a> &middot;
  <a href="#contributing">Contributing</a>
</p>

</div>

---

## Why Rhyolite?

Obsidian is great on the desktop, yet accessing your vault from another machine usually means streaming a full desktop app or syncing notes into a database-backed alternative. **Rhyolite** gives you a fast, browser-native window straight into the folders you already own:

- **No lock-in:** Edit a note in Rhyolite and Obsidian sees it immediately. Rename a file in Obsidian and Rhyolite picks it up.
- **No extra stack:** Runs as a single container with Docker Compose or as a Home Assistant OS add-on.
- **Safe by default:** Atomic writes with `expected_mtime` conflict detection, optional cookie auth, and a `READ_ONLY` mode.

---

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>Editor & Live Preview</h4>
      CodeMirror 6 with <strong>Edit</strong>, <strong>Split</strong>, and <strong>Preview</strong> modes, Obsidian-style Live Preview (headings, formatting, checkboxes, clickable wikilinks, inline image thumbnails), slash commands (<code>/</code>), debounced auto-save, <code>Ctrl+S</code> manual save, and conflict protection.
    </td>
    <td width="50%" valign="top">
      <h4>Obsidian Compatibility</h4>
      Plain-file vaults with nested folders, collapsible YAML frontmatter, <code>[[wikilinks]]</code> with autocomplete and aliases, <code>![[image.jpg]]</code> and resized <code>![[image.jpg|320]]</code> embeds, relative Markdown images, callouts, and interactive task checkboxes.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>Multi-Vault Management</h4>
      Point <code>VAULTS_DIR</code> at a parent folder to switch, create, rename, close/reopen (hide without deleting), and delete vaults straight from the sidebar switcher.
    </td>
    <td width="50%" valign="top">
      <h4>Automatic Link Refactoring</h4>
      Renaming or moving a note updates <code>[[old]]</code> references across the rest of your vault automatically, preserving aliases, headings, and code blocks.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>Discovery & Graph View</h4>
      Sidebar tabs for <strong>Files</strong>, <strong>Search</strong>, <strong>Tags</strong>, and a vault-wide <strong>Tasks</strong> aggregator with optimistic toggling. Right inspector with <strong>Links</strong> (Backlinks, Unlinked Mentions with one-click linkification, Outgoing Links), <strong>Outline</strong>, and <strong>Info</strong>. Includes <code>Ctrl+K</code> Command Palette and an interactive <code>d3-force</code> graph (Global and Local 1 to 3 hops, folder color-coding, legend filter, orphan toggle).
    </td>
    <td width="50%" valign="top">
      <h4>Calendar, Attachments & Extras</h4>
      Built-in month calendar for <code>YYYY-MM-DD.md</code> daily notes and <code>Templates/</code> with <code>{{date}}</code> / <code>{{title}}</code> placeholders. Paste or drag-and-drop uploads (<code>POST /api/upload</code>, 25 MB limit) with a zoomable lightbox. Mermaid diagrams and KaTeX math load on demand only when used.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>Themes & Synced Settings</h4>
      Dark, Light, and System themes synced per vault to <code>.rhyolite/settings.json</code>, with resizable sidebars remembered per browser.
    </td>
    <td width="50%" valign="top">
      <h4>Auth, Read-Only & HAOS</h4>
      Optional HMAC-SHA256 signed <code>HttpOnly</code> cookie sessions with auto-persisted <code>/data/auth_secret</code>, global <code>READ_ONLY</code> mode, and built-in Home Assistant OS add-on manifests (port <code>8090</code>, direct LAN access).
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

2. **Customize [docker-compose.yml](docker-compose.yml)** if needed. By default it runs in multi-vault mode (`VAULTS_DIR=/data/vaults`), mounts `./vaults` and `./sample_vault` (as `Sample`), persists auth state in the `rhyolite_data` volume, and enables login with `admin` / `rhyolite`.

3. **Build and start:**

   ```bash
   docker compose up -d --build
   ```

4. **Open** [http://localhost:8090](http://localhost:8090) in your browser.

> **Tip:** To mount your own Obsidian vault, add it under `/data/vaults/<VaultName>` in `docker-compose.yml`, or switch to single-vault mode with `VAULT_DIR=/data/vault`.

### Home Assistant OS Add-on

Rhyolite ships ready for Home Assistant OS (`config.yaml`, `run.sh`, `translations/en.yaml`) with direct LAN port access (`ingress: false`, port `8090`), hot backups enabled, and default vault directory `/share/rhyolite`.

---

## Configuration

| Variable | Default | Description |
| :--- | :--- | :--- |
| `VAULTS_DIR` | *(unset)* | Parent directory for multi-vault mode (recommended; overrides `VAULT_DIR`) |
| `VAULT_DIR` | `./sample_vault` (`/data/vault` in Docker) | Path to a single Markdown vault directory |
| `AUTH_USERNAME` | *(unset)* | Enables login page when set together with `AUTH_PASSWORD` |
| `AUTH_PASSWORD` | *(unset)* | Password for login authentication |
| `AUTH_SECRET` | *(auto-persisted in `/data/auth_secret`)* | Optional fixed signing secret string |
| `AUTH_SECRET_FILE` | `/data/auth_secret` | Where the auto-generated secret is saved |
| `AUTH_COOKIE_SECURE` | `false` | Set `true` when serving over HTTPS |
| `READ_ONLY` | `false` | Set `true` to block all write endpoints (`403`) and disable editing UI |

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
| **Auth** | `GET /api/auth/status`, `POST /api/auth/login`, `POST /api/auth/logout` | Cookie-based session authentication |
| **Vaults** | `GET /api/vaults`, `POST /api/vaults`, `POST /api/vaults/select`, `POST /api/vaults/rename`, `POST /api/vaults/close`, `POST /api/vaults/reopen`, `DELETE /api/vaults/{name}` | Multi-vault management |
| **Tree** | `GET /api/tree`, `GET /api/notes` | Nested folder, note, and attachment tree + flat note list |
| **Notes** | `GET\|POST\|PUT\|DELETE /api/note` | Read, create, save atomically (`expected_mtime`), and delete notes |
| **Folders & Move** | `POST\|DELETE /api/folder`, `POST /api/rename` | Create/delete folders and rename/move notes (refactors wikilinks) |
| **Tasks & Templates** | `GET /api/tasks`, `POST /api/tasks/toggle`, `GET /api/templates` | Vault-wide tasks, line toggling, and `Templates/` listing |
| **Attachments** | `POST /api/upload`, `GET /api/attachment` | Upload and serve vault attachments safely |
| **Settings** | `GET\|PUT /api/settings` | Read/write `.rhyolite/settings.json` |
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
