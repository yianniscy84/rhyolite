"""Rhyolite FastAPI server: plain Markdown vault API + static SPA host."""

from __future__ import annotations

import hashlib
import json
import logging
import mimetypes
import os
import re
import shutil
import tempfile
import threading
import time
import zipfile
from contextlib import asynccontextmanager
from io import BytesIO
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app.auth import AuthManager
from app.indexer import (
    VaultIndex,
    is_path_user_ignored,
    load_vault_ignored_folders,
    normalize_ignored_patterns,
    normalize_rel,
)
from app.routers.auth import router as auth_router
from app.routers.bulk_tools import router as bulk_tools_router
from app.routers.maintenance import router as maintenance_router
from app.routers.trash import move_to_trash, router as trash_router
from app.routers.vault_import import router as vault_import_router

logger = logging.getLogger("rhyolite")

_SAMPLE_VAULT_CANDIDATES = (
    Path(__file__).resolve().parents[1] / "sample_vault",  # Docker (/app/sample_vault)
    Path(__file__).resolve().parents[2] / "sample_vault",  # Local repo
)
DEFAULT_VAULT = next(
    (p for p in _SAMPLE_VAULT_CANDIDATES if p.is_dir()),
    _SAMPLE_VAULT_CANDIDATES[-1],
)
VAULT_DIR = Path(os.environ.get("VAULT_DIR", str(DEFAULT_VAULT))).resolve()
VAULTS_DIR_ENV = os.environ.get("VAULTS_DIR", "").strip()
VAULTS_DIR: Path | None = Path(VAULTS_DIR_ENV).resolve() if VAULTS_DIR_ENV else None
STATIC_DIR = Path(
    os.environ.get("STATIC_DIR", str(Path(__file__).resolve().parents[2] / "frontend" / "dist"))
).resolve()

ACTIVE_VAULT_FILE_NAME = ".rhyolite-active-vault"
HIDDEN_VAULTS_FILE_NAME = ".rhyolite-hidden-vaults"
REGISTRY_FILE_NAME = ".rhyolite-vaults.json"
_indexes: dict[Path, VaultIndex] = {}
_indexes_lock = threading.Lock()
_watchers: dict[Path, Any] = {}
_watchers_lock = threading.Lock()
_user_active_vaults: dict[str, str] = {}
_user_active_vaults_lock = threading.Lock()
auth = AuthManager()
READ_ONLY = os.environ.get("READ_ONLY", "").lower() in {"1", "true", "yes"}

PUBLIC_API_PATHS = {
    "/api/health",
    "/api/auth/status",
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/logout",
}

READ_ONLY_ALLOWED_MUTATION_PATHS = {
    "/api/auth/login",
    "/api/auth/logout",
}

VAULT_READ_ONLY_ALLOWED_MUTATION_PATHS = READ_ONLY_ALLOWED_MUTATION_PATHS | {
    "/api/vaults/select",
    "/api/vaults/sample",
    "/api/vaults/open",
    "/api/fs/browse",
    "/api/auth/settings",
}

ALLOWED_UPLOAD_EXTS = {
    ".png",
    ".jpg",
    ".jpeg",
    ".gif",
    ".webp",
    ".bmp",
    ".avif",
    ".svg",
    ".pdf",
    ".txt",
    ".csv",
    ".json",
    ".zip",
    ".mp3",
    ".mp4",
    ".wav",
    ".webm",
}

INLINE_SAFE_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".avif"}

SETTINGS_ALLOWED_KEYS = {
    "displayName",
    "livePreview",
    "autoSaveMs",
    "spellcheck",
    "editorFontFamily",
    "lineHeight",
    "lineNumbers",
    "tabSize",
    "tableAutoFormat",
    "outlineReorderEnabled",
    "dailyFolder",
    "dailyDateFormat",
    "dailyTemplate",
    "templatesFolder",
    "attachmentsFolder",
    "hideAttachmentsFolder",
    "folderNotesEnabled",
    "folderNotesHideInTree",
    "folderNotesAutoCreate",
    "ignoredFolders",
    "vaultNickname",
    "savedSearches",
    "quickCaptureTarget",
    "typewriterMode",
    "compressPastedImages",
}
SETTINGS_MAX_BYTES = 64 * 1024
UPLOAD_MAX_BYTES = 25 * 1024 * 1024
UPLOAD_CHUNK_BYTES = 1024 * 1024

SETTINGS_FILE_REL = ".rhyolite/settings.json"


def _is_mount_point(path: Path) -> bool:
    """Return True if path is a filesystem or bind mount point (including Docker Desktop 9p/drvfs)."""
    try:
        resolved = str(path.resolve())
        if os.path.ismount(resolved):
            return True
    except OSError:
        return False
    mountinfo = Path("/proc/self/mountinfo")
    if mountinfo.is_file():
        try:
            for line in mountinfo.read_text(encoding="utf-8", errors="ignore").splitlines():
                parts = line.split()
                if len(parts) >= 5:
                    # Unescape octal sequences such as \040 (space)
                    mp = parts[4].replace("\\040", " ").replace("\\011", "\t").replace("\\012", "\n").replace("\\134", "\\")
                    if mp == resolved:
                        return True
        except OSError:
            pass
    return False


def _sanitize_vault_name(raw: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._ -]", "", raw).strip(" .")
    if not cleaned or cleaned in {".", ".."} or cleaned.startswith("."):
        raise ValueError("Invalid vault name")
    return cleaned


def _read_name_list(path: Path) -> set[str]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, list):
            return {str(x) for x in data if isinstance(x, str)}
    except (OSError, json.JSONDecodeError):
        pass
    return set()


