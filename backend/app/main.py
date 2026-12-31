"""Rhyolite FastAPI server: plain Markdown vault API + static SPA host."""

from __future__ import annotations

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

from fastapi import FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app.auth import COOKIE_NAME, AuthManager
from app.indexer import VaultIndex, normalize_rel

logger = logging.getLogger("rhyolite")

DEFAULT_VAULT = Path(__file__).resolve().parents[2] / "sample_vault"
VAULT_DIR = Path(os.environ.get("VAULT_DIR", str(DEFAULT_VAULT))).resolve()
VAULTS_DIR_ENV = os.environ.get("VAULTS_DIR", "").strip()
VAULTS_DIR: Path | None = Path(VAULTS_DIR_ENV).resolve() if VAULTS_DIR_ENV else None
STATIC_DIR = Path(
    os.environ.get("STATIC_DIR", str(Path(__file__).resolve().parents[2] / "frontend" / "dist"))
).resolve()

ACTIVE_VAULT_FILE_NAME = ".rhyolite-active-vault"
HIDDEN_VAULTS_FILE_NAME = ".rhyolite-hidden-vaults"
_indexes: dict[Path, VaultIndex] = {}
_indexes_lock = threading.Lock()
_watchers: dict[Path, Any] = {}
_watchers_lock = threading.Lock()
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
    "theme",
    "palette",
    "displayName",
    "editorFontSize",
    "contentMaxWidth",
    "defaultViewMode",
    "livePreview",
    "autoSaveMs",
    "spellcheck",
    "dailyFolder",
    "attachmentsFolder",
    "leftWidth",
    "rightWidth",
}
SETTINGS_MAX_BYTES = 64 * 1024
UPLOAD_MAX_BYTES = 25 * 1024 * 1024
UPLOAD_CHUNK_BYTES = 1024 * 1024

SETTINGS_FILE_REL = ".rhyolite/settings.json"


def _sanitize_vault_name(raw: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._ -]", "", raw).strip(" .")
    if not cleaned or cleaned in {".", ".."} or cleaned.startswith("."):
        raise ValueError("Invalid vault name")
    return cleaned


def _load_hidden_vaults(scope_dir: Path | None) -> set[str]:
    if scope_dir is None:
        return set()
    marker = scope_dir / HIDDEN_VAULTS_FILE_NAME
    if not marker.is_file():
        return set()
    try:
        data = json.loads(marker.read_text(encoding="utf-8"))
        if isinstance(data, list):
            return {str(x) for x in data if isinstance(x, str)}
    except (OSError, json.JSONDecodeError):
        pass
    return set()


def _save_hidden_vaults(scope_dir: Path | None, hidden: set[str]) -> None:
    if scope_dir is None:
        return
    marker = scope_dir / HIDDEN_VAULTS_FILE_NAME
    try:
        scope_dir.mkdir(parents=True, exist_ok=True)
        marker.write_text(json.dumps(sorted(hidden), indent=2), encoding="utf-8")
    except OSError:
        pass


def _user_vaults_root(request: Request) -> Path | None:
    """Return the multi-vault root directory for the current user, or None in single-vault mode."""
    if VAULTS_DIR is None:
        return None
    if not auth.enabled:
        return VAULTS_DIR
    user = auth.current_user(request)
    rel_dir = auth.get_vault_dir(user)
    if not rel_dir:
        return VAULTS_DIR
    scoped = (VAULTS_DIR / rel_dir).resolve()
    if VAULTS_DIR not in scoped.parents:
        return VAULTS_DIR
    scoped.mkdir(parents=True, exist_ok=True)
    return scoped


def _discover_vaults(scope_dir: Path | None, include_hidden: bool = False) -> list[Path]:
    """Return list of available vault directories inside scope_dir."""
    if scope_dir is None:
        return [VAULT_DIR]
    scope_dir.mkdir(parents=True, exist_ok=True)
    all_dirs = [
        p.resolve()
        for p in sorted(scope_dir.iterdir(), key=lambda x: x.name.lower())
        if p.is_dir() and not p.name.startswith(".")
    ]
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


