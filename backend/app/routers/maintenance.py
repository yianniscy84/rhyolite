"""Vault info, space usage analysis, cleanup, consistency scan, and integrity check routes."""

from __future__ import annotations

import json
import os
import re
import shutil
import stat as stat_mod
import tempfile
import threading
import time
from collections import defaultdict
from pathlib import Path
from typing import Any
from urllib.parse import quote, unquote

import yaml
from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel

from app.indexer import (
    EMBED_RE,
    FENCE_LINE_RE,
    FRONTMATTER_RE,
    IGNORED_DIRS,
    SETTINGS_FILE_REL,
    VaultIndex,
    is_path_user_ignored,
    load_vault_templates_folder,
    normalize_rel,
    parse_wikilink_target,
)

router = APIRouter(prefix="/api/vault/maintenance", tags=["maintenance"])

MD_LINK_TARGET_RE = re.compile(r"!?\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
METADATA_DIRS = {".rhyolite", ".obsidian", ".git"}
MAX_TOP_FILES = 10
MAX_ISSUES_PER_CATEGORY = 50
CONVERTIBLE_IMAGE_EXTS = {".png", ".jpg", ".jpeg"}
_REWRITE_LOCK = threading.Lock()


class CleanupRequest(BaseModel):
    empty_trash: bool = False
    remove_empty_folders: bool = False
    reindex: bool = False


class TrashAttachmentRequest(BaseModel):
    path: str


class TrashAttachmentsRequest(BaseModel):
    paths: list[str]


def _is_under_dir(rel: Path, folder_names: set[str]) -> bool:
    return bool(rel.parts) and rel.parts[0] in folder_names


def _find_empty_folders(idx: VaultIndex) -> list[str]:
    """Find non-ignored, non-hidden folders that contain no files or subdirectories."""
    vault_dir = idx.vault_dir.resolve()
    empty: list[str] = []
    if not vault_dir.is_dir():
        return empty
    ignored_low = list(idx.custom_ignored_low)
    for root, dirs, files in os.walk(vault_dir, topdown=False, followlinks=False):
        root_path = Path(root)
        if root_path == vault_dir:
            continue
        try:
            rel = root_path.relative_to(vault_dir)
        except ValueError:
            continue
        if any(part.startswith(".") or part in IGNORED_DIRS for part in rel.parts):
            continue
        if is_path_user_ignored(rel, ignored_low):
            continue
        # Re-check actual directory contents on disk because os.walk(topdown=False)
        # gives the original `dirs` list before skipping or removals.
        try:
            if not any(root_path.iterdir()):
                empty.append(rel.as_posix())
        except OSError:
            continue
    empty.sort()
    return empty


def _iter_vault_files(vault_dir: Path) -> list[tuple[Path, Path, os.stat_result]]:
    """Return (full_path, rel_path, lstat) for all non-symlink files inside vault_dir.

    Uses os.scandir with an explicit stack so directory entries reuse cached stat/type
    metadata instead of issuing redundant lstat/is_symlink syscalls per file (a major
    win on WSL2/Windows Docker bind mounts).
    """
    results: list[tuple[Path, Path, os.stat_result]] = []
    if not vault_dir.is_dir():
        return results
    root_str = str(vault_dir)
    stack: list[str] = [root_str]
    while stack:
        current = stack.pop()
        try:
            with os.scandir(current) as it:
                for entry in it:
                    try:
                        if entry.is_symlink():
                            continue
                        if entry.is_dir(follow_symlinks=False):
                            stack.append(entry.path)
                            continue
                        st = entry.stat(follow_symlinks=False)
                    except OSError:
                        continue
                    if stat_mod.S_ISLNK(st.st_mode):
                        continue
                    full = Path(entry.path)
                    try:
                        rel = Path(os.path.relpath(entry.path, root_str))
                    except ValueError:
                        continue
                    results.append((full, rel, st))
        except OSError:
            continue
    return results


def _trash_stats(vault_dir: Path) -> tuple[int, int]:
    trash_dir = vault_dir / ".trash"
    if not trash_dir.is_dir():
        return 0, 0
    item_count = 0
    total_bytes = 0
    try:
        for entry in trash_dir.iterdir():
            if entry.name.startswith("."):
                continue
            item_count += 1
    except OSError:
        return 0, 0
    for _, _, st in _iter_vault_files(trash_dir):
        total_bytes += st.st_size
    return item_count, total_bytes


def _location_for_request(request: Request, vault_dir: Path) -> str:
    from app import main as state

    if state.auth.enabled:
        user = state.auth.current_user(request)
        if state.auth.get_role(user) != "admin":
            return vault_dir.name
    return str(vault_dir)


def _walk_folders_count(idx: VaultIndex) -> int:
    vault_dir = idx.vault_dir.resolve()
    if not vault_dir.is_dir():
        return 0
    count = 0
    ignored_low = list(idx.custom_ignored_low)
    for root, dirs, _ in os.walk(vault_dir, followlinks=False):
        root_path = Path(root)
        next_dirs: list[str] = []
        for d in dirs:
            if d.startswith(".") or d in IGNORED_DIRS:
                continue
            rel = (root_path / d).relative_to(vault_dir)
            if is_path_user_ignored(rel, ignored_low):
                continue
            count += 1
            next_dirs.append(d)
        dirs[:] = next_dirs
    return count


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


def _extract_image_refs(content: str) -> list[str]:
    """Extract raw image target paths from Obsidian embeds and Markdown links."""
    refs: list[str] = []
    in_fence = False
    for line in content.splitlines():
        if FENCE_LINE_RE.match(line):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        for m in EMBED_RE.finditer(line):
            target = m.group(1).split("|", 1)[0].strip()
            if target:
                refs.append(target)
        for m in MD_LINK_TARGET_RE.finditer(line):
            target = m.group(1).strip()
            if target and not re.match(r"^(https?|ftp|mailto):", target, re.IGNORECASE):
                refs.append(target)
    return refs


def _ref_matches_image(raw_target: str, old_rel: str, old_name: str) -> bool:
    """Return True if a raw Markdown/embed reference points to old_rel or old_name."""
    decoded = unquote(raw_target.replace("\\", "/")).strip()
    while decoded.startswith("./"):
        decoded = decoded[2:]
    decoded = decoded.lstrip("/")
    if not decoded:
        return False
    low = decoded.lower()
    if low == old_rel.lower():
        return True
    if low == old_name.lower():
        return True
    if Path(decoded).name.lower() == old_name.lower() and (
        old_rel.lower().endswith("/" + low) or "/" not in decoded
    ):
        return True
    return False


def _replace_target_preserving_style(raw_target: str, old_name: str, new_rel: str, new_name: str) -> str:
    """Rewrite a raw image target to new_rel/new_name while preserving prefix & URL encoding."""
    had_dot_slash = raw_target.startswith("./")
    had_slash = "/" in raw_target or "\\" in raw_target
    has_encoded = "%" in raw_target

    if not had_slash:
        replacement = quote(new_name, safe=".-_") if has_encoded else new_name
        return f"./{replacement}" if had_dot_slash else replacement

    # Preserve relative prefix directories (e.g. "../Attachments/photo.png" -> "../Attachments/photo.webp")
    normalized = raw_target.replace("\\", "/")
    slash_idx = normalized.rfind("/")
    prefix = normalized[: slash_idx + 1]
    base_raw = normalized[slash_idx + 1 :]
    if unquote(base_raw).lower() == old_name.lower():
        out_name = quote(new_name, safe=".-_") if has_encoded else new_name
        return f"{prefix}{out_name}"
    return quote(new_rel, safe="/.-_") if has_encoded else new_rel


def rewrite_image_references(content: str, old_rel: str, new_rel: str) -> tuple[str, int]:
    """Rewrite Obsidian embeds and Markdown image links from old_rel to new_rel.

    Skips fenced code blocks and inline code spans. Preserves |width / |WxH suffixes.
    Returns (updated_content, replacements_count).
    """
    old_name = Path(old_rel).name
    new_name = Path(new_rel).name
    count = 0

    def replace_in_segment(seg: str) -> str:
        nonlocal count

        def _sub_embed(m: re.Match[str]) -> str:
            nonlocal count
            inner = m.group(1)
            parts = inner.split("|", 1)
            raw_target = parts[0].strip()
            if not _ref_matches_image(raw_target, old_rel, old_name):
                return m.group(0)
            updated_target = _replace_target_preserving_style(raw_target, old_name, new_rel, new_name)
            count += 1
            if len(parts) > 1:
                return f"![[{updated_target}|{parts[1]}]]"
            return f"![[{updated_target}]]"

        def _sub_md(m: re.Match[str]) -> str:
            nonlocal count
            full = m.group(0)
            raw_target = m.group(1).strip()
            if re.match(r"^(https?|ftp|mailto):", raw_target, re.IGNORECASE):
                return full
            if not _ref_matches_image(raw_target, old_rel, old_name):
                return full
            updated_target = _replace_target_preserving_style(raw_target, old_name, new_rel, new_name)
            count += 1
            start_off, end_off = m.span(1)
            rel_start = start_off - m.start()
            rel_end = end_off - m.start()
            return full[:rel_start] + updated_target + full[rel_end:]

        seg = EMBED_RE.sub(_sub_embed, seg)
        seg = MD_LINK_TARGET_RE.sub(_sub_md, seg)
        return seg

    out_lines: list[str] = []
    in_fence = False
    for line in content.splitlines(keepends=True):
        if FENCE_LINE_RE.match(line):
            in_fence = not in_fence
            out_lines.append(line)
            continue
        if in_fence:
            out_lines.append(line)
            continue
        parts = re.split(r"(`[^`\n]+`)", line)
        for i in range(0, len(parts), 2):
            parts[i] = replace_in_segment(parts[i])
        out_lines.append("".join(parts))

    return "".join(out_lines), count


@router.get("/images")
def list_convertible_images(request: Request) -> dict[str, Any]:
    """List non-ignored PNG/JPG/JPEG attachments eligible for WebP conversion."""
    from app import main as state

    idx = state._get_index(request)
    images: list[dict[str, Any]] = []
    total_bytes = 0

    with idx._lock:
        note_refs: list[list[str]] = [_extract_image_refs(rec.content) for rec in idx.notes.values()]
        att_list = list(idx.attachments)

    for rel_posix in att_list:
        ext = Path(rel_posix).suffix.lower()
        if ext not in CONVERTIBLE_IMAGE_EXTS:
            continue
        try:
            full = idx.safe_path(rel_posix)
        except ValueError:
            continue
        if not full.is_file():
            continue
        try:
            size = full.stat().st_size
        except OSError:
            continue
        name = Path(rel_posix).name
        ref_count = sum(
            1
            for refs in note_refs
            for raw in refs
            if _ref_matches_image(raw, rel_posix, name)
        )
        total_bytes += size
        images.append(
            {
                "path": rel_posix,
                "name": name,
                "ext": ext,
                "size": size,
                "ref_count": ref_count,
            }
        )

    images.sort(key=lambda item: (-item["size"], item["path"].lower()))
    return {
        "images": images,
        "total_count": len(images),
        "total_bytes": total_bytes,
    }


@router.post("/replace-image")
async def replace_image_with_webp(
    request: Request,
    original_path: str = Form(...),
    file: UploadFile = File(...),
) -> dict[str, Any]:
    """Save a converted WebP next to original_path, rewrite note refs, and trash the original."""
    from app import main as state
    from app.routers.trash import move_to_trash

    idx = state._get_index(request)
    orig_rel = normalize_rel(original_path)
    try:
        orig_full = idx.safe_path(orig_rel)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not orig_full.is_file():
        raise HTTPException(status_code=404, detail="Original image not found")
    if orig_full.suffix.lower() not in CONVERTIBLE_IMAGE_EXTS:
        raise HTTPException(status_code=400, detail="Only PNG, JPG, and JPEG images can be replaced")

    upload_ext = Path(file.filename or "").suffix.lower()
    if upload_ext != ".webp":
        raise HTTPException(status_code=400, detail="Replacement file must be a .webp image")

    orig_rel = orig_full.relative_to(idx.vault_dir).as_posix()
    orig_size = orig_full.stat().st_size

    # Pick unique destination path in the same folder
    parent_rel = orig_full.parent.relative_to(idx.vault_dir).as_posix()
    base_stem = orig_full.stem
    candidate_name = f"{base_stem}.webp"
    new_rel = candidate_name if parent_rel == "." else f"{parent_rel}/{candidate_name}"
    counter = 1
    new_full = idx.safe_path(new_rel)
    while new_full.exists():
        candidate_name = f"{base_stem}-{counter}.webp"
        new_rel = candidate_name if parent_rel == "." else f"{parent_rel}/{candidate_name}"
        new_full = idx.safe_path(new_rel)
        counter += 1

    new_size = 0
    fd, tmp_name = tempfile.mkstemp(prefix=".rhyolite-webp-", suffix=".tmp", dir=str(new_full.parent))
    try:
        with os.fdopen(fd, "wb") as out:
            while True:
                chunk = await file.read(state.UPLOAD_CHUNK_BYTES)
                if not chunk:
                    break
                new_size += len(chunk)
                if new_size > state.UPLOAD_MAX_BYTES:
                    raise HTTPException(status_code=413, detail="File exceeds 25 MB limit")
                out.write(chunk)
        if new_size == 0:
            raise HTTPException(status_code=400, detail="Converted file is empty")
        os.replace(tmp_name, new_full)
    except HTTPException:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise

    # Rewrite references across vault notes using fresh disk reads under a lock
    # so concurrent image conversions cannot clobber each other's link updates.
    changed_notes: list[str] = []
    with _REWRITE_LOCK:
        with idx._lock:
            note_rels = list(idx.notes.keys())
        for note_rel in note_rels:
            try:
                note_full = idx.safe_path(note_rel)
                current = note_full.read_text(encoding="utf-8")
            except (OSError, UnicodeDecodeError, ValueError):
                continue
            updated, rep_count = rewrite_image_references(current, orig_rel, new_rel)
            if rep_count > 0 and updated != current:
                try:
                    tmp_note = note_full.with_suffix(note_full.suffix + ".rhyolite-tmp")
                    tmp_note.write_text(updated, encoding="utf-8")
                    os.replace(tmp_note, note_full)
                    changed_notes.append(note_rel)
                except (OSError, ValueError):
                    continue

    # Move original image safely to Trash
    trashed_name = move_to_trash(idx.vault_dir, orig_full, orig_rel)

    # Incremental index update (no full reindex needed)
    with idx._lock:
        if orig_rel in idx.attachments:
            idx.attachments.remove(orig_rel)
        old_name_low = Path(orig_rel).name.lower()
        old_bucket = idx.attachments_by_name.get(old_name_low)
        if old_bucket and orig_rel in old_bucket:
            old_bucket.remove(orig_rel)
            if not old_bucket:
                idx.attachments_by_name.pop(old_name_low, None)
    idx.register_attachment(new_rel)
    for note_rel in changed_notes:
        idx.upsert_note(note_rel)

    return {
        "original_path": orig_rel,
        "new_path": new_rel,
        "original_size": orig_size,
        "new_size": new_size,
        "updated_notes": len(changed_notes),
        "trashed_name": trashed_name,
    }
