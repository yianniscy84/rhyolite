"""Consistency scan, integrity check, empty folders, and attachment trash routes."""

from __future__ import annotations

import json
import os
import re
import time
from collections import defaultdict
from pathlib import Path
from typing import Any
from urllib.parse import unquote

import yaml
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from app.indexer import (
    EMBED_RE,
    FRONTMATTER_RE,
    IGNORED_DIRS,
    SETTINGS_FILE_REL,
    VaultIndex,
    is_path_user_ignored,
    load_vault_templates_folder,
    parse_wikilink_target,
)
from app.routers.maintenance_common import (
    MAX_ISSUES_PER_CATEGORY,
    MD_LINK_TARGET_RE,
    _find_empty_folders,
    _iter_vault_files,
)

router = APIRouter(tags=["maintenance"])


class TrashAttachmentRequest(BaseModel):
    path: str


class TrashAttachmentsRequest(BaseModel):
    paths: list[str]


def _scan_consistency(idx: VaultIndex) -> dict[str, Any]:
    vault_dir = idx.vault_dir.resolve()
    ignored_low = list(idx.custom_ignored_low)
    templates_prefix = f"{load_vault_templates_folder(vault_dir).strip('/').lower()}/"

    broken_links: list[dict[str, str]] = []
    missing_embeds: list[dict[str, str]] = []
    invalid_frontmatter: list[dict[str, str]] = []
    orphaned_notes: list[str] = []
    stem_map: dict[str, list[str]] = defaultdict(list)

    with idx._lock:
        notes_snapshot = dict(idx.notes)
        backlinks_snapshot = {k: list(v) for k, v in idx.backlinks.items()}

    for path, rec in sorted(notes_snapshot.items()):
        stem_map[Path(path).stem.lower()].append(path)

        for target in rec.raw_links:
            if idx.resolve_link(target) is None:
                broken_links.append({"source": path, "target": target})

        seen_embeds: set[str] = set()
        for match in EMBED_RE.finditer(rec.clean_text):
            target, _ = parse_wikilink_target(match.group(1))
            if not target or target in seen_embeds:
                continue
            seen_embeds.add(target)
            if idx.find_attachment(target) is None and idx.resolve_link(target) is None:
                missing_embeds.append({"source": path, "target": target})

        incoming = backlinks_snapshot.get(path, [])
        if not incoming and not rec.resolved_links:
            # Template notes are never linked by design; do not report them as orphans.
            if not path.lower().startswith(templates_prefix):
                orphaned_notes.append(path)

    duplicate_stems: list[dict[str, Any]] = [
        {"stem": stem, "paths": sorted(paths)}
        for stem, paths in sorted(stem_map.items())
        if len(paths) > 1
    ]

    disk_notes: set[str] = set()
    for full, rel, _ in _iter_vault_files(vault_dir):
        if any(part in IGNORED_DIRS or part.startswith(".") for part in rel.parts):
            continue
        if is_path_user_ignored(rel, ignored_low):
            continue
        if rel.suffix.lower() != ".md":
            continue
        rel_posix = rel.as_posix()
        disk_notes.add(rel_posix)
        try:
            content = full.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        m = FRONTMATTER_RE.match(content)
        is_template = bool(templates_prefix) and rel_posix.lower().startswith(templates_prefix)
        if m and not is_template:
            try:
                parsed = yaml.safe_load(m.group(1))
                if parsed is not None and not isinstance(parsed, dict):
                    invalid_frontmatter.append(
                        {"path": rel_posix, "error": "Frontmatter must be a YAML mapping"}
                    )
            except yaml.YAMLError as exc:
                invalid_frontmatter.append({"path": rel_posix, "error": str(exc).splitlines()[0]})

    indexed_notes = set(notes_snapshot.keys())
    index_drift = sorted((disk_notes - indexed_notes) | (indexed_notes - disk_notes))
    empty_folders = _find_empty_folders(idx)

    # Detect orphaned attachments (not referenced by any note via embed, wikilink, or markdown link)
    with idx._lock:
        attachments_snapshot = list(idx.attachments)
    referenced_targets: set[str] = set()
    for rec in notes_snapshot.values():
        for match in EMBED_RE.finditer(rec.clean_text):
            target, _ = parse_wikilink_target(match.group(1))
            if target:
                referenced_targets.add(target.replace("\\", "/").strip("/").lower())
                referenced_targets.add(Path(target).name.lower())
        for raw_link in rec.raw_links:
            cleaned = raw_link.replace("\\", "/").strip("/").lower()
            if cleaned:
                referenced_targets.add(cleaned)
                referenced_targets.add(Path(cleaned).name.lower())
        for match in MD_LINK_TARGET_RE.finditer(rec.content):
            raw_url = match.group(1).strip()
            if re.match(r"^(https?:|mailto:|data:|#)", raw_url, re.IGNORECASE):
                continue
            decoded = unquote(raw_url.split("#", 1)[0]).replace("\\", "/").lstrip("./").strip("/").lower()
            if decoded:
                referenced_targets.add(decoded)
                referenced_targets.add(Path(decoded).name.lower())

    orphaned_attachments: list[dict[str, Any]] = []
    for att_rel in attachments_snapshot:
        att_low = att_rel.replace("\\", "/").strip("/").lower()
        att_name_low = Path(att_rel).name.lower()
        if att_low in referenced_targets or att_name_low in referenced_targets:
            continue
        full_att = vault_dir / att_rel
        try:
            att_size = full_att.stat().st_size
        except OSError:
            att_size = 0
        orphaned_attachments.append({"path": att_rel, "bytes": att_size})
    orphaned_attachments.sort(key=lambda x: (-x["bytes"], x["path"].lower()))

    return {
        "broken_links_count": len(broken_links),
        "broken_links": broken_links[:MAX_ISSUES_PER_CATEGORY],
        "missing_embeds_count": len(missing_embeds),
        "missing_embeds": missing_embeds[:MAX_ISSUES_PER_CATEGORY],
        "invalid_frontmatter_count": len(invalid_frontmatter),
        "invalid_frontmatter": invalid_frontmatter[:MAX_ISSUES_PER_CATEGORY],
        "duplicate_stems_count": len(duplicate_stems),
        "duplicate_stems": duplicate_stems[:MAX_ISSUES_PER_CATEGORY],
        "orphaned_notes_count": len(orphaned_notes),
        "orphaned_notes": orphaned_notes[:MAX_ISSUES_PER_CATEGORY],
        "orphaned_attachments_count": len(orphaned_attachments),
        "orphaned_attachments": orphaned_attachments[:MAX_ISSUES_PER_CATEGORY],
        "empty_folders_count": len(empty_folders),
        "empty_folders": empty_folders[:MAX_ISSUES_PER_CATEGORY],
        "index_drift_count": len(index_drift),
        "index_drift": index_drift[:MAX_ISSUES_PER_CATEGORY],
    }


