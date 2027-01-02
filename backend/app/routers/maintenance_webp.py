"""WebP image listing, link rewriting, and replacement routes."""

from __future__ import annotations

import os
import re
import tempfile
import threading
from pathlib import Path
from typing import Any
from urllib.parse import quote, unquote

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile

from app.indexer import EMBED_RE, FENCE_LINE_RE, normalize_rel
from app.routers.maintenance_common import CONVERTIBLE_IMAGE_EXTS, MD_LINK_TARGET_RE

router = APIRouter(tags=["maintenance"])

_REWRITE_LOCK = threading.Lock()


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
