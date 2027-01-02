"""Vault discovery, creation, selection, renaming, closing, opening, and folder browse routes."""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel

from app.indexer import SETTINGS_FILE_REL

router = APIRouter(tags=["vaults"])


class VaultCreateRequest(BaseModel):
    name: str


class VaultSelectRequest(BaseModel):
    name: str


class VaultRenameRequest(BaseModel):
    old_name: str
    new_name: str


class SampleVaultCreateRequest(BaseModel):
    name: str = ""


class VaultOpenRequest(BaseModel):
    path: str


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
    from app import main as state

    user = state.auth.current_user(request) if (request is not None and state.auth.enabled) else None
    is_admin = (not state.auth.enabled) or (state.auth.get_role(user) == "admin")
    scoped = state._scoped_vault_dir(request) if request is not None and scope_dir is not None else None
    if scoped is not None:
        idx = state._get_or_create_index(scoped)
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
    all_dirs = state._discover_vaults(scope_dir, include_hidden=True)
    hidden = state._load_hidden_vaults(scope_dir)
    visible_dirs = [d for d in all_dirs if d.name not in hidden]
    if not visible_dirs:
        visible_dirs = all_dirs
    if state.auth.enabled and not is_admin:
        visible_dirs = [d for d in visible_dirs if state.auth.effective_vault_access(user, d.name) != "none"]
        if not visible_dirs:
            visible_dirs = [d for d in all_dirs if state.auth.effective_vault_access(user, d.name) != "none"]
    active_dir = (
        state._active_vault_dir_for_user(request)
        if request is not None
        else state._active_vault_dir(scope_dir)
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
        state.auth.effective_vault_access(user, active_resolved.name)
        if state.auth.enabled
        else "write"
    )
    items = []
    for d in visible_dirs:
        is_active = d.resolve() == active_resolved
        note_count = (
            len(state._get_or_create_index(d).notes) if is_active else state._count_md_files(d)
        )
        access = (
            state.auth.effective_vault_access(user, d.name)
            if state.auth.enabled
            else "write"
        )
        items.append(
            {
                "name": d.name,
                "nickname": _load_vault_nickname(d),
                "active": is_active,
                "note_count": note_count,
                "access": access,
                "external": state._is_external_vault(scope_dir, d),
                **(
                    {"path": str(d.resolve())}
                    if is_admin and state._is_external_vault(scope_dir, d)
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


@router.get("/api/vaults")
def list_vaults(request: Request) -> dict[str, Any]:
    from app import main as state

    return _vaults_payload(state._user_vaults_root(request), request)


@router.post("/api/vaults")
def create_vault(body: VaultCreateRequest, request: Request) -> dict[str, Any]:
    from app import main as state

    state._require_admin_request(request)
    state._deny_scoped_vault_management(request)
    scope_dir = state._user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Multiple vaults require VAULTS_DIR to be configured.",
        )
    try:
        name = state._sanitize_vault_name(body.name)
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
    hidden = state._load_hidden_vaults(scope_dir)
    if name in hidden:
        hidden.discard(name)
        state._save_hidden_vaults(scope_dir, hidden)
    state._set_active_vault_for_user(request, target)
    return _vaults_payload(scope_dir, request)


@router.post("/api/vaults/sample")
def create_sample_vault(
    request: Request,
    body: SampleVaultCreateRequest | None = None,
) -> dict[str, Any]:
    from app import main as state

    state._require_admin_request(request)
    state._deny_scoped_vault_management(request)
    scope_dir = state._user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Multiple vaults require VAULTS_DIR to be configured.",
        )
    base_name = "Sample"
    if body is not None and body.name.strip():
        try:
            base_name = state._sanitize_vault_name(body.name)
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

    if state.DEFAULT_VAULT.is_dir():
        shutil.copytree(state.DEFAULT_VAULT, target)
    else:
        target.mkdir(parents=True, exist_ok=True)
        (target / "Welcome.md").write_text(
            f"# Welcome to {name}\n\nYour new Rhyolite vault is ready.\n",
            encoding="utf-8",
        )

    user = state.auth.current_user(request) if state.auth.enabled else None
    if user and state.auth.get_role(user) != "admin":
        state.auth.set_vault_access_rule(name, default="none", users={user: "write"})

    state._set_active_vault_for_user(request, target)
    return _vaults_payload(scope_dir, request)


@router.post("/api/vaults/select")
def select_vault(body: VaultSelectRequest, request: Request) -> dict[str, Any]:
    from app import main as state

    scope_dir = state._user_vaults_root(request)
    scoped = state._scoped_vault_dir(request)
    if scoped is not None:
        if body.name != scoped.name:
            raise HTTPException(status_code=404, detail="Vault not found")
        state._set_active_vault_for_user(request, scoped)
        return _vaults_payload(scope_dir, request)
    dirs = state._discover_vaults(scope_dir, include_hidden=True)
    match = next((d for d in dirs if d.name == body.name), None)
    if match is None:
        raise HTTPException(status_code=404, detail="Vault not found")
    user = state.auth.current_user(request) if state.auth.enabled else None
    if scope_dir is not None and state.auth.enabled and state.auth.effective_vault_access(user, match.name) == "none":
        raise HTTPException(status_code=403, detail="You do not have access to this vault")
    is_admin = (not state.auth.enabled) or (state.auth.get_role(user) == "admin")
    if is_admin:
        hidden = state._load_hidden_vaults(scope_dir)
        if match.name in hidden:
            hidden.discard(match.name)
            state._save_hidden_vaults(scope_dir, hidden)
    state._set_active_vault_for_user(request, match)
    return _vaults_payload(scope_dir, request)


@router.post("/api/vaults/rename")
def rename_vault(body: VaultRenameRequest, request: Request) -> dict[str, Any]:
    from app import main as state

    state._require_admin_request(request)
    state._deny_scoped_vault_management(request)
    scope_dir = state._user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Multiple vaults require VAULTS_DIR to be configured.",
        )
    all_dirs = state._discover_vaults(scope_dir, include_hidden=True)
    old_dir = next((d for d in all_dirs if d.name == body.old_name), None)
    if old_dir is None:
        raise HTTPException(status_code=404, detail="Vault not found")
    try:
        new_name = state._sanitize_vault_name(body.new_name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if new_name == old_dir.name:
        return _vaults_payload(scope_dir, request)
    if state._is_external_vault(scope_dir, old_dir):
        raise HTTPException(
            status_code=409,
            detail="This vault is an external folder and cannot be renamed. Set a vault nickname in Settings > Vault instead.",
        )
    new_dir = (scope_dir / new_name).resolve()
    if scope_dir not in new_dir.parents:
        raise HTTPException(status_code=400, detail="Invalid vault path")
    if new_dir.exists():
        raise HTTPException(status_code=409, detail="A vault with that name already exists")
    if state._is_mount_point(old_dir):
        raise HTTPException(
            status_code=409,
            detail="This vault is a mounted folder and cannot be renamed from the UI. Set a vault nickname in Settings > Vault instead.",
        )

    active_dir = state._active_vault_dir(scope_dir).resolve()
    is_active = old_dir.resolve() == active_dir
    state._drop_index(old_dir)
    try:
        old_dir.rename(new_dir)
    except OSError as exc:
        state.logger.exception("Failed to rename vault %s -> %s: %s", old_dir.name, new_dir.name, exc)
        if is_active:
            state._get_or_create_index(old_dir)
        raise HTTPException(status_code=500, detail="Failed to rename vault") from exc

    state.auth.rename_vault_access_rule(old_dir.name, new_dir.name)
    with state._user_active_vaults_lock:
        for key, val in list(state._user_active_vaults.items()):
            if val == old_dir.name:
                state._user_active_vaults[key] = new_dir.name

    hidden = state._load_hidden_vaults(scope_dir)
    if old_dir.name in hidden:
        hidden.discard(old_dir.name)
        hidden.add(new_dir.name)
        state._save_hidden_vaults(scope_dir, hidden)

    if is_active:
        state._set_active_vault_for_user(request, new_dir)
    return _vaults_payload(scope_dir, request)


def _close_vault_impl(name: str, scope_dir: Path, request: Request) -> None:
    """Remove a vault from Rhyolite's list. Files on disk are never touched."""
    from app import main as state

    visible_dirs = state._discover_vaults(scope_dir, include_hidden=False)
    match = next((d for d in visible_dirs if d.name == name), None)
    if match is None:
        raise HTTPException(status_code=404, detail="Vault not found")
    if len(visible_dirs) <= 1:
        raise HTTPException(status_code=400, detail="Cannot close the last open vault")

    active = state._active_vault_dir_for_user(request)
    was_active = active is not None and match.resolve() == active.resolve()
    fallback = next(d for d in visible_dirs if d.name != match.name)

    reg = state._load_registry(scope_dir)
    if state._is_external_vault(scope_dir, match):
        reg["external"] = {
            k: v for k, v in reg["external"].items() if Path(v).resolve() != match.resolve()
        }
    else:
        reg["closed"].add(match.name)
    state._save_registry(scope_dir, reg)

    with state._user_active_vaults_lock:
        for key, val in list(state._user_active_vaults.items()):
            if val == match.name:
                state._user_active_vaults.pop(key, None)
    state._drop_index(match)
    if was_active:
        state._set_active_vault_for_user(request, fallback)


@router.post("/api/vaults/close")
def close_vault(body: VaultSelectRequest, request: Request) -> dict[str, Any]:
    from app import main as state

    state._require_admin_request(request)
    state._deny_scoped_vault_management(request)
    scope_dir = state._user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Multiple vaults require VAULTS_DIR to be configured.",
        )
    _close_vault_impl(body.name, scope_dir, request)
    return _vaults_payload(scope_dir, request)


