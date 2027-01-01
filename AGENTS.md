# AGENTS.md

This file provides guidance to agents when working with code in this repository.

## Commands (Verified)

- **Backend lint & tests** (from `backend/`, Python 3.12):
  - Lint: `python -m ruff check .`
  - All tests: `python -m pytest -v`
  - Single test file: `python -m pytest tests/test_maintenance.py -v`
- **Frontend lint, typecheck, test, build** (from `frontend/`, Node 22):
  - Lint: `npm run lint` (`oxlint src`)
  - Typecheck: `npm run typecheck` (`tsc --noEmit`)
  - All tests: `npm test` (`vitest run`)
  - Single test file: `npx vitest run src/i18n/i18n.test.ts`
  - Build: `npm run build` (`tsc -b && vite build`)
- **Local Docker rebuild & restart** (from repo root):
  - `docker compose up -d --build` (serves on `http://localhost:8090`)

## Repo Map (Non-Obvious Only)

- `backend/app/main.py` - FastAPI entrypoint, vault switching, static SPA host, and `SETTINGS_ALLOWED_KEYS`.
- `backend/app/indexer.py` - In-memory `VaultIndex` (notes, links, tags, tasks, attachments, ignored folders).
- `backend/app/routers/` - Feature routers (`auth.py`, `maintenance.py`, `trash.py`, `vault_import.py`).
- `frontend/src/utils/settings.ts` - `APP_VERSION`, `THEME_PALETTES`, and device-local vs. vault-synced settings split.
- `frontend/src/components/settings/` - Modular Settings tabs (`VaultTab`, `TrashTab`, `BackupTab`, `MaintenanceTab`, `SecurityTab`).
- `frontend/src/i18n/locales/` - `en.json` and `el.json` (100% key parity enforced by `i18n.test.ts`).
- `sample_vault/` - Bundled starter vault copied to `/app/sample_vault` in Docker and seeded on demand.
- `docker-compose.override.yml` - Local-only volume overrides; keep untracked and never commit.

## Invariants & Footguns

- **Rebuild Docker after every code change:** run `docker compose up -d --build` from the repo root after any code edit, then check `/api/health`. Do not wait to be asked.

- **Version bump locations:** Update all three together: `frontend/package.json`, `frontend/src/utils/settings.ts` (`APP_VERSION`), and `backend/app/main.py` (`FastAPI(version=...)`).
- **Docker `sample_vault` path:** Inside the image, `main.py` is `/app/app/main.py` (`parents[1] / "sample_vault"`), not `parents[2]`.
- **Docker Desktop (WSL2) mounts:** SMB UNC paths and Google Drive virtual drives mount as empty directories; bind local NTFS paths only.
- **Keep Docker running as `root`:** Required for HAOS `/share/rhyolite` bind-mount compatibility.
- **Settings split:** Device-local preferences (`theme`, `palette`, `language`, font size, widths, view mode) live in `localStorage`; vault-synced preferences live in `.rhyolite/settings.json`. Do not re-couple them.
- **Non-blocking indexing:** Keep disk walks and parsing outside `VaultIndex._lock`; concurrent `reindex()` calls must coalesce. For single/batch attachment trashing, update `idx.attachments` directly instead of triggering a full reindex.
- **i18n parity:** Add every new UI string to both `en.json` and `el.json`; `i18n.test.ts` fails on any key mismatch.
- **Tailwind v4 `divide-y`:** Always specify `divide-[var(--border-subtle)]` explicitly; inline `borderColor` on the parent does not style child dividers.
- **CommonMark HTML blocks:** Standalone `<img>` tags swallow immediately following non-blank lines; keep a trailing blank line after `![[...]]`.
- **Releases:** Pushing a `v*` tag triggers `.github/workflows/release.yml`, extracting notes from `## [X.Y.Z]` in `CHANGELOG.md`.

## Where Changes Go

- New backend routes belong in `backend/app/routers/<feature>.py` and are registered in `backend/app/main.py`.
- New Settings sections go under `frontend/src/components/settings/` and are wired into `SettingsModal.tsx` (including search `keywords`).
- Standalone HAOS add-on packaging lives in the sibling repo `C:\Development\HA\hassio-addons\rhyolite`.