@router.get("/empty-folders")
def list_empty_folders(request: Request) -> dict[str, Any]:
    from app import main as state

    idx = state._get_index(request)
    folders = _find_empty_folders(idx)
    return {"empty_folders": folders, "count": len(folders)}


@router.get("/consistency")
def check_consistency(request: Request) -> dict[str, Any]:
    from app import main as state

    idx = state._get_index(request)
    return _scan_consistency(idx)


@router.post("/trash-attachment")
def trash_attachment(body: TrashAttachmentRequest, request: Request) -> dict[str, Any]:
    from app import main as state
    from app.routers.trash import move_to_trash

    idx = state._get_index(request)
    rel_clean = body.path.replace("\\", "/").strip("/")
    try:
        target = idx.safe_path(rel_clean)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not target.is_file():
        raise HTTPException(status_code=404, detail="Attachment not found")
    rel_posix = target.relative_to(idx.vault_dir).as_posix()
    if rel_posix.lower().endswith(".md"):
        raise HTTPException(status_code=400, detail="Only attachments can be trashed here")
    if any(part.startswith(".") or part in IGNORED_DIRS for part in Path(rel_posix).parts):
        raise HTTPException(status_code=400, detail="Invalid attachment path")
    trash_name = move_to_trash(idx.vault_dir, target, rel_posix)
    with idx._lock:
        if rel_posix in idx.attachments:
            idx.attachments.remove(rel_posix)
        name_low = Path(rel_posix).name.lower()
        bucket = idx.attachments_by_name.get(name_low)
        if bucket and rel_posix in bucket:
            bucket.remove(rel_posix)
            if not bucket:
                idx.attachments_by_name.pop(name_low, None)
    return {"trashed": trash_name, "path": rel_posix}


