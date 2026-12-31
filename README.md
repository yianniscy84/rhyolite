# Rhyolite

A lightweight, self-hosted, browser-based Markdown knowledge base designed as a plain-file sibling to Obsidian. It reads and writes directly to nested `.md` vault folders on disk with zero database, Electron, or remote desktop overhead.

## Features

- **Plain-file Obsidian compatibility:** Point directly at one or more folders of `.md` files (nested subfolders, YAML frontmatter, attachments).
- **Multi-vault management:** Configure `VAULTS_DIR` to switch, create, rename, close/reopen (hide without deleting), and delete vaults directly from the sidebar switcher.
- **Editor and Live Preview:** CodeMirror 6 editor with `Edit`, `Split`, and `Preview` modes, Obsidian-style Live Preview (headings, formatting, checkboxes, clickable wikilinks, inline image thumbnails), slash commands (`/`), debounced auto-save, `Ctrl+S` manual save, and conflict protection (`expected_mtime`).
- **Obsidian Markdown extensions:** `[[wikilinks]]` with autocomplete, `[[Target|Alias]]`, `![[image.jpg]]` and resized `![[image.jpg|320]]` embeds, standard relative Markdown images (`![alt](Attachments/photo.jpg)`), callouts, collapsible frontmatter properties, and interactive task checkboxes.
- **Attachments and lightbox:** Paste or drag-and-drop images/files into the editor (`POST /api/upload`, 25 MB limit), browse attachments right in the file tree, and click any image to zoom in with download/open actions.
- **Automatic link refactoring:** Renaming or moving a note updates `[[old]]` references across other notes while preserving aliases, headings, and code blocks.
- **Discovery, inspector, and graph:**
  - Inset segmented sidebar tabs (`Files`, `Search`, `Tags`, `Tasks`) with a global task aggregator and optimistic checkbox toggling.
  - Matching right Inspector (`Links`, `Outline`, `Info`) with collapsible Backlinks, Unlinked Mentions (one-click linkification), and Outgoing Links.
  - `Ctrl+K` Command Palette (notes + quick actions) and resizable, persistent sidebars.
  - Interactive `d3-force` Graph View (Global and Local 1 to 3 hops, folder color-coding, legend filter, orphan toggle).
- **Calendar View & daily notes:** Built-in month calendar to browse, open, or create `YYYY-MM-DD.md` daily notes, plus templates from `Templates/` with `{{date}}` and `{{title}}` placeholders.
- **Lazy-loaded diagrams and math:** Mermaid code blocks and KaTeX (`$...$`, `$$...$$`) load on demand only when a note uses them.
- **Synced settings & themes:** Dark, Light, and System themes, synced per-vault to `.rhyolite/settings.json` (with per-browser sidebar widths).
- **Optional authentication and read-only mode:** HMAC-SHA256 signed `HttpOnly` cookie sessions with auto-persisted `/data/auth_secret` so "Keep me signed in" survives restarts and rebuilds.
- **Home Assistant OS ready:** Ships with `config.yaml`, `run.sh`, `translations/en.yaml`, and direct LAN port access (`ingress: false`, port `8090`).

## Quick Start (Docker)

1. Clone the repository:

   ```bash
   git clone https://github.com/yianniscy84/rhyolite.git
   cd rhyolite
   ```

2. Review or customize [docker-compose.yml](docker-compose.yml). By default it runs in multi-vault mode (`VAULTS_DIR=/data/vaults`), mounts `./vaults` and `./sample_vault` (as `Sample`), persists auth state in the `rhyolite_data` volume, and enables login with `admin` / `rhyolite`.

3. Build and start:

   ```bash
   docker compose up -d --build
   ```

4. Open `http://localhost:8090` in your browser.

To add your own Obsidian vault, mount it under `/data/vaults/<VaultName>` in `docker-compose.yml` (or use `VAULT_DIR=/data/vault` for single-vault mode).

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

## Local Development

### Backend (Python 3.12 + FastAPI)

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8090
```

Run backend lint and tests (unit + FastAPI integration tests):

```bash
cd backend
pip install -r requirements-dev.txt
python -m ruff check .
python -m pytest -v
```

### Frontend (Node 22 + React 19 + Vite 8 + TypeScript 7)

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

## API Overview

- `GET /api/health` - Service health (minimal response when unauthenticated)
- `GET /api/auth/status`, `POST /api/auth/login`, `POST /api/auth/logout` - Session auth
- `GET /api/vaults`, `POST /api/vaults`, `POST /api/vaults/select`, `POST /api/vaults/rename`, `POST /api/vaults/close`, `POST /api/vaults/reopen`, `DELETE /api/vaults/{name}` - Multi-vault management
- `GET /api/tree`, `GET /api/notes` - Nested folder, note, and attachment tree + flat note list
- `GET|POST|PUT|DELETE /api/note` - Read, create, save atomically (with `expected_mtime` conflict detection), and delete notes
- `POST|DELETE /api/folder` - Create and delete folders
- `POST /api/rename` - Rename or move notes/folders (refactors wikilinks automatically)
- `GET /api/tasks`, `POST /api/tasks/toggle` - Vault-wide task list and line toggling
- `GET /api/templates` - List template notes from `Templates/`
- `POST /api/upload`, `GET /api/attachment` - Upload and serve vault attachments safely
- `GET|PUT /api/settings` - Read/write `.rhyolite/settings.json`
- `GET /api/tags`, `GET /api/search`, `GET /api/graph`, `POST /api/reindex` - Discovery and indexing

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

This project is licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See [LICENSE](LICENSE) for details.