def _count_md_files(directory: Path) -> int:
    ignored = {".obsidian", ".git", ".trash", ".rhyolite", "node_modules", "__pycache__"}
    count = 0
    for _root, dirs, files in os.walk(directory):
        dirs[:] = [d for d in dirs if d not in ignored and not d.startswith(".")]
        count += sum(1 for f in files if f.lower().endswith(".md") and not f.startswith("."))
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
    """Best-effort filesystem watcher to reindex on external edits."""
    try:
        from watchdog.events import FileSystemEventHandler
        from watchdog.observers import Observer

        class _DebouncedHandler(FileSystemEventHandler):
            def __init__(self) -> None:
                self._timer: threading.Timer | None = None
                self._lock = threading.Lock()

            def _trigger(self) -> None:
                with self._lock:
                    if self._timer is not None:
                        self._timer.cancel()
                    self._timer = threading.Timer(0.4, idx.reindex)
                    self._timer.daemon = True
                    self._timer.start()

            def on_any_event(self, event: Any) -> None:
                src = str(getattr(event, "src_path", ""))
                if "/." in src or "\\." in src:
                    return
                if getattr(event, "is_directory", False) or src.lower().endswith(".md"):
                    self._trigger()

        observer = Observer()
        observer.schedule(_DebouncedHandler(), str(target_dir), recursive=True)
        observer.daemon = True
        observer.start()
        return observer
    except Exception:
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


def _get_index(request: Request) -> VaultIndex:
    scope_dir = _user_vaults_root(request)
    return _get_or_create_index(_active_vault_dir(scope_dir))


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


app = FastAPI(title="Rhyolite", version="0.3.0", lifespan=lifespan)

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
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "same-origin")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    if not path.startswith("/api/attachment"):
        response.headers.setdefault("Content-Security-Policy", CONTENT_SECURITY_POLICY)
    return response


class LoginRequest(BaseModel):
    username: str
    password: str
    remember: bool = False


class RegisterRequest(BaseModel):
    username: str
    password: str
    remember: bool = True


class AuthSettingsRequest(BaseModel):
    enabled: bool | None = None
    allow_registration: bool | None = None
    current_password: str | None = None
    new_username: str | None = None
    new_password: str | None = None


class UserCreateRequest(BaseModel):
    username: str
    password: str
    role: str = "member"
    vault_dir: str | None = None


class UserUpdateRequest(BaseModel):
    role: str | None = None
    vault_dir: str | None = None
    new_password: str | None = None


class TrashItemRequest(BaseModel):
    name: str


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


def _require_admin(request: Request) -> None:
    if auth.enabled:
        user = auth.current_user(request)
        if not user or auth.get_role(user) != "admin":
            raise HTTPException(status_code=403, detail="Admin privileges required")


@app.get("/api/auth/status")
def auth_status(request: Request) -> dict[str, Any]:
    return auth.status_dict(request, read_only=READ_ONLY)


def _get_client_ip(request: Request) -> str:
    if os.environ.get("TRUST_CF_CONNECTING_IP", "").lower() in {"1", "true", "yes"}:
        cf_ip = request.headers.get("cf-connecting-ip", "").strip()
        if cf_ip:
            return cf_ip
    return request.client.host if request.client else "unknown"


@app.post("/api/auth/register")
def auth_register(body: RegisterRequest, request: Request, response: Response) -> dict[str, Any]:
    if READ_ONLY:
        raise HTTPException(status_code=403, detail="Vault is in read-only mode")
    if auth.needs_setup:
        try:
            user = auth.register_first_admin(body.username, body.password)
        except FileExistsError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    elif auth.allow_registration:
        client_ip = _get_client_ip(request)
        limited, retry_after = auth.limiter.is_limited(client_ip)
        if limited:
            raise HTTPException(
                status_code=429,
                detail="Too many attempts. Try again later.",
                headers={"Retry-After": str(retry_after)},
            )
        try:
            user = auth.register_member(body.username, body.password)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except FileExistsError as exc:
            auth.limiter.record_failure(client_ip)
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    else:
        raise HTTPException(status_code=403, detail="New user registration is disabled")
    auth.set_session_cookie(response, user["username"], remember=body.remember)
    return {"authenticated": True, "username": user["username"], "role": user["role"]}


