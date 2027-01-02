"""Shared constants and filesystem helpers for vault maintenance routes."""

from __future__ import annotations

import os
import re
import stat as stat_mod
from pathlib import Path

from fastapi import Request

from app.indexer import IGNORED_DIRS, VaultIndex, is_path_user_ignored

MD_LINK_TARGET_RE = re.compile(r"!?\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
METADATA_DIRS = {".rhyolite", ".obsidian", ".git"}
MAX_TOP_FILES = 10
MAX_ISSUES_PER_CATEGORY = 50
CONVERTIBLE_IMAGE_EXTS = {".png", ".jpg", ".jpeg"}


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
