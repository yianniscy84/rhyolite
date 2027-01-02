"""Wikilink rewriting helpers for note and folder renames."""

from __future__ import annotations

import os
import re
from pathlib import Path
from typing import TYPE_CHECKING

from app.indexer_helpers import normalize_rel

if TYPE_CHECKING:
    from app.indexer import VaultIndex


def rewrite_wikilinks(idx: VaultIndex, old_rel: str, new_rel: str) -> int:
    """Rewrite [[old]] wikilinks across vault notes when a note is renamed.

    Preserves aliases (|alias) and headings (#heading), and skips fenced/inline code.
    Returns the number of notes updated.
    """
    old_no_ext = old_rel[:-3] if old_rel.lower().endswith(".md") else old_rel
    new_no_ext = new_rel[:-3] if new_rel.lower().endswith(".md") else new_rel
    old_stem = Path(old_no_ext).name
    new_stem = Path(new_no_ext).name

    old_no_ext_low = old_no_ext.lower()
    old_stem_low = old_stem.lower()
    same_stem = old_stem_low == new_stem.lower()

    # Check whether the old stem was unique across the vault
    is_unique_stem = len(idx.by_stem.get(old_stem_low, [])) <= 1

    def replace_in_segment(segment: str) -> tuple[str, bool]:
        changed = False

        def _sub(match: re.Match[str]) -> str:
            nonlocal changed
            inner = match.group(1)
            prefix = "!" if match.group(0).startswith("![[") else ""
            parts = inner.split("|", 1)
            raw_target = parts[0].strip()
            alias_part = f"|{parts[1]}" if len(parts) > 1 else ""

            if "#" in raw_target:
                target_path, heading = raw_target.split("#", 1)
                target_path = target_path.strip()
                heading_part = f"#{heading}"
            else:
                target_path = raw_target
                heading_part = ""

            norm_t = normalize_rel(target_path)
            t_no_ext = norm_t[:-3] if norm_t.lower().endswith(".md") else norm_t
            t_low = t_no_ext.lower()

            matched = False
            replacement_target = target_path
            if t_low == old_no_ext_low:
                matched = True
                # Preserve short form if old target had no folder and new stem is unambiguous
                if "/" not in t_no_ext and "/" in new_no_ext:
                    replacement_target = new_no_ext
                elif "/" not in t_no_ext:
                    replacement_target = new_stem
                else:
                    replacement_target = new_no_ext
            elif is_unique_stem and t_low == old_stem_low and not same_stem:
                matched = True
                replacement_target = new_stem if "/" not in new_no_ext else new_no_ext

            if not matched:
                return match.group(0)
            changed = True
            return f"{prefix}[[{replacement_target}{heading_part}{alias_part}]]"

        link_or_embed_re = re.compile(r"!?\[\[([^\[\]\n]+)\]\]")
        updated = link_or_embed_re.sub(_sub, segment)
        return updated, changed

    def rewrite_content(content: str) -> tuple[str, bool]:
        # Split around fenced code blocks and inline code so code stays untouched
        code_re = re.compile(r"(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)")
        parts = code_re.split(content)
        any_changed = False
        for i in range(0, len(parts), 2):
            parts[i], ch = replace_in_segment(parts[i])
            if ch:
                any_changed = True
        return "".join(parts), any_changed

    # Compute changed content under the lock, then write files outside it
    # so API reads and polling are not blocked by disk writes.
    changes: list[tuple[str, Path, str]] = []
    with idx._lock:
        for rel_str, rec in list(idx.notes.items()):
            if rel_str == old_rel or rel_str == new_rel:
                continue
            new_content, changed = rewrite_content(rec.content)
            if not changed:
                continue
            full = (idx.vault_dir / rel_str).resolve()
            if not full.is_file() or idx.vault_dir not in full.parents:
                continue
            changes.append((rel_str, full, new_content))

    updated_count = 0
    written: list[tuple[str, Path]] = []
    for rel_str, full, new_content in changes:
        try:
            tmp = full.with_suffix(full.suffix + ".rhyolite-tmp")
            tmp.write_text(new_content, encoding="utf-8")
            os.replace(tmp, full)
        except OSError:
            continue
        written.append((rel_str, full))
        updated_count += 1

    if written:
        with idx._lock:
            for rel_str, full in written:
                rec = idx._parse_file(full)
                if rec is not None:
                    old = idx.notes.get(rel_str)
                    if old is not None:
                        idx._remove_note_relations(old)
                    idx.notes[rel_str] = rec
                    idx._add_note_relations(rec)
    return updated_count