@app.post("/api/auth/login")
def auth_login(body: LoginRequest, request: Request, response: Response) -> dict[str, Any]:
    if auth.needs_setup:
        raise HTTPException(status_code=400, detail="Create an account first")
    if not auth.enabled:
        return {"authenticated": True, "username": None, "role": "admin"}
    client_ip = _get_client_ip(request)
    limited, retry_after = auth.limiter.is_limited(client_ip)
    if limited:
        raise HTTPException(
            status_code=429,
            detail="Too many failed login attempts. Try again later.",
            headers={"Retry-After": str(retry_after)},
        )
    if not auth.verify_credentials(body.username, body.password):
        auth.limiter.record_failure(client_ip)
        raise HTTPException(status_code=401, detail="Invalid username or password")
    auth.limiter.reset(client_ip)
    found = auth._find_user(body.username.strip())
    actual_user = found["username"] if found else body.username.strip()
    auth.set_session_cookie(response, actual_user, remember=body.remember)
    return {
        "authenticated": True,
        "username": actual_user,
        "role": auth.get_role(actual_user),
    }


@app.post("/api/auth/logout")
def auth_logout(request: Request, response: Response) -> dict[str, Any]:
    auth.revoke_token(request.cookies.get(COOKIE_NAME))
    auth.clear_session_cookie(response)
    return {"authenticated": False}


@app.put("/api/auth/settings")
def update_auth_settings(
    body: AuthSettingsRequest,
    request: Request,
    response: Response,
) -> dict[str, Any]:
    if auth.needs_setup:
        raise HTTPException(status_code=400, detail="Create an account first")

    current_user = auth.current_user(request)
    client_ip = _get_client_ip(request)

    def _verify_current_password() -> None:
        assert current_user is not None
        limited, retry_after = auth.limiter.is_limited(client_ip)
        if limited:
            raise HTTPException(
                status_code=429,
                detail="Too many failed attempts. Try again later.",
                headers={"Retry-After": str(retry_after)},
            )
        if not body.current_password or not auth.verify_credentials(current_user, body.current_password):
            auth.limiter.record_failure(client_ip)
            raise HTTPException(status_code=401, detail="Current password is incorrect")
        auth.limiter.reset(client_ip)

    if body.new_username is not None or body.new_password is not None:
        if not auth.enabled or not current_user:
            raise HTTPException(status_code=400, detail="Sign in while authentication is enabled to change credentials")
        _verify_current_password()
        try:
            updated = auth.update_user_credentials(
                current_user,
                new_username=body.new_username,
                new_password=body.new_password,
            )
        except FileExistsError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        auth.set_session_cookie(response, updated["username"], remember=True)
        current_user = updated["username"]

    if body.allow_registration is not None:
        _require_admin(request)
        auth.set_allow_registration(body.allow_registration)

    if body.enabled is not None:
        if auth.enabled:
            _require_admin(request)
            if not body.enabled:
                _verify_current_password()
        try:
            auth.set_enabled(body.enabled)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if not body.enabled:
            auth.revoke_token(request.cookies.get(COOKIE_NAME))
            auth.clear_session_cookie(response)

    status = auth.status_dict(request, read_only=READ_ONLY)
    if auth.enabled and current_user and body.enabled is not False:
        status["authenticated"] = True
        status["username"] = current_user
        status["role"] = auth.get_role(current_user)
    return status


@app.get("/api/auth/users")
def list_auth_users(request: Request) -> dict[str, Any]:
    _require_admin(request)
    return {"users": auth.list_users()}


@app.post("/api/auth/users")
def create_auth_user(body: UserCreateRequest, request: Request) -> dict[str, Any]:
    _require_admin(request)
    try:
        user = auth.add_user(body.username, body.password, role=body.role, vault_dir=body.vault_dir)
    except FileExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"user": user, "users": auth.list_users()}


