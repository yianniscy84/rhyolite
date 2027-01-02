"""Bulk note transformation routes: tag rename/merge and global search & replace."""

from __future__ import annotations

import os
import re
from typing import Any

import yaml
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from app.indexer import FENCE_LINE_RE, FRONTMATTER_RE, VaultIndex, normalize_rel

router = APIRouter(prefix="/api", tags=["bulk_tools"])


class TagRenameRequest(BaseModel):
    old_tag: str = Field(min_length=1, max_length=120)
    new_tag: str = Field(min_length=1, max_length=120)
    include_subtags: bool = True
    dry_run: bool = True


class SearchReplaceRequest(BaseModel):
    query: str = Field(min_length=1, max_length=300)
    replacement: str = Field(max_length=1000)
    case_sensitive: bool = False
    whole_word: bool = False
    paths: list[str] | None = None
    dry_run: bool = True


def _get_index(request: Request) -> VaultIndex:
    from app.main import _get_index as main_get_index

    return main_get_index(request)


def _clean_tag(raw: str) -> str:
    return raw.strip().lstrip("#").strip()


def _atomic_write(full_path: Any, content: str) -> None:
    tmp = full_path.with_suffix(full_path.suffix + ".rhyolite-tmp")
    tmp.write_text(content, encoding="utf-8")
    os.replace(tmp, full_path)


def rename_tag_in_content(
    content: str,
    old_tag: str,
    new_tag: str,
    include_subtags: bool = True,
) -> tuple[str, int, int]:
    """Rename or merge a tag in YAML frontmatter and inline body (skipping code).

    Returns (updated_content, total_matches, subtag_matches).
    """
    old_clean = _clean_tag(old_tag)
    new_clean = _clean_tag(new_tag)
    if not old_clean or not new_clean:
        return content, 0, 0

    old_low = old_clean.lower()
    total_matches = 0
    subtag_matches = 0

    # 1. Frontmatter tags
    fm_match = FRONTMATTER_RE.match(content)
    prefix_out = ""
    body = content
    if fm_match:
        raw_fm = fm_match.group(1)
        body = content[fm_match.end() :]
        fm_changed = False
        try:
            parsed = yaml.safe_load(raw_fm)
        except Exception:
            parsed = None
        if isinstance(parsed, dict) and "tags" in parsed:
            raw_tags = parsed["tags"]
            items: list[str] | None = None
            was_string = False
            if isinstance(raw_tags, list):
                items = [str(t).strip() for t in raw_tags]
            elif isinstance(raw_tags, str):
                was_string = True
                items = [t.strip() for t in re.split(r"[,\s]+", raw_tags) if t.strip()]
            if items is not None:
                updated_items: list[str] = []
                seen_low: set[str] = set()
                for item in items:
                    stripped = item.lstrip("#")
                    low = stripped.lower()
                    new_item = item
                    if low == old_low:
                        new_item = f"#{new_clean}" if item.startswith("#") else new_clean
                        total_matches += 1
                        fm_changed = True
                    elif include_subtags and low.startswith(old_low + "/"):
                        suffix = stripped[len(old_clean) :]
                        new_item = f"#{new_clean}{suffix}" if item.startswith("#") else f"{new_clean}{suffix}"
                        total_matches += 1
                        subtag_matches += 1
                        fm_changed = True
                    key = new_item.lstrip("#").lower()
                    if key not in seen_low:
                        seen_low.add(key)
                        updated_items.append(new_item)
                if fm_changed:
                    parsed["tags"] = " ".join(updated_items) if was_string else updated_items
                    dumped = yaml.safe_dump(parsed, allow_unicode=True, sort_keys=False).strip()
                    newline = "\r\n" if "\r\n" in fm_match.group(0) else "\n"
                    prefix_out = f"---{newline}{dumped}{newline}---{newline}"
        if not fm_changed:
            prefix_out = fm_match.group(0)

    # 2. Inline body tags (skip fenced code blocks and inline code spans)
    if include_subtags:
        inline_re = re.compile(
            r"(^|[\s(])#(" + re.escape(old_clean) + r"(?:/[A-Za-z0-9_/-]+)?)(?=$|[^A-Za-z0-9_/-])",
            re.IGNORECASE,
        )
    else:
        inline_re = re.compile(
            r"(^|[\s(])#(" + re.escape(old_clean) + r")(?=$|[^A-Za-z0-9_/-])",
            re.IGNORECASE,
        )

    def replace_segment(seg: str) -> str:
        nonlocal total_matches, subtag_matches

        def _sub(m: re.Match[str]) -> str:
            nonlocal total_matches, subtag_matches
            lead = m.group(1)
            matched = m.group(2)
            total_matches += 1
            if matched.lower().startswith(old_low + "/"):
                subtag_matches += 1
                suffix = matched[len(old_clean) :]
                return f"{lead}#{new_clean}{suffix}"
            return f"{lead}#{new_clean}"

        return inline_re.sub(_sub, seg)

    lines_out: list[str] = []
    in_fence = False
    for line in body.splitlines(keepends=True):
        if FENCE_LINE_RE.match(line):
            in_fence = not in_fence
            lines_out.append(line)
            continue
        if in_fence:
            lines_out.append(line)
            continue
        # Split on inline code spans so `#tag` inside backticks is untouched
        parts = re.split(r"(`[^`\n]+`)", line)
        for i in range(0, len(parts), 2):
            parts[i] = replace_segment(parts[i])
        lines_out.append("".join(parts))

    updated = prefix_out + "".join(lines_out)
    return updated, total_matches, subtag_matches


