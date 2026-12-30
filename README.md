# Rhyolite

A lightweight, self-hosted, browser-based Markdown knowledge base designed as a plain-file sibling to Obsidian. It reads and writes directly to nested `.md` vault folders on disk with zero database, Electron, or remote desktop overhead.

## Features

- **Plain-file Obsidian compatibility:** Point directly at any folder of `.md` files (nested subfolders, YAML frontmatter, attachments).
- **Editor and preview:** CodeMirror 6 editor with `Edit`, `Split`, and `Preview` modes, debounced auto-save, and `Ctrl+S` manual save.
- **Obsidian Markdown extensions:** `[[wikilinks]]` with autocomplete, `[[Target|Alias]]`, `![[image.png]]` embeds, callouts, frontmatter chips, and interactive task checkboxes.
- **Automatic link refactoring:** Renaming or moving a note updates `[[old]]` references across other notes while preserving aliases, headings, and code blocks.
- **Discovery and graph:** Nested folder tree with drag-and-drop moves, full-text search, `#tags` panel, backlinks/outgoing links inspector, `Ctrl+K` quick switcher, and an interactive Canvas force-directed graph view (Global and Local 1 to 3 hops).
- **Daily notes and templates:** One-click `Daily/YYYY-MM-DD.md` creation and note templates from `Templates/` with `{{date}}` and `{{title}}` placeholders.
- **Attachment upload:** Paste or drag-and-drop images and files directly into the editor (`POST /api/upload`).
- **Lazy-loaded diagrams and math:** Mermaid code blocks and KaTeX (`$...$`, `$$...$$`) load on demand only when a note uses them.
- **Optional authentication and read-only mode:** HMAC-SHA256 signed `HttpOnly` cookie sessions with zero external dependencies or database.
- **Themes:** Dark (default) and Light themes persisted in `localStorage`.

## Quick Start (Docker)

1. Clone the repository:

   ```bash
   git clone https://github.com/yianniscy84/rhyolite.git
   cd rhyolite
   ```

2. Review or customize [docker-compose.yml](docker-compose.yml) (by default it mounts `./sample_vault` to `/data/vault` and enables login with `admin` / `rhyolite`).

3. Build and start:

   ```bash
   docker compose up -d --build
   ```

4. Open `http://localhost:8090` in your browser.

To use your own Obsidian vault, replace `./sample_vault:/data/vault` in `docker-compose.yml` with the path to your vault folder.

## Configuration

| Variable | Default | Description |
| :--- | :--- | :--- |
| `VAULT_DIR` | `./sample_vault` (`/data/vault` in Docker) | Path to the Markdown vault directory |
| `AUTH_USERNAME` | *(unset)* | Enables login page when set together with `AUTH_PASSWORD` |
| `AUTH_PASSWORD` | *(unset)* | Password for login authentication |
| `AUTH_SECRET` | *(random per startup)* | Set a fixed secret string to keep sessions valid across restarts |
| `AUTH_COOKIE_SECURE` | `false` | Set `true` when serving over HTTPS |
| `READ_ONLY` | `false` | Set `true` to block all write endpoints (`403`) and disable editing UI |

## Local Development

### Backend

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8090
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

The Vite dev server runs on `http://localhost:5173` and proxies `/api` requests to `http://127.0.0.1:8090`.

## API Overview

- `GET /api/health` - Service health (minimal response when unauthenticated)
- `GET /api/auth/status`, `POST /api/auth/login`, `POST /api/auth/logout` - Session auth
- `GET /api/tree`, `GET /api/notes` - Folder tree and flat note list
- `GET|POST|PUT|DELETE /api/note` - Read, create, save atomically, and delete notes
- `POST|DELETE /api/folder` - Create and delete folders
- `POST /api/rename` - Rename or move notes/folders (refactors wikilinks automatically)
- `GET /api/templates` - List template notes from `Templates/`
- `POST /api/upload` - Upload attachments into the vault
- `GET /api/attachment` - Serve vault attachments safely
- `GET /api/tags`, `GET /api/search`, `GET /api/graph`, `POST /api/reindex` - Discovery and indexing

## License

See [LICENSE](LICENSE) for details.