def _load_registry(scope_dir: Path | None) -> dict[str, Any]:
    """Load the vault registry: external folder vaults and closed in-root vaults.

    Migrates the legacy `.rhyolite-hidden-vaults` list into `closed` on first read.
    """
    reg: dict[str, Any] = {"external": {}, "closed": set()}
    if scope_dir is None:
        return reg
    marker = scope_dir / REGISTRY_FILE_NAME
    if marker.is_file():
        try:
            data = json.loads(marker.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                ext = data.get("external")
                if isinstance(ext, dict):
                    reg["external"] = {
                        str(k): str(v) for k, v in ext.items() if isinstance(v, str)
                    }
                closed = data.get("closed")
                if isinstance(closed, list):
                    reg["closed"] = {str(x) for x in closed if isinstance(x, str)}
        except (OSError, json.JSONDecodeError):
            pass
    legacy = scope_dir / HIDDEN_VAULTS_FILE_NAME
    if legacy.is_file():
        reg["closed"] |= _read_name_list(legacy)
        _save_registry(scope_dir, reg)
        try:
            legacy.unlink()
        except OSError:
            pass
    return reg


def _save_registry(scope_dir: Path | None, reg: dict[str, Any]) -> None:
    if scope_dir is None:
        return
    marker = scope_dir / REGISTRY_FILE_NAME
    payload = {
        "external": dict(sorted(reg["external"].items())),
        "closed": sorted(reg["closed"]),
    }
    try:
        scope_dir.mkdir(parents=True, exist_ok=True)
        marker.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    except OSError:
        pass


def _load_hidden_vaults(scope_dir: Path | None) -> set[str]:
    """Names of in-root vaults that were closed."""
    return set(_load_registry(scope_dir)["closed"])


def _save_hidden_vaults(scope_dir: Path | None, hidden: set[str]) -> None:
    if scope_dir is None:
        return
    reg = _load_registry(scope_dir)
    reg["closed"] = set(hidden)
    _save_registry(scope_dir, reg)


def _external_vault_dirs(scope_dir: Path | None) -> list[Path]:
    """Registered vault folders outside the vaults root that still exist."""
    out: list[Path] = []
    for raw in _load_registry(scope_dir)["external"].values():
        p = Path(raw)
        if p.is_dir():
            out.append(p.resolve())
    return out


def _is_external_vault(scope_dir: Path | None, vault_dir: Path) -> bool:
    if scope_dir is None:
        return False
    return scope_dir.resolve() not in vault_dir.resolve().parents


def _open_roots() -> list[Path]:
    raw = os.environ.get("VAULT_OPEN_ROOTS", "")
    return [Path(p.strip()).resolve() for p in raw.split(",") if p.strip()]


def _path_allowed_to_open(path: Path) -> bool:
    roots = _open_roots()
    if not roots:
        return True
    resolved = path.resolve()
    return any(r == resolved or r in resolved.parents for r in roots)


def _user_vaults_root(request: Request) -> Path | None:
    """Return the multi-vault root directory, or None in single-vault mode."""
    return VAULTS_DIR


def _scoped_vault_dir(request: Request) -> Path | None:
    """Return the single vault folder assigned to the current user, if any.

    A user's `vault_dir` names one vault folder directly under VAULTS_DIR, not
    a parent of vaults. Returns None when auth is off, the user is unknown, or
    the user has no vault_dir (meaning the shared root). Raises 403 when the
    stored value escapes VAULTS_DIR or cannot be used as a directory.
    """
    root = VAULTS_DIR
    if root is None or not auth.enabled:
        return None
    user = auth.current_user(request)
    if not user:
        return None
    user_vd = auth.get_vault_dir(user)
    if not user_vd:
        return None
    root_resolved = root.resolve()
    candidate = (root_resolved / user_vd).resolve()
    if candidate == root_resolved or root_resolved not in candidate.parents:
        raise HTTPException(
            status_code=403, detail="Invalid vault directory for your account"
        )
    try:
        candidate.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise HTTPException(
            status_code=403, detail="Vault directory is not accessible"
        ) from exc
    if not candidate.is_dir():
        raise HTTPException(status_code=403, detail="Vault directory is not accessible")
    return candidate


def _deny_scoped_vault_management(request: Request) -> None:
    if _scoped_vault_dir(request) is not None:
        raise HTTPException(
            status_code=403,
            detail="Vault management is not available for accounts limited to a vault folder",
        )


def _accessible_vaults(scope_dir: Path | None, user: str | None, include_hidden: bool = False) -> list[Path]:
    dirs = _discover_vaults(scope_dir, include_hidden=include_hidden)
    if scope_dir is None or not auth.enabled:
        return dirs
    # `scope_dir` already incorporates per-user vault_dir scoping in
    # multi-vault mode. Here we only apply per-vault access levels (admin
    # overrides, read vs write).
    return [d for d in dirs if auth.effective_vault_access(user, d.name) != "none"]


def _require_admin_request(request: Request) -> None:
    if auth.enabled:
        user = auth.current_user(request)
        if not user or auth.get_role(user) != "admin":
            raise HTTPException(status_code=403, detail="Admin privileges required")


def _discover_vaults(scope_dir: Path | None, include_hidden: bool = False) -> list[Path]:
    """Return list of available vault directories inside scope_dir."""
    if scope_dir is None:
        return [VAULT_DIR]
    scope_dir.mkdir(parents=True, exist_ok=True)
    in_root = [
        p.resolve()
        for p in scope_dir.iterdir()
        if p.is_dir() and not p.name.startswith(".")
    ]
    external = [p for p in _external_vault_dirs(scope_dir) if p not in in_root]
    all_dirs = sorted(in_root + external, key=lambda x: x.name.lower())
    if not all_dirs:
        fallback = (scope_dir / "Default").resolve()
        fallback.mkdir(parents=True, exist_ok=True)
        welcome = fallback / "Welcome.md"
        if not welcome.exists():
            welcome.write_text("# Welcome\n\nYour Rhyolite vault is ready.\n", encoding="utf-8")
        return [fallback]
    if include_hidden:
        return all_dirs
    hidden = _load_hidden_vaults(scope_dir)
    visible = [d for d in all_dirs if d.name not in hidden]
    return visible if visible else all_dirs


_MD_COUNT_CACHE: dict[str, tuple[float, float, int]] = {}
_MD_COUNT_TTL_SECONDS = 30.0


def _count_md_files(directory: Path) -> int:
    key = str(directory.resolve())
    try:
        dir_mtime = directory.stat().st_mtime
    except OSError:
        return 0
    now = time.monotonic()
    cached = _MD_COUNT_CACHE.get(key)
    if cached and cached[0] == dir_mtime and (now - cached[1]) < _MD_COUNT_TTL_SECONDS:
        return cached[2]

    ignored = {".obsidian", ".git", ".trash", ".rhyolite", "node_modules", "__pycache__"}
    custom_ignored_low = [p.lower() for p in load_vault_ignored_folders(directory)]
    count = 0
    for root, dirs, files in os.walk(directory):
        root_path = Path(root)
        rel_root = root_path.relative_to(directory) if root_path != directory else Path()
        dirs[:] = [
            d
            for d in dirs
            if d not in ignored
            and not d.startswith(".")
            and not is_path_user_ignored(rel_root / d, custom_ignored_low)
        ]
        count += sum(1 for f in files if f.lower().endswith(".md") and not f.startswith("."))
    _MD_COUNT_CACHE[key] = (dir_mtime, now, count)
    return count


def _active_vault_dir(scope_dir: Path | None) -> Path:
    if scope_dir is None:
        VAULT_DIR.mkdir(parents=True, exist_ok=True)
        return VAULT_DIR
    vaults = _discover_vaults(scope_dir)
    saved_name = ""
    marker = scope_dir / ACTIVE_VAULT_FILE_NAME
    if marker.is_file():
        try:
            saved_name = marker.read_text(encoding="utf-8").strip()
        except OSError:
            pass
    return next((v for v in vaults if v.name == saved_name), vaults[0])


def _set_active_vault(scope_dir: Path | None, target_dir: Path) -> VaultIndex:
    resolved = target_dir.resolve()
    resolved.mkdir(parents=True, exist_ok=True)
    if scope_dir is not None:
        try:
            (scope_dir / ACTIVE_VAULT_FILE_NAME).write_text(resolved.name, encoding="utf-8")
        except OSError:
            pass
    return _get_or_create_index(resolved)


def _start_watcher(target_dir: Path, idx: VaultIndex) -> Any | None:
    """Best-effort filesystem watcher to reindex on external edits.

    Uses a scandir snapshot loop instead of watchdog's PollingObserver: it
    prunes ignored folders and reads entry metadata without a separate stat
    call per file. Polling is deliberate because inotify gets no events for
    changes on the Windows host when the vault is a Docker Desktop bind mount.
    """
    try:
        ignored_names = {".obsidian", ".git", ".trash", ".rhyolite", "node_modules", "__pycache__"}

        def scan() -> dict[str, tuple[int, int, bool]]:
            with idx._lock:
                ignored_low = list(idx.custom_ignored_low)
            snapshot: dict[str, tuple[int, int, bool]] = {}
            stack = [Path(".")]
            while stack:
                rel_dir = stack.pop()
                base = target_dir if rel_dir == Path(".") else target_dir / rel_dir
                try:
                    with os.scandir(base) as entries:
                        for entry in entries:
                            name = entry.name
                            if name.startswith(".") or name in ignored_names:
                                continue
                            rel_str = name if rel_dir == Path(".") else f"{rel_dir.as_posix()}/{name}"
                            if ignored_low and is_path_user_ignored(Path(rel_str), ignored_low):
                                continue
                            try:
                                st = entry.stat(follow_symlinks=False)
                                is_dir = entry.is_dir(follow_symlinks=False)
                            except OSError:
                                continue
                            snapshot[rel_str] = (st.st_mtime_ns, st.st_size, is_dir)
                            if is_dir:
                                stack.append(Path(rel_str))
                except OSError:
                    continue
            return snapshot

        class _ScandirPoller:
            def __init__(self) -> None:
                self._stop = threading.Event()
                self._thread = threading.Thread(
                    target=self._run,
                    name=f"rhyolite-watch-{target_dir.name}",
                    daemon=True,
                )

            def start(self) -> None:
                self._thread.start()

            def stop(self) -> None:
                self._stop.set()

            def join(self, timeout: float | None = None) -> None:
                self._thread.join(timeout)

            def _run(self) -> None:
                previous = scan()
                while not self._stop.wait(2.0):
                    current = scan()
                    changed: set[str] = set()
                    removed: set[str] = set()
                    full = False
                    for path, (mtime, size, is_dir) in current.items():
                        old = previous.get(path)
                        if old is None:
                            if is_dir:
                                full = True
                            elif path.lower().endswith((".md", ".markdown")):
                                changed.add(path)
                            else:
                                full = True
                            continue
                        if is_dir or old[2]:
                            if is_dir != old[2]:
                                full = True
                            continue
                        if mtime != old[0] or size != old[1]:
                            if path.lower().endswith((".md", ".markdown")):
                                changed.add(path)
                            # Non-Markdown attachment edits do not affect the index.
                    for path, (_mtime, _size, old_is_dir) in previous.items():
                        if path in current:
                            continue
                        if old_is_dir:
                            full = True
                        elif path.lower().endswith((".md", ".markdown")):
                            removed.add(path)
                        else:
                            full = True
                    if full:
                        idx.reindex()
                    elif changed or removed:
                        idx.apply_external_changes(changed, removed)
                    previous = current

        poller = _ScandirPoller()
        poller.start()
        return poller
    except Exception as exc:
        logger.warning("filesystem watcher unavailable for %s: %s", target_dir, exc)
        return None


def _ensure_watcher(target_dir: Path, idx: VaultIndex) -> None:
    resolved = target_dir.resolve()
    with _watchers_lock:
        if resolved not in _watchers:
            obs = _start_watcher(resolved, idx)
            if obs is not None:
                _watchers[resolved] = obs


def _stop_watcher(target_dir: Path) -> None:
    resolved = target_dir.resolve()
    with _watchers_lock:
        obs = _watchers.pop(resolved, None)
    if obs is not None:
        try:
            obs.stop()
            obs.join(timeout=2)
        except Exception:
            pass


def _get_or_create_index(target_dir: Path) -> VaultIndex:
    resolved = target_dir.resolve()
    with _indexes_lock:
        idx = _indexes.get(resolved)
        if idx is None:
            resolved.mkdir(parents=True, exist_ok=True)
            idx = VaultIndex(resolved)
            _indexes[resolved] = idx
    _ensure_watcher(resolved, idx)
    return idx


def _drop_index(target_dir: Path) -> None:
    resolved = target_dir.resolve()
    _stop_watcher(resolved)
    with _indexes_lock:
        _indexes.pop(resolved, None)


def _active_vault_dir_for_user(request: Request) -> Path | None:
    scoped = _scoped_vault_dir(request)
    if scoped is not None:
        return scoped
    scope_dir = _user_vaults_root(request)
    if scope_dir is None:
        VAULT_DIR.mkdir(parents=True, exist_ok=True)
        if not auth.enabled:
            return VAULT_DIR
        user = auth.current_user(request)
        if auth.effective_vault_access(user, VAULT_DIR.name) == "none":
            return None
        return VAULT_DIR
    if not auth.enabled:
        return _active_vault_dir(scope_dir)
    user = auth.current_user(request)
    accessible = _accessible_vaults(scope_dir, user, include_hidden=False)
    if not accessible:
        accessible = _accessible_vaults(scope_dir, user, include_hidden=True)
    if not accessible:
        return None
    if user:
        with _user_active_vaults_lock:
            saved = _user_active_vaults.get(user.lower(), "")
        match = next((v for v in accessible if v.name == saved), None)
        if match is not None:
            return match
    if user and auth.get_role(user) == "admin":
        marker_dir = _active_vault_dir(scope_dir)
        if any(v.resolve() == marker_dir.resolve() for v in accessible):
            return marker_dir
    return accessible[0]


def _set_active_vault_for_user(request: Request, target_dir: Path) -> VaultIndex:
    scoped = _scoped_vault_dir(request)
    if scoped is not None:
        if target_dir.resolve() != scoped:
            raise HTTPException(
                status_code=403, detail="You do not have access to this vault"
            )
        user = auth.current_user(request)
        if user:
            with _user_active_vaults_lock:
                _user_active_vaults[user.lower()] = scoped.name
        return _get_or_create_index(scoped)
    scope_dir = _user_vaults_root(request)
    if not auth.enabled:
        return _set_active_vault(scope_dir, target_dir)
    resolved = target_dir.resolve()
    resolved.mkdir(parents=True, exist_ok=True)
    user = auth.current_user(request)
    if user:
        with _user_active_vaults_lock:
            _user_active_vaults[user.lower()] = resolved.name
        if auth.get_role(user) == "admin" and scope_dir is not None:
            try:
                (scope_dir / ACTIVE_VAULT_FILE_NAME).write_text(resolved.name, encoding="utf-8")
            except OSError:
                pass
    return _get_or_create_index(resolved)


def _get_index(request: Request) -> VaultIndex:
    active = _active_vault_dir_for_user(request)
    if active is None:
        raise HTTPException(status_code=403, detail="No accessible vault for your account")
    return _get_or_create_index(active)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if VAULTS_DIR is not None:
        _get_or_create_index(_active_vault_dir(VAULTS_DIR))
    else:
        _get_or_create_index(VAULT_DIR)
    try:
        yield
    finally:
        with _watchers_lock:
            observers = list(_watchers.values())
            _watchers.clear()
        for obs in observers:
            try:
                obs.stop()
                obs.join(timeout=2)
            except Exception:
                pass


app = FastAPI(title="Rhyolite", version="0.4.5", lifespan=lifespan)

CORS_ORIGINS_RAW = os.environ.get("CORS_ORIGINS", "").strip()
if CORS_ORIGINS_RAW:
    _origins = [o.strip() for o in CORS_ORIGINS_RAW.split(",") if o.strip() and o.strip() != "*"]
    if _origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=_origins,
            allow_credentials=True,
            allow_methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
            allow_headers=["Content-Type"],
        )

