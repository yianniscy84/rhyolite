# Rhyolite app audit (v0.4.2)

This document consolidates the audit findings from the read-only code review across:
- Backend (FastAPI / indexer / auth / maintenance)
- Frontend/editor (CodeMirror 6 editor layer, Live Preview, Preview rendering)
- Packaging & CI/CD & containerization
- Verified against a real vault fixture (`C:\Development\Vault`) and the running container.

> **Note:** This file is generated from chat analysis; it is not a complete security review. For any critical issue, reproduce with proof + add regression tests.

**Last checked:** 2027-01-01 against `feat/v0.4.2`.

**Status summary:**
- Fixed: all items 1 through 14 and the disk update lag mitigation.
- Still open: CI gates so release tags cannot bypass tests/build (follow-up 7).

---

## Verified symptoms reported
- Markdown editor features (markdown formatting, image embeds, etc.) not working reliably.
- Disk changes not appearing immediately; vault often needs manual reindex / refresh.

---

## High-level verdict
- The largest causes of user-visible breakage are in the **frontend Live Preview layer** (regex-driven decorations and divergence from Preview).
- Disk update lag is caused by **filesystem watcher event loss** across Docker Desktop bind mounts, combined with the UI not polling for external changes.
- Several security and correctness risks exist in backend auth and vault lifecycle flows.

---

## Blockers (data loss / crash)

### 1) Cross-note autosave corruption (Frontend) - FIXED
- **Severity:** Blocker
- **Fix:** PR #5. `frontend/src/App.tsx:267` stores each pending save as `{path, content, force, mtime, vault}`. `flushSave` (`App.tsx:642`) never retargets a queued save to another note or vault, and `openNote` flushes the pending save before switching.
- **Original defect:** autosave scheduled for note A could write note A content to note B.
- **Trigger:** edit note A, quickly switch to note B within `autoSaveMs`, then autosave fires.

### 2) Preview crash on malformed percent-encoding (Frontend) - FIXED
- **Severity:** Blocker
- **Fix:** PR #5. `frontend/src/utils/markdown.ts:26` adds `safeDecodeURIComponent()`, used at `markdown.ts:114` and `:145`. Covered by `frontend/src/utils/markdown.test.ts:37`.
- **Original defect:** malformed image URLs (e.g. `100%.jpg`) could throw and blank preview.

### 3) Queued save discarded on error/conflict (Frontend) - FIXED
- **Severity:** Blocker
- **Fix:** PR #5. `frontend/src/App.tsx:719-747` preserves or re-queues the newest content on failure, `:755` handles conflicts, and `:769` retries after 3 seconds. Queued saves keep their own path, vault, and mtime.
- **Original defect:** a network error or conflict could drop newest edits and queue state.

---

## High (security / correctness)

### 4) Corrupt auth store → unauthenticated takeover (Backend) - FIXED
- **Severity:** High
- **Fix:** branch `fix/backend-auth-vault-hardening`. `backend/app/auth.py:189` (`_load_file`) distinguishes a missing file from a corrupt one. On a parse error it sets `_store_corrupt`, keeps `enabled` true and `needs_setup` false (fail closed, no automatic first-admin setup), and copies the bad file to `<auth_file>.corrupt-<timestamp>`. `_save_file()` (`auth.py:282`) and `register_first_admin()` (`auth.py:384`) refuse to write while the store is corrupt. `status_dict` exposes `store_corrupt`. Tests: `backend/tests/test_rhyolite.py:238`.

### 5) Password changes don't revoke sessions (Backend) - FIXED
- **Severity:** High
- **Fix:** branch `fix/backend-auth-vault-hardening`. Each user record now has a persisted `token_version`. `create_token()` (`backend/app/auth.py:633`) signs it as `v` into the cookie, and `verify_token()` (`auth.py:661`) rejects tokens whose version does not match. Both `admin_update_user()` (`auth.py:470`) and `update_user_credentials()` (`auth.py:509`) increment the version when the password changes, so old and stolen cookies stop working. Tokens without `v` are treated as version 0. Tests: `backend/tests/test_rhyolite.py:253`.

### 6) Per-user `vault_dir` stored but never enforced (Backend) - FIXED
- **Severity:** High
- **Fix:** commit `d5ec4f5` on `feat/v0.4.2`. `vault_dir` now names one vault folder directly under `VAULTS_DIR`, not a parent of vaults.
  - `backend/app/main.py:194` (`_scoped_vault_dir`) resolves the assigned folder and rejects paths outside `VAULTS_DIR` (containment check) and paths that are not usable directories (403).
  - Scoped users get only their vault in `/api/vaults`, cannot select another vault, and get write access to their assigned vault through the active-vault and middleware paths.
  - `backend/app/main.py:228` (`_deny_scoped_vault_management`) blocks vault create, sample, rename, close, reopen, delete, and zip import as new for scoped accounts.
  - Tests: `backend/tests/test_vault_dir_isolation.py:84-164` (7 tests: isolation, admin root access, vault list, select denial, vault management denial, write in assigned vault, containment escape denial).

### 7) Single-vault mode grants every authenticated member write access (Backend) - FIXED
- **Severity:** High
- **Fix:** branch `fix/backend-auth-vault-hardening`. The write check in `backend/app/main.py:565` now runs for all auth-enabled requests, not only when `VAULTS_DIR` is set. `_active_vault_dir_for_user()` (`main.py:424`) enforces `effective_vault_access()` for the single vault too. `_vaults_payload()` reports real access in single-vault mode. `backend/app/routers/auth.py:286` lists the single vault in vault permissions, and `:320` accepts rule updates for it, so admins can grant `read` or `write`. The Settings security tab now shows vault permissions when a single vault is present (`frontend/src/components/settings/SecurityTab.tsx`). Tests: `backend/tests/test_api.py:1244`.

