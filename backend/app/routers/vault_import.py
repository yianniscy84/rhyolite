"""Vault .zip import route with Zip Slip, Zip Bomb, and extension guards."""

from __future__ import annotations

import os
import stat
import tempfile
import zipfile
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile

from app.indexer import normalize_rel

router = APIRouter(prefix="/api/vaults", tags=["vaults"])

MAX_IMPORT_ZIP_BYTES = 100 * 1024 * 1024  # 100 MB compressed
MAX_IMPORT_FILE_BYTES = 25 * 1024 * 1024  # 25 MB uncompressed per entry
MAX_IMPORT_TOTAL_BYTES = 250 * 1024 * 1024  # 250 MB uncompressed total
MAX_IMPORT_FILES = 5000
UPLOAD_CHUNK_BYTES = 1024 * 1024
EXTRACT_CHUNK_BYTES = 64 * 1024

IGNORED_PARTS = {
    ".git",
    ".trash",
    ".obsidian",
    ".rhyolite",
    "__MACOSX",
    "node_modules",
    "__pycache__",
}


def _is_symlink(info: zipfile.ZipInfo) -> bool:
    mode = info.external_attr >> 16
    return stat.S_ISLNK(mode)


def _clean_member_parts(raw_name: str) -> list[str] | None:
    """Return normalized path segments or None if unsafe/ignored."""
    if not raw_name or "\x00" in raw_name:
        return None
    name = raw_name.replace("\\", "/")
    if name.startswith("/") or (len(name) >= 2 and name[1] == ":" and name[0].isalpha()):
        return None
    raw_parts = [p for p in name.split("/") if p and p != "."]
    if not raw_parts:
        return None
    if any(p == ".." for p in raw_parts):
        return None
    return raw_parts


def _is_ignored_parts(parts: list[str]) -> bool:
    for part in parts:
        if part in IGNORED_PARTS or part.startswith("."):
            return True
    if parts[-1].lower().endswith(".tmp"):
        return True
    return False


def _detect_shared_root(infos: list[zipfile.ZipInfo]) -> str | None:
    roots: set[str] = set()
    has_files = False
    for info in infos:
        if info.is_dir() or _is_symlink(info):
            continue
        parts = _clean_member_parts(info.filename)
        if not parts or _is_ignored_parts(parts):
            continue
        has_files = True
        if len(parts) < 2:
            return None
        roots.add(parts[0])
        if len(roots) > 1:
            return None
    if has_files and len(roots) == 1:
        return next(iter(roots))
    return None