CONTENT_SECURITY_POLICY = (
    "default-src 'self'; "
    "img-src 'self' data: blob: https:; "
    "style-src 'self' 'unsafe-inline'; "
    "script-src 'self'; "
    "font-src 'self' data:; "
    "connect-src 'self'; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "frame-ancestors 'self'"
)


@app.middleware("http")
async def security_and_auth_middleware(request: Request, call_next):
    path = request.url.path
    if (
        (auth.enabled or auth.needs_setup)
        and path.startswith("/api/")
        and path not in PUBLIC_API_PATHS
        and request.method != "OPTIONS"
    ):
        if not auth.is_authenticated(request):
            resp = JSONResponse({"detail": "Authentication required"}, status_code=401)
            resp.headers["X-Content-Type-Options"] = "nosniff"
            resp.headers["Referrer-Policy"] = "same-origin"
            return resp
    if (
        READ_ONLY
        and path.startswith("/api/")
        and path not in READ_ONLY_ALLOWED_MUTATION_PATHS
        and request.method in {"POST", "PUT", "DELETE", "PATCH"}
    ):
        resp = JSONResponse({"detail": "Vault is in read-only mode"}, status_code=403)
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["Referrer-Policy"] = "same-origin"
        return resp
    if (
        auth.enabled
        and path.startswith("/api/")
        and path not in VAULT_READ_ONLY_ALLOWED_MUTATION_PATHS
        and request.method in {"POST", "PUT", "DELETE", "PATCH"}
    ):
        user = auth.current_user(request)
        if user and auth.get_role(user) != "admin":
            scoped = _scoped_vault_dir(request)
            active_dir = _active_vault_dir_for_user(request)
            if active_dir is None:
                resp = JSONResponse({"detail": "No accessible vault for your account"}, status_code=403)
                resp.headers["X-Content-Type-Options"] = "nosniff"
                resp.headers["Referrer-Policy"] = "same-origin"
                return resp
            if scoped is not None:
                access = "write" if active_dir.resolve() == scoped else "none"
            else:
                access = auth.effective_vault_access(user, active_dir.name)
            if access != "write":
                detail = (
                    "This vault is read-only for your account"
                    if access == "read"
                    else "No accessible vault for your account"
                )
                resp = JSONResponse({"detail": detail}, status_code=403)
                resp.headers["X-Content-Type-Options"] = "nosniff"
                resp.headers["Referrer-Policy"] = "same-origin"
                return resp
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "same-origin")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    if not path.startswith("/api/attachment"):
        response.headers.setdefault("Content-Security-Policy", CONTENT_SECURITY_POLICY)
    return response