@router.post("/api/vaults/open")
def open_vault(body: VaultOpenRequest, request: Request) -> dict[str, Any]:
    from app import main as state

    state._require_admin_request(request)
    state._deny_scoped_vault_management(request)
    scope_dir = state._user_vaults_root(request)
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
    if not state._path_allowed_to_open(target):
        raise HTTPException(status_code=403, detail="This folder is outside the allowed locations")
    root = scope_dir.resolve()
    if target == root or target in root.parents:
        raise HTTPException(
            status_code=400,
            detail="Cannot open the vaults folder or one of its parents as a vault",
        )
    if target.name.startswith(".") or not target.name:
        raise HTTPException(status_code=400, detail="Invalid vault folder name")

    reg = state._load_registry(scope_dir)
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
        existing = {d.name for d in state._discover_vaults(scope_dir, include_hidden=True)}
        if target.name in existing:
            raise HTTPException(
                status_code=409,
                detail=f"A vault named '{target.name}' already exists. Rename the folder first.",
            )
        reg["external"][target.name] = str(target)
    state._save_registry(scope_dir, reg)
    state._set_active_vault_for_user(request, target)
    return _vaults_payload(scope_dir, request)


@router.get("/api/fs/browse")
def browse_folders(request: Request, path: str = Query("")) -> dict[str, Any]:
    from app import main as state

    state._require_admin_request(request)
    state._deny_scoped_vault_management(request)
    scope_dir = state._user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Opening a folder requires VAULTS_DIR to be configured.",
        )
    roots = state._open_roots()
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
    if not state._path_allowed_to_open(current):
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
        "parent": str(parent) if parent != current and state._path_allowed_to_open(parent) else None,
        "looks_like_vault": looks_like_vault,
        "entries": entries,
    }