@router.post("/trash-attachments")
def trash_attachments_batch(body: TrashAttachmentsRequest, request: Request) -> dict[str, Any]:
    from app import main as state
    from app.routers.trash import move_to_trash

    idx = state._get_index(request)
    trashed: list[str] = []
    skipped: list[str] = []

    for raw_path in body.paths:
        rel_clean = raw_path.replace("\\", "/").strip("/")
        try:
            target = idx.safe_path(rel_clean)
        except ValueError:
            skipped.append(raw_path)
            continue
        if not target.is_file():
            skipped.append(raw_path)
            continue
        rel_posix = target.relative_to(idx.vault_dir).as_posix()
        if rel_posix.lower().endswith(".md") or any(
            part.startswith(".") or part in IGNORED_DIRS for part in Path(rel_posix).parts
        ):
            skipped.append(raw_path)
            continue
        try:
            move_to_trash(idx.vault_dir, target, rel_posix)
        except (OSError, ValueError):
            skipped.append(raw_path)
            continue
        trashed.append(rel_posix)

    if trashed:
        trashed_set = set(trashed)
        with idx._lock:
            idx.attachments = [p for p in idx.attachments if p not in trashed_set]
            for rel_posix in trashed:
                name_low = Path(rel_posix).name.lower()
                bucket = idx.attachments_by_name.get(name_low)
                if bucket and rel_posix in bucket:
                    bucket.remove(rel_posix)
                    if not bucket:
                        idx.attachments_by_name.pop(name_low, None)

    return {"trashed_count": len(trashed), "trashed": trashed, "skipped": skipped}


@router.post("/consistency/fix")
def fix_consistency(request: Request) -> dict[str, Any]:
    from app import main as state

    idx = state._get_index(request)
    vault_dir = idx.vault_dir.resolve()
    removed_folders: list[str] = []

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
                    removed_folders.append(rel_str)
                    removed_any = True
                except OSError:
                    continue
        if not removed_any:
            break

    idx.reindex()
    report = _scan_consistency(idx)
    return {
        "empty_folders_removed": removed_folders,
        "reindexed": True,
        "report": report,
    }


@router.get("/integrity")
def check_integrity(request: Request) -> dict[str, Any]:
    from app import main as state

    idx = state._get_index(request)
    vault_dir = idx.vault_dir.resolve()
    ignored_low = list(idx.custom_ignored_low)
    issues: list[dict[str, str]] = []
    checked_files = 0

    def _walk_onerror(err: OSError) -> None:
        rel_str = str(err.filename or "")
        if err.filename:
            try:
                rel_str = Path(err.filename).resolve().relative_to(vault_dir).as_posix()
            except ValueError:
                rel_str = Path(err.filename).name
        issues.append({"kind": "directory_error", "path": rel_str, "detail": str(err)})

    for root, dirs, files in os.walk(vault_dir, followlinks=False, onerror=_walk_onerror):
        root_path = Path(root)
        # Check directory symlinks
        next_dirs: list[str] = []
        for d in dirs:
            full_d = root_path / d
            try:
                rel_d = full_d.relative_to(vault_dir).as_posix()
            except ValueError:
                rel_d = d
            if full_d.is_symlink():
                if not full_d.exists():
                    issues.append({"kind": "broken_symlink", "path": rel_d, "detail": "Symlink target does not exist"})
                else:
                    resolved = full_d.resolve()
                    if resolved != vault_dir and vault_dir not in resolved.parents:
                        issues.append({"kind": "external_symlink", "path": rel_d, "detail": "Symlink points outside vault"})
                continue
            next_dirs.append(d)
        dirs[:] = next_dirs

        for name in files:
            full = root_path / name
            try:
                rel = full.relative_to(vault_dir)
            except ValueError:
                continue
            rel_posix = rel.as_posix()

            if full.is_symlink():
                if not full.exists():
                    issues.append({"kind": "broken_symlink", "path": rel_posix, "detail": "Symlink target does not exist"})
                else:
                    resolved = full.resolve()
                    if resolved != vault_dir and vault_dir not in resolved.parents:
                        issues.append({"kind": "external_symlink", "path": rel_posix, "detail": "Symlink points outside vault"})
                continue

            if rel_posix == SETTINGS_FILE_REL:
                checked_files += 1
                try:
                    raw = full.read_text(encoding="utf-8")
                    parsed = json.loads(raw)
                    if not isinstance(parsed, dict):
                        issues.append({"kind": "invalid_json", "path": rel_posix, "detail": "settings.json must be a JSON object"})
                except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
                    issues.append({"kind": "invalid_json", "path": rel_posix, "detail": str(exc)})
                continue

            if any(part in IGNORED_DIRS or part.startswith(".") for part in rel.parts):
                continue
            if is_path_user_ignored(rel, ignored_low):
                continue

            if rel.suffix.lower() == ".md":
                checked_files += 1
                try:
                    full.read_text(encoding="utf-8")
                except UnicodeDecodeError as exc:
                    issues.append({"kind": "invalid_utf8", "path": rel_posix, "detail": str(exc)})
                except OSError as exc:
                    issues.append({"kind": "read_error", "path": rel_posix, "detail": str(exc)})

    return {
        "ok": len(issues) == 0,
        "checked_files": checked_files,
        "checked_at": time.time(),
        "issues": issues[:MAX_ISSUES_PER_CATEGORY],
    }