class NoteWriteRequest(BaseModel):
    path: str
    content: str = ""
    expected_mtime: float | None = None


class TaskToggleRequest(BaseModel):
    path: str
    line: int


class RenameRequest(BaseModel):
    old_path: str
    new_path: str
    conflict: str | None = None


class FolderRequest(BaseModel):
    path: str


class VaultCreateRequest(BaseModel):
    name: str


class VaultSelectRequest(BaseModel):
    name: str


class VaultRenameRequest(BaseModel):
    old_name: str
    new_name: str


def _ensure_md_path(rel_path: str) -> str:
    norm = normalize_rel(rel_path)
    if not norm:
        raise HTTPException(status_code=400, detail="Path is required")
    if not norm.lower().endswith(".md"):
        norm = f"{norm}.md"
    return norm


app.include_router(auth_router)
app.include_router(maintenance_router)
app.include_router(bulk_tools_router)
app.include_router(trash_router)
app.include_router(vault_import_router)


@app.get("/api/health")
def health(request: Request) -> dict[str, Any]:
    if (auth.enabled or auth.needs_setup) and not auth.is_authenticated(request):
        return {"status": "ok"}
    idx = _get_index(request)
    return {
        "status": "ok",
        "vault_dir": str(idx.vault_dir),
        "note_count": len(idx.notes),
        "last_indexed": idx.last_indexed,
    }


@app.get("/api/vault-version")
def vault_version(request: Request) -> dict[str, Any]:
    """Cheap index fingerprint the UI polls to notice external (on-disk) changes."""
    return {"version": _get_index(request).signature()}


@app.get("/api/tree")
def get_tree(request: Request) -> dict[str, Any]:
    idx = _get_index(request)
    return {"tree": idx.build_tree(), "note_count": len(idx.notes)}


@app.get("/api/notes")
def list_notes(request: Request) -> dict[str, Any]:
    return {"notes": _get_index(request).list_notes()}


@app.get("/api/note")
def read_note(
    request: Request,
    path: str = Query(..., description="Relative path or note title"),
) -> dict[str, Any]:
    note = _get_index(request).get_note(path)
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    return note


@app.post("/api/note")
def create_note(body: NoteWriteRequest, request: Request) -> dict[str, Any]:
    idx = _get_index(request)
    norm = _ensure_md_path(body.path)
    try:
        full = idx.safe_path(norm)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if full.exists():
        raise HTTPException(status_code=409, detail="Note already exists")
    full.parent.mkdir(parents=True, exist_ok=True)
    full.write_text(body.content, encoding="utf-8")
    idx.upsert_note(norm)
    note = idx.get_note(norm)
    return note or {"path": norm, "content": body.content}