### 8) Non-admin vault creation/import-as-new bypass (Backend) - FIXED
- **Severity:** High
- **Fix:** branch `fix/backend-auth-vault-hardening`. `POST /api/vaults/sample` (`backend/app/main.py:1201`) now calls `_require_admin_request()` (`main.py:246`). Zip import in `new` mode (`backend/app/routers/vault_import.py:146`) also requires admin. Tests: `backend/tests/test_api.py:1303`.

### 9) Failed zip-import overwrites destroy pre-existing files (Backend) - FIXED
- **Severity:** High
- **Fix:** branch `fix/backend-auth-vault-hardening`. `backend/app/routers/vault_import.py:260-281` extracts each entry to a temp file in the destination folder (`tempfile.mkstemp`), then swaps it in with `os.replace` only after the full entry is written and checked. Failed entries remove the temp file and keep the old file. Tests: `backend/tests/test_api.py:1353`.

---

## High (editor / rendering)

### 10) Live Preview missing Obsidian features - FIXED
- **Severity:** High
- **Fix:** PR #6. `frontend/src/components/livePreview.ts:203` (`buildDecorations`) now handles standard links, callouts, quotes, lists, and underscore emphasis, and takes the containing note folder. Regression coverage for the Preview side is in `frontend/src/utils/markdown.test.ts`.

### 11) Live Preview decoration overlap silently dropped - FIXED
- **Severity:** High
- **Fix:** branch `fix/editor-rendering-audit`. `frontend/src/components/livePreview.ts` skips overlapping replace ranges, counts skipped decorations in `droppedDecorations` (`getDroppedDecorationCount()`), and logs a warning in development builds instead of swallowing the error. `buildDecorations()` is exported for tests. Covered by `frontend/src/components/livePreview.test.ts` (5 tests: links/callouts/underscore emphasis, note-folder images, malformed percent-encoding, nested bold/italic, task checkboxes).

### 12) Relative Markdown images resolved from vault root not note folder - FIXED
- **Severity:** High
- **Fix:** PR #6. `frontend/src/utils/markdown.ts:114` and `:145` resolve relative paths against the note folder; `frontend/src/components/livePreview.ts:313` and `:336` do the same. Covered by `frontend/src/utils/markdown.test.ts:54`.

### 13) Preview preprocessing can corrupt links/URLs - FIXED
- **Severity:** High
- **Fix:** PR #6. `frontend/src/utils/markdown.ts:150` protects standard Markdown links and autolinks before wikilink/tag preprocessing. Covered by `frontend/src/utils/markdown.test.ts:75`.

### 14) Task toggling index mismatch with rendered checkbox set - FIXED
- **Severity:** High
- **Fix:** PR #6. `frontend/src/utils/markdown.ts:279` (`toggleTaskCheckbox`) now aligns with the rendered checkbox set, including blockquotes and frontmatter skipping. Covered by `frontend/src/utils/markdown.test.ts:81`.

---

## Disk update lag: confirmed root cause and mitigation

### Root cause
- inotify-based watcher misses Windows-host changes via Docker Desktop bind mounts.
- UI doesn't poll for external changes.

### Mitigation implemented
- Backend: `PollingObserver` in `backend/app/main.py:339-374` + `/api/vault-version` at `backend/app/main.py:661`.
- Frontend: polls the fingerprint (`frontend/src/App.tsx:522-549`) and refreshes tree/notes/tags/tasks when the signature changes.

---

## Changes implemented so far

- **PR #4 merged:** external disk sync fix (PollingObserver + /api/vault-version).
- **PR #5 merged:** autosave cross-note corruption + safe decode + save-queue preservation.
- **PR #6 merged:** editor rendering fixes (relative images vs note folder; embed typing; standard links/callouts; underscore emphasis; fence detection; task toggle alignment).
- **Commit `d5ec4f5`:** per-user `vault_dir` isolation as one vault folder, with access and containment checks, scoped vault management block, and isolation tests.
- **Commit `6bde793`:** graph edge contrast and line width raised for dark and light themes.
- **Branch `fix/editor-rendering-audit`:** Live Preview decoration drop reporting and tests.
- **Branch `fix/backend-auth-vault-hardening`:** audit items 4, 5, 7, 8, and 9 (corrupt auth store fail-closed backup, token epoch revocation, single-vault access enforcement, admin-only vault creation/import-as-new, atomic zip import).

---

## Follow-up work recommended

1. **Done:** Backend auth hardening: fail closed on corrupt auth (item 4) and persist token epoch revocation (item 5).
2. **Done:** Enforce per-user vault scoping (item 6, commit `d5ec4f5`).
3. **Done:** Require admin for vault creation and import-as-new (item 8).
4. **Done:** Make zip import atomic (item 9).
5. **Done:** Enforce access checks in single-vault mode (item 7).
6. **Done:** Editor regression tests. `frontend/src/utils/markdown.test.ts` covers Preview rendering; `frontend/src/components/livePreview.test.ts` covers Live Preview decorations, nested Markdown, and task checkboxes (item 11).
7. **Open:** Add CI gates so release tags cannot bypass tests/build.