def rewrite_wikilinks_for_folder(idx: VaultIndex, old_rel: str, new_rel: str) -> int:
    """Rewrite folder-qualified wikilinks ([[Old/Note]]) after a folder move.

    Call before renaming the folder on disk so moved notes can still be read
    and rewritten in place. Returns the number of notes updated.
    """
    old_base = normalize_rel(old_rel).rstrip("/")
    new_base = normalize_rel(new_rel).rstrip("/")
    if not old_base or old_base == new_base:
        return 0
    old_prefix_low = old_base.lower() + "/"
    old_base_low = old_base.lower()
    code_re = re.compile(r"(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)")
    link_or_embed_re = re.compile(r"!?\[\[([^\[\]\n]+)\]\]")

    def replace_in_segment(segment: str) -> tuple[str, bool]:
        changed = False

        def _sub(match: re.Match[str]) -> str:
            nonlocal changed
            inner = match.group(1)
            prefix = "!" if match.group(0).startswith("![[") else ""
            parts = inner.split("|", 1)
            raw_target = parts[0].strip()
            alias_part = f"|{parts[1]}" if len(parts) > 1 else ""
            if "#" in raw_target:
                target_path, heading = raw_target.split("#", 1)
                target_path = target_path.strip()
                heading_part = f"#{heading}"
            else:
                target_path = raw_target
                heading_part = ""
            norm_t = normalize_rel(target_path)
            t_no_ext = norm_t[:-3] if norm_t.lower().endswith(".md") else norm_t
            t_low = t_no_ext.lower()
            if t_low == old_base_low:
                replacement = new_base
            elif t_low.startswith(old_prefix_low):
                replacement = new_base + t_no_ext[len(old_base) :]
            else:
                return match.group(0)
            changed = True
            return f"{prefix}[[{replacement}{heading_part}{alias_part}]]"

        updated = link_or_embed_re.sub(_sub, segment)
        return updated, changed

    def rewrite_content(content: str) -> tuple[str, bool]:
        parts = code_re.split(content)
        any_changed = False
        for i in range(0, len(parts), 2):
            parts[i], ch = replace_in_segment(parts[i])
            if ch:
                any_changed = True
        return "".join(parts), any_changed

    changes: list[tuple[str, Path, str]] = []
    with idx._lock:
        for rel_str, rec in list(idx.notes.items()):
            new_content, changed = rewrite_content(rec.content)
            if not changed:
                continue
            full = (idx.vault_dir / rel_str).resolve()
            if not full.is_file() or idx.vault_dir not in full.parents:
                continue
            changes.append((rel_str, full, new_content))

    updated_count = 0
    written: list[tuple[str, Path]] = []
    for rel_str, full, new_content in changes:
        try:
            tmp = full.with_suffix(full.suffix + ".rhyolite-tmp")
            tmp.write_text(new_content, encoding="utf-8")
            os.replace(tmp, full)
        except OSError:
            continue
        written.append((rel_str, full))
        updated_count += 1

    if written:
        with idx._lock:
            for rel_str, full in written:
                rec = idx._parse_file(full)
                if rec is not None:
                    old = idx.notes.get(rel_str)
                    if old is not None:
                        idx._remove_note_relations(old)
                    idx.notes[rel_str] = rec
                    idx._add_note_relations(rec)
    return updated_count