@app.put("/api/note")
def save_note(body: NoteWriteRequest, request: Request) -> dict[str, Any]:
    idx = _get_index(request)
    norm = _ensure_md_path(body.path)
    try:
        full = idx.safe_path(norm)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    # External-edit conflict check
    if body.expected_mtime is not None and full.is_file():
        current_mtime = full.stat().st_mtime
        if abs(current_mtime - body.expected_mtime) > 0.5:
            return JSONResponse(
                {
                    "detail": "This note was modified externally on disk.",
                    "current_mtime": current_mtime,
                    "current_content": full.read_text(encoding="utf-8", errors="replace"),
                },
                status_code=409,
            )
    full.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".rhyolite-", suffix=".tmp", dir=str(full.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(body.content)
        os.replace(tmp_name, full)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise
    idx.upsert_note(norm)
    note = idx.get_note(norm)
    return note or {"path": norm, "content": body.content}


@app.delete("/api/note")
def delete_note(request: Request, path: str = Query(...)) -> dict[str, Any]:
    idx = _get_index(request)
    norm = _ensure_md_path(path)
    try:
        full = idx.safe_path(norm)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not full.is_file():
        raise HTTPException(status_code=404, detail="Note not found")
    trashed_as = move_to_trash(idx.vault_dir, full, norm)
    idx.remove_note(norm)
    return {"deleted": norm, "trashed_as": trashed_as}


@app.post("/api/folder")
def create_folder(body: FolderRequest, request: Request) -> dict[str, Any]:
    idx = _get_index(request)
    norm = normalize_rel(body.path)
    try:
        full = idx.safe_path(norm)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    full.mkdir(parents=True, exist_ok=True)
    idx.add_folder(norm)
    return {"path": norm}


@app.delete("/api/folder")
def delete_folder(request: Request, path: str = Query(...)) -> dict[str, Any]:
    idx = _get_index(request)
    norm = normalize_rel(path)
    try:
        full = idx.safe_path(norm)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if full == idx.vault_dir or idx.vault_dir not in full.parents:
        raise HTTPException(status_code=400, detail="Invalid folder path")
    if not full.is_dir():
        raise HTTPException(status_code=404, detail="Folder not found")
    trashed_as = move_to_trash(idx.vault_dir, full, norm)
    idx.remove_path(norm)
    return {"deleted": norm, "trashed_as": trashed_as}


@app.get("/api/vaults/export")
def export_vault(request: Request) -> StreamingResponse:
    idx = _get_index(request)
    vault_dir = idx.vault_dir
    safe_name = _sanitize_filename(vault_dir.name) or "vault"
    buf = BytesIO()
    custom_ignored = load_vault_ignored_folders(vault_dir)
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(vault_dir):
            root_path = Path(root)
            rel_root = root_path.relative_to(vault_dir) if root_path != vault_dir else Path()
            dirs[:] = sorted(
                d
                for d in dirs
                if d not in {".git", ".trash", "node_modules", "__pycache__"}
                and not is_path_user_ignored(rel_root / d, custom_ignored)
            )
            for fname in sorted(files):
                if fname.endswith(".tmp") or fname.startswith(".rhyolite-"):
                    continue
                full = (root_path / fname).resolve()
                if vault_dir not in full.parents or not full.is_file():
                    continue
                arcname = full.relative_to(vault_dir).as_posix()
                zf.write(full, arcname=arcname)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}.zip"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@app.post("/api/rename")
def rename_item(body: RenameRequest, request: Request) -> dict[str, Any]:
    idx = _get_index(request)
    try:
        old_full = idx.safe_path(body.old_path)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not old_full.exists():
        raise HTTPException(status_code=404, detail="Source path not found")

    new_rel = normalize_rel(body.new_path)
    if old_full.is_file() and old_full.suffix.lower() == ".md" and not new_rel.lower().endswith(".md"):
        new_rel = f"{new_rel}.md"
    try:
        new_full = idx.safe_path(new_rel)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if new_full.exists():
        mode = (body.conflict or "fail").lower()
        if mode == "replace" and old_full.is_file() and new_full.is_file():
            new_full.unlink()
        elif mode == "keep-both":
            base_full = new_full
            counter = 2
            while new_full.exists():
                if base_full.is_dir() or old_full.is_dir():
                    candidate = base_full.with_name(f"{base_full.name} {counter}")
                else:
                    candidate = base_full.with_name(f"{base_full.stem} {counter}{base_full.suffix}")
                new_full = candidate
                counter += 1
            new_rel = new_full.relative_to(idx.vault_dir).as_posix()
        else:
            raise HTTPException(status_code=409, detail="Target already exists")

    is_md_file = old_full.is_file() and old_full.suffix.lower() == ".md"
    old_rel = normalize_rel(body.old_path)

    updated_links = 0
    if old_full.is_dir():
        # Do this before the disk rename so notes inside the moved folder can
        # still be read and rewritten at their old paths.
        updated_links = idx.rewrite_wikilinks_for_folder(old_rel, new_rel)
    new_full.parent.mkdir(parents=True, exist_ok=True)
    old_full.rename(new_full)
    if is_md_file:
        updated_links = idx.rewrite_wikilinks(old_rel, new_rel)
    # Update paths in memory instead of walking and reparsing the whole vault.
    idx.move_path(old_rel, new_rel)
    return {
        "old_path": old_rel,
        "new_path": new_rel,
        "updated_links": updated_links,
    }


@app.get("/api/tasks")
def get_tasks(request: Request, include_completed: bool = Query(False)) -> dict[str, Any]:
    return {"tasks": _get_index(request).list_tasks(include_completed=include_completed)}


@app.post("/api/tasks/toggle")
def toggle_task(body: TaskToggleRequest, request: Request) -> dict[str, Any]:
    ok = _get_index(request).toggle_task_line(body.path, body.line)
    if not ok:
        raise HTTPException(status_code=404, detail="Task not found")
    return {"ok": True}


@app.get("/api/templates")
def get_templates(request: Request) -> dict[str, Any]:
    return {"templates": _get_index(request).list_templates()}


def _sanitize_filename(raw: str) -> str:
    name = Path(raw.replace("\\", "/")).name
    name = re.sub(r"[^A-Za-z0-9._ -]", "_", name).strip(" .")
    return name or "attachment"


@app.post("/api/upload")
async def upload_attachment(
    request: Request,
    file: UploadFile = File(...),
    folder: str = Form("Attachments"),
) -> dict[str, Any]:
    idx = _get_index(request)
    clean_name = _sanitize_filename(file.filename or "image.png")
    ext = Path(clean_name).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTS:
        raise HTTPException(
            status_code=400,
            detail=f"File type '{ext or 'unknown'}' is not allowed",
        )

    norm_folder = normalize_rel(folder) if folder else ""
    rel_path = f"{norm_folder}/{clean_name}" if norm_folder else clean_name
    try:
        target = idx.safe_path(rel_path)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        stem = target.stem
        suffix = target.suffix
        stamp = int(time.time())
        clean_name = f"{stem}-{stamp}{suffix}"
        rel_path = f"{norm_folder}/{clean_name}" if norm_folder else clean_name
        target = idx.safe_path(rel_path)

    total = 0
    digest = hashlib.sha256()
    fd, tmp_name = tempfile.mkstemp(prefix=".rhyolite-upload-", suffix=".tmp", dir=str(target.parent))
    try:
        with os.fdopen(fd, "wb") as out:
            while True:
                chunk = await file.read(UPLOAD_CHUNK_BYTES)
                if not chunk:
                    break
                total += len(chunk)
                if total > UPLOAD_MAX_BYTES:
                    raise HTTPException(status_code=413, detail="File exceeds 25 MB limit")
                digest.update(chunk)
                out.write(chunk)
        upload_hash = digest.hexdigest()
        # Deduplicate against existing vault attachments of identical size & SHA-256
        existing_match: str | None = None
        for existing_rel in list(idx.attachments):
            try:
                existing_full = idx.safe_path(existing_rel)
                if not existing_full.is_file():
                    continue
                if existing_full.stat().st_size != total:
                    continue
                eh = hashlib.sha256()
                with existing_full.open("rb") as fh:
                    for block in iter(lambda: fh.read(UPLOAD_CHUNK_BYTES), b""):
                        eh.update(block)
                if eh.hexdigest() == upload_hash:
                    existing_match = existing_rel
                    break
            except (OSError, ValueError):
                continue
        if existing_match is not None:
            if os.path.exists(tmp_name):
                os.unlink(tmp_name)
            return {
                "path": existing_match,
                "filename": Path(existing_match).name,
                "size": total,
                "deduped": True,
            }
        os.replace(tmp_name, target)
    except HTTPException:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise
    idx.register_attachment(rel_path)
    return {
        "path": rel_path,
        "filename": clean_name,
        "size": total,
        "deduped": False,
    }


