"""Trash management routes (list, restore, empty)."""

from __future__ import annotations

import shutil
import time
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from app.indexer import normalize_rel

router = APIRouter(prefix="/api/trash", tags=["trash"])


class TrashItemRequest(BaseModel):
    name: str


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


@router.delete("")
def empty_trash(request: Request) -> dict[str, Any]:
    from app import main as state

    idx = state._get_index(request)
    trash_dir = (idx.vault_dir / ".trash").resolve()
    if trash_dir.is_dir() and idx.vault_dir in trash_dir.parents:
        shutil.rmtree(trash_dir)
    return {"emptied": True}
