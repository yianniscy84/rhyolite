"""JSON Canvas (.canvas) read, create, and atomic save routes."""

from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, Field

from app.indexer import IGNORED_DIRS, normalize_rel

router = APIRouter(prefix="/api/canvas", tags=["canvas"])


class CanvasCreateRequest(BaseModel):
    path: str


class CanvasSaveRequest(BaseModel):
    path: str
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    edges: list[dict[str, Any]] = Field(default_factory=list)


def _normalize_canvas_path(raw_path: str) -> str:
    norm = normalize_rel(raw_path.strip())
    if not norm:
        raise HTTPException(status_code=400, detail="Canvas path is required")
    if not norm.lower().endswith(".canvas"):
        norm = f"{norm}.canvas"
    parts = Path(norm).parts
    if any(p.startswith(".") or p in IGNORED_DIRS or p == ".." for p in parts):
        raise HTTPException(status_code=400, detail="Invalid canvas path")
    return norm


def _require_writable(request: Request) -> None:
    from app import main as state

    if state.READ_ONLY:
        raise HTTPException(status_code=403, detail="Vault is read-only")
    if state.auth.enabled:
        user = state.auth.current_user(request)
        active = state._active_vault_dir_for_user(request)
        if active is not None and state.auth.effective_vault_access(user, active.name) != "write":
            raise HTTPException(status_code=403, detail="Vault is read-only")


@router.get("")
def read_canvas(request: Request, path: str = Query(...)) -> dict[str, Any]:
    from app import main as state

    idx = state._get_index(request)
    rel = _normalize_canvas_path(path)
    try:
        full = idx.safe_path(rel)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not full.is_file():
        raise HTTPException(status_code=404, detail="Canvas not found")
    try:
        raw = full.read_text(encoding="utf-8")
        parsed = json.loads(raw) if raw.strip() else {"nodes": [], "edges": []}
    except (OSError, UnicodeDecodeError) as exc:
        raise HTTPException(status_code=500, detail="Failed to read canvas") from exc
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=422, detail=f"Invalid JSON in canvas: {exc.msg}") from exc
    if not isinstance(parsed, dict):
        raise HTTPException(status_code=422, detail="Canvas root must be a JSON object")
    nodes = parsed.get("nodes") if isinstance(parsed.get("nodes"), list) else []
    edges = parsed.get("edges") if isinstance(parsed.get("edges"), list) else []
    return {
        "path": full.relative_to(idx.vault_dir).as_posix(),
        "nodes": nodes,
        "edges": edges,
        "mtime": full.stat().st_mtime,
    }


@router.post("")
def create_canvas(body: CanvasCreateRequest, request: Request) -> dict[str, Any]:
    from app import main as state

    _require_writable(request)
    idx = state._get_index(request)
    rel = _normalize_canvas_path(body.path)
    try:
        full = idx.safe_path(rel)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if full.exists():
        raise HTTPException(status_code=409, detail="Canvas already exists")
    full.parent.mkdir(parents=True, exist_ok=True)
    starter = {"nodes": [], "edges": []}
    payload = json.dumps(starter, indent=2, ensure_ascii=False) + "\n"
    full.write_text(payload, encoding="utf-8")
    rel_posix = full.relative_to(idx.vault_dir).as_posix()
    idx.register_attachment(rel_posix)
    return {
        "path": rel_posix,
        "nodes": [],
        "edges": [],
        "mtime": full.stat().st_mtime,
    }


@router.put("")
def save_canvas(body: CanvasSaveRequest, request: Request) -> dict[str, Any]:
    from app import main as state

    _require_writable(request)
    idx = state._get_index(request)
    rel = _normalize_canvas_path(body.path)
    try:
        full = idx.safe_path(rel)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    full.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps({"nodes": body.nodes, "edges": body.edges}, indent=2, ensure_ascii=False) + "\n"
    fd, tmp_name = tempfile.mkstemp(prefix=".rhyolite-canvas-", suffix=".tmp", dir=str(full.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as out:
            out.write(payload)
        os.replace(tmp_name, full)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise
    rel_posix = full.relative_to(idx.vault_dir).as_posix()
    idx.register_attachment(rel_posix)
    return {
        "path": rel_posix,
        "mtime": full.stat().st_mtime,
    }