@app.get("/api/tags")
def get_tags(request: Request) -> dict[str, Any]:
    idx = _get_index(request)
    return {
        "tags": [
            {"tag": tag, "count": len(paths), "notes": paths}
            for tag, paths in idx.tags.items()
        ]
    }


@app.get("/api/search")
def search(
    request: Request,
    q: str = Query("", min_length=0),
    case_sensitive: bool = Query(False),
    whole_word: bool = Query(False),
) -> dict[str, Any]:
    return {
        "query": q,
        "results": _get_index(request).search(
            q,
            case_sensitive=case_sensitive,
            whole_word=whole_word,
        ),
    }


@app.get("/api/graph")
def get_graph(
    request: Request,
    center: str | None = Query(None),
    depth: int = Query(1, ge=1, le=3),
) -> dict[str, Any]:
    return _get_index(request).graph(center=center, depth=depth)


@app.get("/api/attachment")
def get_attachment(
    request: Request,
    path: str = Query(...),
    inline: bool = Query(False),
) -> FileResponse:
    found = _get_index(request).find_attachment(path)
    if not found:
        raise HTTPException(status_code=404, detail="Attachment not found")
    ext = found.suffix.lower()
    media_type, _ = mimetypes.guess_type(str(found))
    headers = {"X-Content-Type-Options": "nosniff"}
    allow_inline = ext in INLINE_SAFE_IMAGE_EXTS or (inline and ext == ".pdf")
    disposition = "inline" if allow_inline else "attachment"
    if not allow_inline:
        headers["Content-Security-Policy"] = "sandbox"
    return FileResponse(
        found,
        media_type=media_type or "application/octet-stream",
        filename=found.name,
        content_disposition_type=disposition,
        headers=headers,
    )


@app.get("/api/settings")
def get_settings(request: Request) -> dict[str, Any]:
    path = _get_index(request).vault_dir / SETTINGS_FILE_REL
    if not path.is_file():
        return {"settings": {}}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return {"settings": data if isinstance(data, dict) else {}}
    except Exception:
        return {"settings": {}}


@app.put("/api/settings")
def save_settings(body: dict[str, Any], request: Request) -> dict[str, Any]:
    settings_obj = body.get("settings", body)
    if not isinstance(settings_obj, dict):
        raise HTTPException(status_code=400, detail="settings must be a JSON object")
    unknown_keys = set(settings_obj.keys()) - SETTINGS_ALLOWED_KEYS
    if unknown_keys:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown setting key(s): {', '.join(sorted(unknown_keys))}",
        )
    if "ignoredFolders" in settings_obj:
        if not isinstance(settings_obj["ignoredFolders"], list) or not all(
            isinstance(item, str) for item in settings_obj["ignoredFolders"]
        ):
            raise HTTPException(
                status_code=400,
                detail="ignoredFolders must be a list of strings",
            )
        settings_obj = dict(settings_obj)
        settings_obj["ignoredFolders"] = normalize_ignored_patterns(settings_obj["ignoredFolders"])
    if "vaultNickname" in settings_obj:
        if not isinstance(settings_obj["vaultNickname"], str):
            raise HTTPException(
                status_code=400,
                detail="vaultNickname must be a string",
            )
        settings_obj = dict(settings_obj)
        settings_obj["vaultNickname"] = settings_obj["vaultNickname"].strip()[:48]
    serialized = json.dumps(settings_obj, indent=2, sort_keys=True)
    if len(serialized.encode("utf-8")) > SETTINGS_MAX_BYTES:
        raise HTTPException(status_code=400, detail="settings payload is too large")
    idx = _get_index(request)
    target = idx.vault_dir / SETTINGS_FILE_REL
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(".json.tmp")
    tmp.write_text(serialized, encoding="utf-8")
    os.replace(tmp, target)
    if "ignoredFolders" in settings_obj:
        idx.reload_ignored_folders()
        idx.reindex()
    return {"settings": settings_obj}


def _load_vault_nickname(vault_dir: Path) -> str:
    path = vault_dir / SETTINGS_FILE_REL
    if not path.is_file():
        return ""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("vaultNickname"), str):
            return data["vaultNickname"].strip()[:48]
    except Exception:
        pass
    return ""


def _vaults_payload(scope_dir: Path | None, request: Request | None = None) -> dict[str, Any]:
    user = auth.current_user(request) if (request is not None and auth.enabled) else None
    is_admin = (not auth.enabled) or (auth.get_role(user) == "admin")
    scoped = _scoped_vault_dir(request) if request is not None and scope_dir is not None else None
    if scoped is not None:
        idx = _get_or_create_index(scoped)
        return {
            "multi_vault": True,
            "active": scoped.name,
            "active_access": "write",
            "vaults": [
                {
                    "name": scoped.name,
                    "nickname": _load_vault_nickname(scoped),
                    "active": True,
                    "note_count": len(idx.notes),
                    "access": "write",
                }
            ],
            "hidden_vaults": [],
        }
    all_dirs = _discover_vaults(scope_dir, include_hidden=True)
    hidden = _load_hidden_vaults(scope_dir)
    visible_dirs = [d for d in all_dirs if d.name not in hidden]
    if not visible_dirs:
        visible_dirs = all_dirs
    if auth.enabled and not is_admin:
        visible_dirs = [d for d in visible_dirs if auth.effective_vault_access(user, d.name) != "none"]
        if not visible_dirs:
            visible_dirs = [d for d in all_dirs if auth.effective_vault_access(user, d.name) != "none"]
    active_dir = (
        _active_vault_dir_for_user(request)
        if request is not None
        else _active_vault_dir(scope_dir)
    )
    if active_dir is None:
        return {
            "multi_vault": scope_dir is not None,
            "active": "",
            "active_access": "none",
            "vaults": [],
            "hidden_vaults": [],
        }
    active_resolved = active_dir.resolve()
    active_access = (
        auth.effective_vault_access(user, active_resolved.name)
        if auth.enabled
        else "write"
    )
    items = []
    for d in visible_dirs:
        is_active = d.resolve() == active_resolved
        note_count = (
            len(_get_or_create_index(d).notes) if is_active else _count_md_files(d)
        )
        access = (
            auth.effective_vault_access(user, d.name)
            if auth.enabled
            else "write"
        )
        items.append(
            {
                "name": d.name,
                "nickname": _load_vault_nickname(d),
                "active": is_active,
                "note_count": note_count,
                "access": access,
                "external": _is_external_vault(scope_dir, d),
                **(
                    {"path": str(d.resolve())}
                    if is_admin and _is_external_vault(scope_dir, d)
                    else {}
                ),
            }
        )
    hidden_names: list[str] = []
    return {
        "multi_vault": scope_dir is not None,
        "active": active_resolved.name,
        "active_access": active_access,
        "vaults": items,
        "hidden_vaults": hidden_names,
    }