@app.put("/api/auth/users/{username}")
def update_auth_user(username: str, body: UserUpdateRequest, request: Request) -> dict[str, Any]:
    _require_admin(request)
    try:
        user = auth.admin_update_user(
            username,
            role=body.role,
            vault_dir=body.vault_dir,
            new_password=body.new_password,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"user": user, "users": auth.list_users()}


@app.delete("/api/auth/users/{username}")
def delete_auth_user(username: str, request: Request) -> dict[str, Any]:
    _require_admin(request)
    try:
        auth.delete_user(username)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"users": auth.list_users()}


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


def _move_to_trash(vault_dir: Path, full: Path, rel_path: str) -> str:
    """Move a note or folder into vault_dir/.trash/ preserving name + timestamp on collision."""
    trash_dir = (vault_dir / ".trash").resolve()
    trash_dir.mkdir(parents=True, exist_ok=True)
    # Encode relative path safely using __ separator so restore knows original path
    safe_base = normalize_rel(rel_path).replace("/", "__")
    dest = (trash_dir / safe_base).resolve()
    if trash_dir not in dest.parents:
        raise ValueError("Invalid trash target")
    if dest.exists():
        stamp = int(time.time())
        if full.is_file():
            dest = (trash_dir / f"{dest.stem}-{stamp}{dest.suffix}").resolve()
        else:
            dest = (trash_dir / f"{dest.name}-{stamp}").resolve()
    shutil.move(str(full), str(dest))
    return dest.name


def _trash_safe_entry(vault_dir: Path, name: str) -> Path:
    if not name or "/" in name or "\\" in name or name in {".", ".."} or name.startswith("."):
        raise ValueError("Invalid trash item name")
    trash_dir = (vault_dir / ".trash").resolve()
    target = (trash_dir / name).resolve()
    if trash_dir not in target.parents:
        raise ValueError("Invalid trash item path")
    return target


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
    trashed_as = _move_to_trash(idx.vault_dir, full, norm)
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
    idx.reindex()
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
    trashed_as = _move_to_trash(idx.vault_dir, full, norm)
    idx.reindex()
    return {"deleted": norm, "trashed_as": trashed_as}


