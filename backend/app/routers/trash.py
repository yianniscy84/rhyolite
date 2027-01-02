"""Trash management routes (list, restore, empty)."""

from __future__ import annotations

import os
import shutil
import time
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from app.indexer import normalize_rel

router = APIRouter(prefix="/api/trash", tags=["trash"])


class TrashItemRequest(BaseModel):
    name: str


class TrashPurgeRequest(BaseModel):
    older_than_days: int = Field(ge=1, le=36500)
    dry_run: bool = True


def _entry_size(entry: Path) -> int:
    if entry.is_file():
        return entry.stat().st_size
    total = 0
    for root, _dirs, files in os.walk(entry):
        for f in files:
            try:
                total += (Path(root) / f).stat().st_size
            except OSError:
                pass
    return total


def move_to_trash(vault_dir: Path, full: Path, rel_path: str) -> str:
    """Move a note or folder into vault_dir/.trash/ preserving name + timestamp on collision."""
    trash_dir = (vault_dir / ".trash").resolve()
    trash_dir.mkdir(parents=True, exist_ok=True)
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
    # Moving keeps the old modified time; stamp the deletion time so retention works.
    try:
        os.utime(dest, None)
    except OSError:
        pass
    return dest.name


def trash_safe_entry(vault_dir: Path, name: str) -> Path:
    if not name or "/" in name or "\\" in name or name in {".", ".."} or name.startswith("."):
        raise ValueError("Invalid trash item name")
    trash_dir = (vault_dir / ".trash").resolve()
    target = (trash_dir / name).resolve()
    if trash_dir not in target.parents:
        raise ValueError("Invalid trash item path")
    return target


@router.get("")
def list_trash(request: Request) -> dict[str, Any]:
    from app import main as state

    idx = state._get_index(request)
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


@router.post("/restore")
def restore_trash(body: TrashItemRequest, request: Request) -> dict[str, Any]:
    from app import main as state

    idx = state._get_index(request)
    try:
        src = trash_safe_entry(idx.vault_dir, body.name)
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


@router.post("/purge")
def purge_trash(body: TrashPurgeRequest, request: Request) -> dict[str, Any]:
    """Preview (dry_run) or delete trash items older than N days."""
    from app import main as state

    idx = state._get_index(request)
    trash_dir = (idx.vault_dir / ".trash").resolve()
    cutoff = time.time() - body.older_than_days * 86400
    count = 0
    size = 0
    if trash_dir.is_dir() and idx.vault_dir in trash_dir.parents:
        for entry in list(trash_dir.iterdir()):
            if entry.name.startswith(".") or entry.is_symlink():
                continue
            if entry.stat().st_mtime >= cutoff:
                continue
            count += 1
            size += _entry_size(entry)
            if not body.dry_run:
                if entry.is_dir():
                    shutil.rmtree(entry)
                else:
                    entry.unlink()
    return {"count": count, "size": size, "dry_run": body.dry_run}


@router.post("/delete")
def delete_trash_item(body: TrashItemRequest, request: Request) -> dict[str, Any]:
    from app import main as state

    idx = state._get_index(request)
    name = body.name.strip()
    if not name or "/" in name or "\\" in name or name in {".", ".."}:
        raise HTTPException(status_code=400, detail="Invalid trash item name")
    trash_dir = (idx.vault_dir / ".trash").resolve()
    entry = (trash_dir / name).resolve()
    if trash_dir not in entry.parents or not entry.exists():
        raise HTTPException(status_code=404, detail="Trash item not found")
    if entry.is_dir():
        shutil.rmtree(entry)
    else:
        entry.unlink()
    return {"deleted": name}


@router.delete("")
def empty_trash(request: Request) -> dict[str, Any]:
    from app import main as state

    idx = state._get_index(request)
    trash_dir = (idx.vault_dir / ".trash").resolve()
    if trash_dir.is_dir() and idx.vault_dir in trash_dir.parents:
        shutil.rmtree(trash_dir)
    return {"emptied": True}