@app.get("/api/vaults")
def list_vaults(request: Request) -> dict[str, Any]:
    return _vaults_payload(_user_vaults_root(request), request)


@app.post("/api/vaults")
def create_vault(body: VaultCreateRequest, request: Request) -> dict[str, Any]:
    _require_admin_request(request)
    _deny_scoped_vault_management(request)
    scope_dir = _user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Multiple vaults require VAULTS_DIR to be configured.",
        )
    try:
        name = _sanitize_vault_name(body.name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    target = (scope_dir / name).resolve()
    if scope_dir not in target.parents:
        raise HTTPException(status_code=400, detail="Invalid vault path")
    if target.exists():
        raise HTTPException(status_code=409, detail="Vault already exists")
    target.mkdir(parents=True, exist_ok=True)
    welcome = target / "Welcome.md"
    welcome.write_text(
        f"# Welcome to {name}\n\nYour new Rhyolite vault is ready.\n",
        encoding="utf-8",
    )
    hidden = _load_hidden_vaults(scope_dir)
    if name in hidden:
        hidden.discard(name)
        _save_hidden_vaults(scope_dir, hidden)
    _set_active_vault_for_user(request, target)
    return _vaults_payload(scope_dir, request)


class SampleVaultCreateRequest(BaseModel):
    name: str = ""


@app.post("/api/vaults/sample")
def create_sample_vault(
    request: Request,
    body: SampleVaultCreateRequest | None = None,
) -> dict[str, Any]:
    _require_admin_request(request)
    _deny_scoped_vault_management(request)
    scope_dir = _user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Multiple vaults require VAULTS_DIR to be configured.",
        )
    base_name = "Sample"
    if body is not None and body.name.strip():
        try:
            base_name = _sanitize_vault_name(body.name)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    name = base_name
    counter = 2
    while (scope_dir / name).exists():
        name = f"{base_name}-{counter}"
        counter += 1
    target = (scope_dir / name).resolve()
    if scope_dir not in target.parents:
        raise HTTPException(status_code=400, detail="Invalid vault path")

    if DEFAULT_VAULT.is_dir():
        shutil.copytree(DEFAULT_VAULT, target)
    else:
        target.mkdir(parents=True, exist_ok=True)
        (target / "Welcome.md").write_text(
            f"# Welcome to {name}\n\nYour new Rhyolite vault is ready.\n",
            encoding="utf-8",
        )

    user = auth.current_user(request) if auth.enabled else None
    if user and auth.get_role(user) != "admin":
        auth.set_vault_access_rule(name, default="none", users={user: "write"})

    _set_active_vault_for_user(request, target)
    return _vaults_payload(scope_dir, request)


@app.post("/api/vaults/select")
def select_vault(body: VaultSelectRequest, request: Request) -> dict[str, Any]:
    scope_dir = _user_vaults_root(request)
    scoped = _scoped_vault_dir(request)
    if scoped is not None:
        if body.name != scoped.name:
            raise HTTPException(status_code=404, detail="Vault not found")
        _set_active_vault_for_user(request, scoped)
        return _vaults_payload(scope_dir, request)
    dirs = _discover_vaults(scope_dir, include_hidden=True)
    match = next((d for d in dirs if d.name == body.name), None)
    if match is None:
        raise HTTPException(status_code=404, detail="Vault not found")
    user = auth.current_user(request) if auth.enabled else None
    if scope_dir is not None and auth.enabled and auth.effective_vault_access(user, match.name) == "none":
        raise HTTPException(status_code=403, detail="You do not have access to this vault")
    is_admin = (not auth.enabled) or (auth.get_role(user) == "admin")
    if is_admin:
        hidden = _load_hidden_vaults(scope_dir)
        if match.name in hidden:
            hidden.discard(match.name)
            _save_hidden_vaults(scope_dir, hidden)
    _set_active_vault_for_user(request, match)
    return _vaults_payload(scope_dir, request)


@app.post("/api/vaults/rename")
def rename_vault(body: VaultRenameRequest, request: Request) -> dict[str, Any]:
    _require_admin_request(request)
    _deny_scoped_vault_management(request)
    scope_dir = _user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Multiple vaults require VAULTS_DIR to be configured.",
        )
    all_dirs = _discover_vaults(scope_dir, include_hidden=True)
    old_dir = next((d for d in all_dirs if d.name == body.old_name), None)
    if old_dir is None:
        raise HTTPException(status_code=404, detail="Vault not found")
    try:
        new_name = _sanitize_vault_name(body.new_name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if new_name == old_dir.name:
        return _vaults_payload(scope_dir, request)
    if _is_external_vault(scope_dir, old_dir):
        raise HTTPException(
            status_code=409,
            detail="This vault is an external folder and cannot be renamed. Set a vault nickname in Settings > Vault instead.",
        )
    new_dir = (scope_dir / new_name).resolve()
    if scope_dir not in new_dir.parents:
        raise HTTPException(status_code=400, detail="Invalid vault path")
    if new_dir.exists():
        raise HTTPException(status_code=409, detail="A vault with that name already exists")
    if _is_mount_point(old_dir):
        raise HTTPException(
            status_code=409,
            detail="This vault is a mounted folder and cannot be renamed from the UI. Set a vault nickname in Settings > Vault instead.",
        )

    active_dir = _active_vault_dir(scope_dir).resolve()
    is_active = old_dir.resolve() == active_dir
    _drop_index(old_dir)
    try:
        old_dir.rename(new_dir)
    except OSError as exc:
        logger.exception("Failed to rename vault %s -> %s: %s", old_dir.name, new_dir.name, exc)
        if is_active:
            _get_or_create_index(old_dir)
        raise HTTPException(status_code=500, detail="Failed to rename vault") from exc

    auth.rename_vault_access_rule(old_dir.name, new_dir.name)
    with _user_active_vaults_lock:
        for key, val in list(_user_active_vaults.items()):
            if val == old_dir.name:
                _user_active_vaults[key] = new_dir.name

    hidden = _load_hidden_vaults(scope_dir)
    if old_dir.name in hidden:
        hidden.discard(old_dir.name)
        hidden.add(new_dir.name)
        _save_hidden_vaults(scope_dir, hidden)

    if is_active:
        _set_active_vault_for_user(request, new_dir)
    return _vaults_payload(scope_dir, request)


def _close_vault_impl(name: str, scope_dir: Path, request: Request) -> None:
    """Remove a vault from Rhyolite's list. Files on disk are never touched."""
    visible_dirs = _discover_vaults(scope_dir, include_hidden=False)
    match = next((d for d in visible_dirs if d.name == name), None)
    if match is None:
        raise HTTPException(status_code=404, detail="Vault not found")
    if len(visible_dirs) <= 1:
        raise HTTPException(status_code=400, detail="Cannot close the last open vault")

    active = _active_vault_dir_for_user(request)
    was_active = active is not None and match.resolve() == active.resolve()
    fallback = next(d for d in visible_dirs if d.name != match.name)

    reg = _load_registry(scope_dir)
    if _is_external_vault(scope_dir, match):
        reg["external"] = {
            k: v for k, v in reg["external"].items() if Path(v).resolve() != match.resolve()
        }
    else:
        reg["closed"].add(match.name)
    _save_registry(scope_dir, reg)

    with _user_active_vaults_lock:
        for key, val in list(_user_active_vaults.items()):
            if val == match.name:
                _user_active_vaults.pop(key, None)
    _drop_index(match)
    if was_active:
        _set_active_vault_for_user(request, fallback)


@app.post("/api/vaults/close")
def close_vault(body: VaultSelectRequest, request: Request) -> dict[str, Any]:
    _require_admin_request(request)
    _deny_scoped_vault_management(request)
    scope_dir = _user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Multiple vaults require VAULTS_DIR to be configured.",
        )
    _close_vault_impl(body.name, scope_dir, request)
    return _vaults_payload(scope_dir, request)