@router.post("/import")
async def import_vault_zip(
    request: Request,
    file: UploadFile = File(...),
    target: str = Form("active"),
    vault_name: str = Form(""),
    conflict: str = Form("overwrite"),
    strip_root: bool = Form(True),
) -> dict[str, Any]:
    from app import main as state

    target_mode = target.strip().lower()
    if target_mode not in {"active", "new"}:
        raise HTTPException(status_code=400, detail="Invalid target mode.")

    conflict_mode = conflict.strip().lower()
    if conflict_mode not in {"overwrite", "skip", "rename"}:
        raise HTTPException(status_code=400, detail="Invalid conflict mode.")

    filename = (file.filename or "").lower()
    if not filename.endswith(".zip"):
        raise HTTPException(status_code=400, detail="Please upload a .zip archive.")

    allowed_exts = set(state.ALLOWED_UPLOAD_EXTS) | {".md"}

    tmp_fd, tmp_path = tempfile.mkstemp(suffix=".zip", prefix="rhyolite-import-")
    total_uploaded = 0
    try:
        with os.fdopen(tmp_fd, "wb") as tmp_file:
            while True:
                chunk = await file.read(UPLOAD_CHUNK_BYTES)
                if not chunk:
                    break
                total_uploaded += len(chunk)
                if total_uploaded > MAX_IMPORT_ZIP_BYTES:
                    raise HTTPException(
                        status_code=413,
                        detail="Zip archive exceeds the 100 MB upload limit.",
                    )
                tmp_file.write(chunk)
    except HTTPException:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise
    except Exception as exc:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise HTTPException(status_code=400, detail="Failed to read uploaded archive.") from exc

    created_vault = False
    target_dir: Path | None = None
    try:
        try:
            zf = zipfile.ZipFile(tmp_path, "r")
        except zipfile.BadZipFile as exc:
            raise HTTPException(status_code=400, detail="Invalid or corrupted .zip archive.") from exc

        with zf:
            infos = zf.infolist()
            stripped_root = _detect_shared_root(infos) if strip_root else None

            if target_mode == "new":
                state._require_admin_request(request)
                state._deny_scoped_vault_management(request)
                scope_dir = state._user_vaults_root(request)
                if scope_dir is None:
                    raise HTTPException(
                        status_code=400,
                        detail="Creating a new vault requires VAULTS_DIR to be configured.",
                    )
                fallback_name = Path(file.filename or "Imported").stem
                raw_vault_name = vault_name.strip() or stripped_root or fallback_name
                try:
                    sanitized = state._sanitize_vault_name(raw_vault_name)
                except ValueError as exc:
                    raise HTTPException(status_code=400, detail=str(exc)) from exc
                target_dir = (scope_dir / sanitized).resolve()
                if scope_dir not in target_dir.parents:
                    raise HTTPException(status_code=400, detail="Invalid vault path.")
                if target_dir.exists():
                    raise HTTPException(status_code=409, detail="Vault already exists.")
                target_dir.mkdir(parents=True, exist_ok=True)
                hidden = state._load_hidden_vaults(scope_dir)
                if sanitized in hidden:
                    hidden.discard(sanitized)
                    state._save_hidden_vaults(scope_dir, hidden)
                state._set_active_vault_for_user(request, target_dir)
                idx = state._get_or_create_index(target_dir)
                created_vault = True
            else:
                idx = state._get_index(request)
                target_dir = idx.vault_dir

            imported = 0
            overwritten = 0
            skipped = 0
            rejected = 0
            total_extracted = 0
            extracted_count = 0
            rejected_samples: list[str] = []

            for info in infos:
                if info.is_dir():
                    continue
                if _is_symlink(info):
                    rejected += 1
                    if len(rejected_samples) < 5:
                        rejected_samples.append(info.filename)
                    continue

                parts = _clean_member_parts(info.filename)
                if parts is None:
                    rejected += 1
                    if len(rejected_samples) < 5:
                        rejected_samples.append(info.filename)
                    continue

                if _is_ignored_parts(parts):
                    skipped += 1
                    continue

                if stripped_root and parts[0] == stripped_root:
                    parts = parts[1:]
                if not parts:
                    continue
                if _is_ignored_parts(parts):
                    skipped += 1
                    continue

                rel_candidate = normalize_rel("/".join(parts))
                ext = Path(rel_candidate).suffix.lower()
                if ext not in allowed_exts:
                    rejected += 1
                    if len(rejected_samples) < 5:
                        rejected_samples.append(rel_candidate)
                    continue

                try:
                    dest = idx.safe_path(rel_candidate)
                except ValueError:
                    rejected += 1
                    if len(rejected_samples) < 5:
                        rejected_samples.append(rel_candidate)
                    continue

                if extracted_count >= MAX_IMPORT_FILES:
                    raise HTTPException(
                        status_code=413,
                        detail=f"Zip archive exceeds the {MAX_IMPORT_FILES} file limit.",
                    )

                existed = dest.exists()
                if existed:
                    if conflict_mode == "skip":
                        skipped += 1
                        continue
                    if conflict_mode == "rename":
                        stem = dest.stem
                        suffix = dest.suffix
                        counter = 1
                        while True:
                            suffix_tag = "-imported" if counter == 1 else f"-imported-{counter}"
                            candidate = dest.with_name(f"{stem}{suffix_tag}{suffix}")
                            if not candidate.exists():
                                dest = candidate
                                break
                            counter += 1
                        existed = False

                dest.parent.mkdir(parents=True, exist_ok=True)
                file_written = 0
                tmp_dest: str | None = None
                try:
                    # Write to a temp file in the destination folder, then
                    # replace atomically so a failed overwrite keeps the old file.
                    fd, tmp_dest = tempfile.mkstemp(
                        prefix=".rhyolite-import-", dir=str(dest.parent)
                    )
                    with os.fdopen(fd, "wb") as out, zf.open(info, "r") as src:
                        while True:
                            chunk = src.read(EXTRACT_CHUNK_BYTES)
                            if not chunk:
                                break
                            file_written += len(chunk)
                            total_extracted += len(chunk)
                            if file_written > MAX_IMPORT_FILE_BYTES:
                                raise HTTPException(
                                    status_code=413,
                                    detail=f"File '{rel_candidate}' exceeds the 25 MB size limit.",
                                )
                            if total_extracted > MAX_IMPORT_TOTAL_BYTES:
                                raise HTTPException(
                                    status_code=413,
                                    detail="Extracted archive exceeds the 250 MB total size limit.",
                                )
                            out.write(chunk)
                    os.replace(tmp_dest, dest)
                    tmp_dest = None
                except HTTPException:
                    if tmp_dest and os.path.exists(tmp_dest):
                        os.unlink(tmp_dest)
                    raise
                except Exception:
                    if tmp_dest and os.path.exists(tmp_dest):
                        os.unlink(tmp_dest)
                    rejected += 1
                    if len(rejected_samples) < 5:
                        rejected_samples.append(rel_candidate)
                    continue

                extracted_count += 1
                if existed:
                    overwritten += 1
                else:
                    imported += 1

            idx.reindex()
            warnings: list[str] = []
            if rejected > 0:
                sample_str = ", ".join(rejected_samples)
                extra = "" if rejected <= len(rejected_samples) else f" (+{rejected - len(rejected_samples)} more)"
                warnings.append(f"Ignored {rejected} unsafe or unsupported file(s): {sample_str}{extra}")

            return {
                "vault": target_dir.name,
                "created_vault": created_vault,
                "imported": imported,
                "overwritten": overwritten,
                "skipped": skipped,
                "rejected": rejected,
                "stripped_root": stripped_root,
                "warnings": warnings,
            }
    finally:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