@router.delete("/api/vaults/{name}")
def delete_vault(name: str, request: Request) -> dict[str, Any]:
    from app import main as state

    state._require_admin_request(request)
    state._deny_scoped_vault_management(request)
    scope_dir = state._user_vaults_root(request)
    if scope_dir is None:
        raise HTTPException(
            status_code=400,
            detail="Multiple vaults require VAULTS_DIR to be configured.",
        )
    all_dirs = state._discover_vaults(scope_dir, include_hidden=True)
    target = next((d for d in all_dirs if d.name == name), None)
    if target is None:
        raise HTTPException(status_code=404, detail="Vault not found")
    if state._is_external_vault(scope_dir, target):
        # Never delete files outside the vaults root: just unregister the folder.
        _close_vault_impl(name, scope_dir, request)
        return _vaults_payload(scope_dir, request)
    if scope_dir not in target.resolve().parents:
        raise HTTPException(status_code=400, detail="Invalid vault path")
    if len(all_dirs) <= 1:
        raise HTTPException(status_code=400, detail="Cannot delete the last vault")
    if state._is_mount_point(target):
        raise HTTPException(
            status_code=409,
            detail="This vault is a mounted folder and cannot be deleted from the UI. Remove the volume mount or use Close to hide it instead.",
        )

    is_active = target.resolve() == state._active_vault_dir(scope_dir).resolve()
    if is_active:
        visible = [d for d in state._discover_vaults(scope_dir, include_hidden=False) if d.name != name]
        fallback = visible[0] if visible else next(d for d in all_dirs if d.name != name)
        state._set_active_vault_for_user(request, fallback)

    state._drop_index(target)
    try:
        shutil.rmtree(target)
    except OSError as exc:
        state.logger.exception("Failed to delete vault %s: %s", name, exc)
        raise HTTPException(status_code=500, detail="Failed to delete vault") from exc

    state.auth.delete_vault_access_rule(name)
    with state._user_active_vaults_lock:
        for key, val in list(state._user_active_vaults.items()):
            if val == name:
                state._user_active_vaults.pop(key, None)

    hidden = state._load_hidden_vaults(scope_dir)
    if name in hidden:
        hidden.discard(name)
        state._save_hidden_vaults(scope_dir, hidden)
    return _vaults_payload(scope_dir, request)