class VaultOpenRequest(BaseModel):
    path: str


@app.post("/api/vaults/open")
def open_vault(body: VaultOpenRequest, request: Request) -> dict[str, Any]:
    _require_admin_request(request)
    _deny_scoped_vault_management(request)
    scope_dir = _user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Opening a folder requires VAULTS_DIR to be configured.",
        )
    raw = body.path.strip()
    if not raw:
        raise HTTPException(status_code=400, detail="Folder path is required")
    try:
        target = Path(raw).expanduser().resolve()
    except (OSError, RuntimeError) as exc:
        raise HTTPException(status_code=400, detail="Invalid folder path") from exc
    if not target.is_dir():
        raise HTTPException(status_code=400, detail="Folder does not exist")
    if not _path_allowed_to_open(target):
        raise HTTPException(status_code=403, detail="This folder is outside the allowed locations")
    root = scope_dir.resolve()
    if target == root or target in root.parents:
        raise HTTPException(
            status_code=400,
            detail="Cannot open the vaults folder or one of its parents as a vault",
        )
    if target.name.startswith(".") or not target.name:
        raise HTTPException(status_code=400, detail="Invalid vault folder name")

    reg = _load_registry(scope_dir)
    if root in target.parents:
        if target.parent != root:
            raise HTTPException(
                status_code=400,
                detail="Open a folder directly inside the vaults folder, or one outside it",
            )
        reg["closed"].discard(target.name)
    else:
        if any(Path(v).resolve() == target for v in reg["external"].values()):
            raise HTTPException(status_code=409, detail="This folder is already open as a vault")
        existing = {d.name for d in _discover_vaults(scope_dir, include_hidden=True)}
        if target.name in existing:
            raise HTTPException(
                status_code=409,
                detail=f"A vault named '{target.name}' already exists. Rename the folder first.",
            )
        reg["external"][target.name] = str(target)
    _save_registry(scope_dir, reg)
    _set_active_vault_for_user(request, target)
    return _vaults_payload(scope_dir, request)


@app.get("/api/fs/browse")
def browse_folders(request: Request, path: str = Query("")) -> dict[str, Any]:
    _require_admin_request(request)
    _deny_scoped_vault_management(request)
    scope_dir = _user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Opening a folder requires VAULTS_DIR to be configured.",
        )
    roots = _open_roots()
    if not path.strip():
        if roots:
            return {
                "path": "",
                "parent": None,
                "looks_like_vault": False,
                "entries": [{"name": r.name or str(r), "path": str(r)} for r in roots if r.is_dir()],
            }
        current = scope_dir.resolve()
    else:
        try:
            current = Path(path).expanduser().resolve()
        except (OSError, RuntimeError) as exc:
            raise HTTPException(status_code=400, detail="Invalid folder path") from exc
    if not current.is_dir():
        raise HTTPException(status_code=404, detail="Folder not found")
    if not _path_allowed_to_open(current):
        raise HTTPException(status_code=403, detail="This folder is outside the allowed locations")
    entries: list[dict[str, str]] = []
    looks_like_vault = False
    try:
        for p in sorted(current.iterdir(), key=lambda x: x.name.lower()):
            if p.is_dir():
                if p.name == ".obsidian":
                    looks_like_vault = True
                if not p.name.startswith("."):
                    entries.append({"name": p.name, "path": str(p.resolve())})
            elif p.suffix.lower() == ".md":
                looks_like_vault = True
            if len(entries) >= 500:
                break
    except OSError as exc:
        raise HTTPException(status_code=403, detail="Folder is not readable") from exc
    parent = current.parent
    return {
        "path": str(current),
        "parent": str(parent) if parent != current and _path_allowed_to_open(parent) else None,
        "looks_like_vault": looks_like_vault,
        "entries": entries,
    }


@app.delete("/api/vaults/{name}")
def delete_vault(name: str, request: Request) -> dict[str, Any]:
    _require_admin_request(request)
    _deny_scoped_vault_management(request)
    scope_dir = _user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Multiple vaults require VAULTS_DIR to be configured.",
        )
    all_dirs = _discover_vaults(scope_dir, include_hidden=True)
    target = next((d for d in all_dirs if d.name == name), None)
    if target is None:
        raise HTTPException(status_code=404, detail="Vault not found")
    if _is_external_vault(scope_dir, target):
        # Never delete files outside the vaults root: just unregister the folder.
        _close_vault_impl(name, scope_dir, request)
        return _vaults_payload(scope_dir, request)
    if scope_dir not in target.resolve().parents:
        raise HTTPException(status_code=400, detail="Invalid vault path")
    if len(all_dirs) <= 1:
        raise HTTPException(status_code=400, detail="Cannot delete the last vault")
    if _is_mount_point(target):
        raise HTTPException(
            status_code=409,
            detail="This vault is a mounted folder and cannot be deleted from the UI. Remove the volume mount or use Close to hide it instead.",
        )

    is_active = target.resolve() == _active_vault_dir(scope_dir).resolve()
    if is_active:
        visible = [d for d in _discover_vaults(scope_dir, include_hidden=False) if d.name != name]
        fallback = visible[0] if visible else next(d for d in all_dirs if d.name != name)
        _set_active_vault_for_user(request, fallback)

    _drop_index(target)
    try:
        shutil.rmtree(target)
    except OSError as exc:
        logger.exception("Failed to delete vault %s: %s", name, exc)
        raise HTTPException(status_code=500, detail="Failed to delete vault") from exc

    auth.delete_vault_access_rule(name)
    with _user_active_vaults_lock:
        for key, val in list(_user_active_vaults.items()):
            if val == name:
                _user_active_vaults.pop(key, None)

    hidden = _load_hidden_vaults(scope_dir)
    if name in hidden:
        hidden.discard(name)
        _save_hidden_vaults(scope_dir, hidden)
    return _vaults_payload(scope_dir, request)


@app.post("/api/reindex")
def reindex(request: Request) -> dict[str, Any]:
    idx = _get_index(request)
    idx.reindex()
    return {
        "status": "ok",
        "note_count": len(idx.notes),
        "last_indexed": idx.last_indexed,
    }


# Serve static frontend bundle if present
if STATIC_DIR.is_dir():
    assets_dir = STATIC_DIR / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        candidate = (STATIC_DIR / full_path).resolve()
        if candidate.is_file() and STATIC_DIR in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(STATIC_DIR / "index.html")