@app.get("/api/trash")
def list_trash(request: Request) -> dict[str, Any]:
    idx = _get_index(request)
    trash_dir = idx.vault_dir / ".trash"
    if not trash_dir.is_dir():
        return {"items": []}
    items = []
    for entry in sorted(trash_dir.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
        if entry.name.startswith("."):
            continue
        stat = entry.stat()
        items.append(
            {
                "name": entry.name,
                "display_path": entry.name.replace("__", "/"),
                "type": "folder" if entry.is_dir() else "file",
                "size": stat.st_size if entry.is_file() else 0,
                "deleted_at": stat.st_mtime,
            }
        )
    return {"items": items}


@app.post("/api/trash/restore")
def restore_trash(body: TrashItemRequest, request: Request) -> dict[str, Any]:
    idx = _get_index(request)
    try:
        src = _trash_safe_entry(idx.vault_dir, body.name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not src.exists():
        raise HTTPException(status_code=404, detail="Trash item not found")
    rel_guess = body.name.replace("__", "/")
    try:
        dest = idx.safe_path(rel_guess)
    except ValueError:
        dest = idx.safe_path(src.name)
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists():
        stamp = int(time.time())
        if src.is_file():
            dest = dest.with_name(f"{dest.stem}-restored-{stamp}{dest.suffix}")
        else:
            dest = dest.with_name(f"{dest.name}-restored-{stamp}")
    shutil.move(str(src), str(dest))
    idx.reindex()
    return {"restored": dest.relative_to(idx.vault_dir).as_posix()}


@app.delete("/api/trash")
def empty_trash(request: Request) -> dict[str, Any]:
    idx = _get_index(request)
    trash_dir = (idx.vault_dir / ".trash").resolve()
    if trash_dir.is_dir() and idx.vault_dir in trash_dir.parents:
        shutil.rmtree(trash_dir)
    return {"emptied": True}


@app.get("/api/vaults/export")
def export_vault(request: Request) -> StreamingResponse:
    idx = _get_index(request)
    vault_dir = idx.vault_dir
    safe_name = _sanitize_filename(vault_dir.name) or "vault"
    buf = BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(vault_dir):
            dirs[:] = sorted(d for d in dirs if d not in {".git", ".trash", "node_modules", "__pycache__"})
            root_path = Path(root)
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
        raise HTTPException(status_code=409, detail="Target already exists")

    is_md_file = old_full.is_file() and old_full.suffix.lower() == ".md"
    old_rel = normalize_rel(body.old_path)

    new_full.parent.mkdir(parents=True, exist_ok=True)
    old_full.rename(new_full)
    updated_links = 0
    if is_md_file:
        updated_links = idx.rewrite_wikilinks(old_rel, new_rel)
    idx.reindex()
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
                out.write(chunk)
        os.replace(tmp_name, target)
    except HTTPException:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise
    return {
        "path": rel_path,
        "filename": clean_name,
        "size": total,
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
def search(request: Request, q: str = Query("", min_length=0)) -> dict[str, Any]:
    return {"query": q, "results": _get_index(request).search(q)}


@app.get("/api/graph")
def get_graph(
    request: Request,
    center: str | None = Query(None),
    depth: int = Query(1, ge=1, le=3),
) -> dict[str, Any]:
    return _get_index(request).graph(center=center, depth=depth)


@app.get("/api/attachment")
def get_attachment(request: Request, path: str = Query(...)) -> FileResponse:
    found = _get_index(request).find_attachment(path)
    if not found:
        raise HTTPException(status_code=404, detail="Attachment not found")
    ext = found.suffix.lower()
    media_type, _ = mimetypes.guess_type(str(found))
    headers = {"X-Content-Type-Options": "nosniff"}
    disposition = "inline" if ext in INLINE_SAFE_IMAGE_EXTS else "attachment"
    if ext not in INLINE_SAFE_IMAGE_EXTS:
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
    serialized = json.dumps(settings_obj, indent=2, sort_keys=True)
    if len(serialized.encode("utf-8")) > SETTINGS_MAX_BYTES:
        raise HTTPException(status_code=400, detail="settings payload is too large")
    target = _get_index(request).vault_dir / SETTINGS_FILE_REL
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(".json.tmp")
    tmp.write_text(serialized, encoding="utf-8")
    os.replace(tmp, target)
    return {"settings": settings_obj}


def _vaults_payload(scope_dir: Path | None) -> dict[str, Any]:
    all_dirs = _discover_vaults(scope_dir, include_hidden=True)
    hidden = _load_hidden_vaults(scope_dir)
    visible_dirs = [d for d in all_dirs if d.name not in hidden]
    if not visible_dirs:
        visible_dirs = all_dirs
    active_dir = _active_vault_dir(scope_dir).resolve()
    items = []
    for d in visible_dirs:
        is_active = d.resolve() == active_dir
        note_count = (
            len(_get_or_create_index(d).notes) if is_active else _count_md_files(d)
        )
        items.append(
            {
                "name": d.name,
                "active": is_active,
                "note_count": note_count,
            }
        )
    hidden_names = [d.name for d in all_dirs if d.name in hidden] if scope_dir is not None else []
    return {
        "multi_vault": scope_dir is not None,
        "active": active_dir.name,
        "vaults": items,
        "hidden_vaults": hidden_names,
    }


@app.get("/api/vaults")
def list_vaults(request: Request) -> dict[str, Any]:
    return _vaults_payload(_user_vaults_root(request))


@app.post("/api/vaults")
def create_vault(body: VaultCreateRequest, request: Request) -> dict[str, Any]:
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
    _set_active_vault(scope_dir, target)
    return _vaults_payload(scope_dir)


@app.post("/api/vaults/select")
def select_vault(body: VaultSelectRequest, request: Request) -> dict[str, Any]:
    scope_dir = _user_vaults_root(request)
    dirs = _discover_vaults(scope_dir, include_hidden=True)
    match = next((d for d in dirs if d.name == body.name), None)
    if match is None:
        raise HTTPException(status_code=404, detail="Vault not found")
    hidden = _load_hidden_vaults(scope_dir)
    if match.name in hidden:
        hidden.discard(match.name)
        _save_hidden_vaults(scope_dir, hidden)
    _set_active_vault(scope_dir, match)
    return _vaults_payload(scope_dir)


@app.post("/api/vaults/rename")
def rename_vault(body: VaultRenameRequest, request: Request) -> dict[str, Any]:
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
        return _vaults_payload(scope_dir)
    new_dir = (scope_dir / new_name).resolve()
    if scope_dir not in new_dir.parents:
        raise HTTPException(status_code=400, detail="Invalid vault path")
    if new_dir.exists():
        raise HTTPException(status_code=409, detail="A vault with that name already exists")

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

    hidden = _load_hidden_vaults(scope_dir)
    if old_dir.name in hidden:
        hidden.discard(old_dir.name)
        hidden.add(new_dir.name)
        _save_hidden_vaults(scope_dir, hidden)

    if is_active:
        _set_active_vault(scope_dir, new_dir)
    return _vaults_payload(scope_dir)


@app.post("/api/vaults/close")
def close_vault(body: VaultSelectRequest, request: Request) -> dict[str, Any]:
    scope_dir = _user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Multiple vaults require VAULTS_DIR to be configured.",
        )
    visible_dirs = _discover_vaults(scope_dir, include_hidden=False)
    match = next((d for d in visible_dirs if d.name == body.name), None)
    if match is None:
        raise HTTPException(status_code=404, detail="Vault not found")
    if len(visible_dirs) <= 1:
        raise HTTPException(status_code=400, detail="Cannot close the last open vault")

    hidden = _load_hidden_vaults(scope_dir)
    hidden.add(match.name)
    _save_hidden_vaults(scope_dir, hidden)

    if match.resolve() == _active_vault_dir(scope_dir).resolve():
        fallback = next(d for d in visible_dirs if d.name != match.name)
        _set_active_vault(scope_dir, fallback)
    return _vaults_payload(scope_dir)


@app.post("/api/vaults/reopen")
def reopen_vault(body: VaultSelectRequest, request: Request) -> dict[str, Any]:
    scope_dir = _user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Multiple vaults require VAULTS_DIR to be configured.",
        )
    all_dirs = _discover_vaults(scope_dir, include_hidden=True)
    match = next((d for d in all_dirs if d.name == body.name), None)
    if match is None:
        raise HTTPException(status_code=404, detail="Vault not found")
    hidden = _load_hidden_vaults(scope_dir)
    hidden.discard(match.name)
    _save_hidden_vaults(scope_dir, hidden)
    return _vaults_payload(scope_dir)


@app.delete("/api/vaults/{name}")
def delete_vault(name: str, request: Request) -> dict[str, Any]:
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
    if scope_dir not in target.resolve().parents:
        raise HTTPException(status_code=400, detail="Invalid vault path")
    if len(all_dirs) <= 1:
        raise HTTPException(status_code=400, detail="Cannot delete the last vault")

    is_active = target.resolve() == _active_vault_dir(scope_dir).resolve()
    if is_active:
        visible = [d for d in _discover_vaults(scope_dir, include_hidden=False) if d.name != name]
        fallback = visible[0] if visible else next(d for d in all_dirs if d.name != name)
        _set_active_vault(scope_dir, fallback)

    _drop_index(target)
    try:
        shutil.rmtree(target)
    except OSError as exc:
        logger.exception("Failed to delete vault %s: %s", name, exc)
        raise HTTPException(status_code=500, detail="Failed to delete vault") from exc

    hidden = _load_hidden_vaults(scope_dir)
    if name in hidden:
        hidden.discard(name)
        _save_hidden_vaults(scope_dir, hidden)
    return _vaults_payload(scope_dir)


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