@router.post("/tags/rename")
def rename_tag(request: Request, body: TagRenameRequest) -> dict[str, Any]:
    old_clean = _clean_tag(body.old_tag)
    new_clean = _clean_tag(body.new_tag)
    if not old_clean or not new_clean:
        raise HTTPException(status_code=400, detail="Tag names cannot be empty")
    if not re.match(r"^[A-Za-z][A-Za-z0-9_/-]*$", new_clean):
        raise HTTPException(status_code=400, detail="Invalid new tag name")

    idx = _get_index(request)
    affected: list[dict[str, Any]] = []
    total_matches = 0
    total_subtag_matches = 0
    changed_paths: list[str] = []

    with idx._lock:
        for rel_path, rec in sorted(idx.notes.items(), key=lambda x: x[0].lower()):
            updated, count, sub_count = rename_tag_in_content(
                rec.content,
                old_clean,
                new_clean,
                include_subtags=body.include_subtags,
            )
            if count <= 0:
                continue
            total_matches += count
            total_subtag_matches += sub_count
            affected.append(
                {
                    "path": rel_path,
                    "title": rec.title,
                    "matches": count,
                    "subtag_matches": sub_count,
                }
            )
            if not body.dry_run and updated != rec.content:
                try:
                    full = idx.safe_path(rel_path)
                    _atomic_write(full, updated)
                    changed_paths.append(rel_path)
                except ValueError:
                    continue

    if not body.dry_run and changed_paths:
        for p in changed_paths:
            idx.upsert_note(p)

    return {
        "old_tag": old_clean,
        "new_tag": new_clean,
        "affected": affected,
        "total_notes": len(affected),
        "total_matches": total_matches,
        "total_subtag_matches": total_subtag_matches,
        "applied": not body.dry_run,
    }


@router.post("/search/replace")
def search_replace(request: Request, body: SearchReplaceRequest) -> dict[str, Any]:
    flags = 0 if body.case_sensitive else re.IGNORECASE
    escaped = re.escape(body.query)
    pat = re.compile(rf"\b{escaped}\b" if body.whole_word else escaped, flags)
    allowed_paths = (
        {normalize_rel(p).lower() for p in body.paths}
        if body.paths is not None
        else None
    )

    idx = _get_index(request)
    affected: list[dict[str, Any]] = []
    total_matches = 0
    changed_paths: list[str] = []

    with idx._lock:
        for rel_path, rec in sorted(idx.notes.items(), key=lambda x: x[0].lower()):
            if allowed_paths is not None and rel_path.lower() not in allowed_paths:
                continue
            matches = list(pat.finditer(rec.content))
            if not matches:
                continue
            previews: list[dict[str, Any]] = []
            for line_idx, line in enumerate(rec.content.splitlines(), start=1):
                if pat.search(line):
                    after_line = pat.sub(lambda _m: body.replacement, line)
                    previews.append(
                        {
                            "line": line_idx,
                            "before": line.strip()[:180],
                            "after": after_line.strip()[:180],
                        }
                    )
                    if len(previews) >= 5:
                        break
            total_matches += len(matches)
            affected.append(
                {
                    "path": rel_path,
                    "title": rec.title,
                    "count": len(matches),
                    "previews": previews,
                }
            )
            if not body.dry_run:
                updated = pat.sub(lambda _m: body.replacement, rec.content)
                if updated != rec.content:
                    try:
                        full = idx.safe_path(rel_path)
                        _atomic_write(full, updated)
                        changed_paths.append(rel_path)
                    except ValueError:
                        continue

    if not body.dry_run and changed_paths:
        for p in changed_paths:
            idx.upsert_note(p)

    return {
        "query": body.query,
        "replacement": body.replacement,
        "affected": affected,
        "total_notes": len(affected),
        "total_matches": total_matches,
        "applied": not body.dry_run,
    }
