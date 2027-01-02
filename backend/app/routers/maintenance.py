"""Vault info, space usage analysis, cleanup, and maintenance sub-router aggregator."""

from __future__ import annotations

import shutil
from typing import Any

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app.indexer import IGNORED_DIRS, is_path_user_ignored
from app.routers.maintenance_common import (
    MAX_TOP_FILES,
    METADATA_DIRS,
    _find_empty_folders,
    _is_under_dir,
    _iter_vault_files,
    _location_for_request,
    _trash_stats,
    _walk_folders_count,
)
from app.routers.maintenance_consistency import router as consistency_router
from app.routers.maintenance_webp import (
    rewrite_image_references as rewrite_image_references,
    router as webp_router,
)

router = APIRouter(prefix="/api/vault/maintenance", tags=["maintenance"])
router.include_router(consistency_router)
router.include_router(webp_router)


class CleanupRequest(BaseModel):
    empty_trash: bool = False
    remove_empty_folders: bool = False
    reindex: bool = False


@router.get("/info")
def vault_info(request: Request) -> dict[str, Any]:
    from app import main as state

    idx = state._get_index(request)
    vault_dir = idx.vault_dir.resolve()
    files = _iter_vault_files(vault_dir)
    total_bytes = sum(st.st_size for _, _, st in files)
    created_candidates = [
        min(st.st_ctime, st.st_mtime) if hasattr(st, "st_ctime") else st.st_mtime
        for _, rel, st in files
        if not _is_under_dir(rel, {".trash"})
    ]
    created_at = min(created_candidates) if created_candidates else None
    trash_count, trash_bytes = _trash_stats(vault_dir)

    return {
        "location": _location_for_request(request, vault_dir),
        "note_count": len(idx.notes),
        "attachment_count": len(idx.attachments),
        "folder_count": _walk_folders_count(idx),
        "trash_count": trash_count,
        "created_at": created_at,
        "total_bytes": total_bytes,
        "trash_bytes": trash_bytes,
        "last_indexed": idx.last_indexed,
    }


@router.get("/analyze")
def analyze_space(request: Request) -> dict[str, Any]:
    from app import main as state

    idx = state._get_index(request)
    vault_dir = idx.vault_dir.resolve()
    ignored_low = list(idx.custom_ignored_low)

    totals = {
        "notes": {"bytes": 0, "count": 0},
        "attachments": {"bytes": 0, "count": 0},
        "trash": {"bytes": 0, "count": 0},
        "metadata": {"bytes": 0, "count": 0},
        "other": {"bytes": 0, "count": 0},
    }
    note_sizes: list[dict[str, Any]] = []
    attachment_sizes: list[dict[str, Any]] = []

    attachment_set = set(idx.attachments)
    total_bytes = 0

    for _, rel, st in _iter_vault_files(vault_dir):
        size = st.st_size
        total_bytes += size
        rel_posix = rel.as_posix()

        if _is_under_dir(rel, {".trash"}):
            bucket = "trash"
        elif _is_under_dir(rel, METADATA_DIRS):
            bucket = "metadata"
        elif any(part in IGNORED_DIRS for part in rel.parts) or is_path_user_ignored(rel, ignored_low):
            bucket = "other"
        elif rel.suffix.lower() == ".md":
            bucket = "notes"
            note_sizes.append({"path": rel_posix, "bytes": size})
        elif rel_posix in attachment_set:
            bucket = "attachments"
            attachment_sizes.append({"path": rel_posix, "bytes": size})
        else:
            bucket = "other"

        totals[bucket]["bytes"] += size
        totals[bucket]["count"] += 1

    note_sizes.sort(key=lambda x: x["bytes"], reverse=True)
    attachment_sizes.sort(key=lambda x: x["bytes"], reverse=True)

    return {
        "total_bytes": total_bytes,
        "categories": [
            {"id": cat_id, "bytes": info["bytes"], "count": info["count"]}
            for cat_id, info in totals.items()
        ],
        "largest_notes": note_sizes[:MAX_TOP_FILES],
        "largest_attachments": attachment_sizes[:MAX_TOP_FILES],
    }


@router.post("/cleanup")
def cleanup_vault(body: CleanupRequest, request: Request) -> dict[str, Any]:
    from app import main as state

    idx = state._get_index(request)
    vault_dir = idx.vault_dir.resolve()
    trash_items_removed = 0
    trash_bytes_freed = 0
    empty_folders_removed: list[str] = []

    if body.empty_trash:
        trash_dir = (vault_dir / ".trash").resolve()
        if trash_dir.is_dir() and vault_dir in trash_dir.parents:
            trash_items_removed, trash_bytes_freed = _trash_stats(vault_dir)
            shutil.rmtree(trash_dir)

    if body.remove_empty_folders:
        # Repeat passes so removing a nested empty folder cleans up newly empty parents.
        for _ in range(10):
            empties = _find_empty_folders(idx)
            if not empties:
                break
            removed_any = False
            for rel_str in empties:
                target = (vault_dir / rel_str).resolve()
                if vault_dir in target.parents and target.is_dir():
                    try:
                        target.rmdir()
                        empty_folders_removed.append(rel_str)
                        removed_any = True
                    except OSError:
                        continue
            if not removed_any:
                break

    if body.reindex:
        idx.reindex()

    return {
        "trash_items_removed": trash_items_removed,
        "trash_bytes_freed": trash_bytes_freed,
        "empty_folders_removed": empty_folders_removed,
        "reindexed": body.reindex,
        "note_count": len(idx.notes),
    }
