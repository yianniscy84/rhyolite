"""Constants, regexes, ignore/frontmatter/wikilink helpers, and NoteRecord for VaultIndex."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml

# Matches [[Target]], [[Target|Alias]], [[Target#Heading|Alias]]
WIKILINK_RE = re.compile(r"(?<!!)\[\[([^\[\]\n]+)\]\]")
# Matches ![[image.png]] or ![[image.png|400]]
EMBED_RE = re.compile(r"!\[\[([^\[\]\n]+)\]\]")
# Matches inline #tags (not inside URLs/headings)
TAG_RE = re.compile(r"(?:^|[\s(])#([A-Za-z][A-Za-z0-9_/-]*)")
# Fenced code blocks to strip before extracting links/tags
FENCE_RE = re.compile(r"```[\s\S]*?```|~~~[\s\S]*?~~~")
# Inline code spans to strip before extracting links/tags
INLINE_CODE_RE = re.compile(r"`[^`\n]+`")
# YAML frontmatter at top of file
FRONTMATTER_RE = re.compile(r"\A---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|\Z)")
# Precompiled task and fence regexes for search/tasks aggregation
TASK_LINE_RE = re.compile(r"^\s*[-*+]\s+\[([ xX])\]\s+(.+)$")
TASK_ANY_RE = re.compile(r"^\s*[-*+]\s+\[[ xX]\]\s+", re.MULTILINE)
FENCE_LINE_RE = re.compile(r"^\s*(```|~~~)")

IGNORED_DIRS = {".obsidian", ".git", ".trash", ".rhyolite", "node_modules", "__pycache__"}
SETTINGS_FILE_REL = ".rhyolite/settings.json"
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".avif"}


def normalize_rel(rel_path: str) -> str:
    """Normalize relative vault path to forward slashes without leading slash."""
    return rel_path.replace("\\", "/").strip("/")


def normalize_ignored_patterns(raw: Any) -> list[str]:
    """Normalize user-configured ignored folder names or relative paths."""
    if not isinstance(raw, list):
        return []
    result: list[str] = []
    seen: set[str] = set()
    for item in raw:
        if not isinstance(item, str):
            continue
        cleaned = normalize_rel(item.strip())
        if not cleaned or len(cleaned) > 200:
            continue
        parts = [p for p in cleaned.split("/") if p]
        if not parts or any(p in {".", ".."} for p in parts):
            continue
        normalized = "/".join(parts)
        key = normalized.lower()
        if key in seen:
            continue
        seen.add(key)
        result.append(normalized)
        if len(result) >= 100:
            break
    return result


def load_vault_ignored_folders(vault_dir: Path) -> list[str]:
    """Read ignoredFolders from vault_dir/.rhyolite/settings.json safely."""
    path = vault_dir / SETTINGS_FILE_REL
    if not path.is_file():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return normalize_ignored_patterns(data.get("ignoredFolders"))
    except Exception:
        pass
    return []


def load_vault_templates_folder(vault_dir: Path) -> str:
    """Read templatesFolder from vault_dir/.rhyolite/settings.json safely."""
    path = vault_dir / SETTINGS_FILE_REL
    if not path.is_file():
        return "Templates"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            raw = data.get("templatesFolder")
            if isinstance(raw, str) and raw.strip():
                cleaned = normalize_rel(raw.strip())
                if cleaned and ".." not in cleaned.split("/"):
                    return cleaned
    except Exception:
        pass
    return "Templates"


def is_path_user_ignored(rel: Path, patterns: list[str]) -> bool:
    """Return True if a relative folder or file path matches any ignoredFolders entry.

    - Single folder name (no '/'): matches any directory segment at any depth (case-insensitive).
    - Relative path (contains '/'): matches that path or any descendant (case-insensitive).
    Note: callers may pass pre-lowercased patterns for hot loops.
    """
    if not patterns:
        return False
    parts_low = [p.lower() for p in rel.parts]
    rel_low = "/".join(parts_low)
    for pat in patterns:
        pat_low = pat.lower() if any(c.isupper() for c in pat) else pat
        if "/" in pat_low:
            if rel_low == pat_low or rel_low.startswith(pat_low + "/"):
                return True
        else:
            if pat_low in parts_low:
                return True
    return False


def strip_code(text: str) -> str:
    """Remove fenced and inline code so links/tags inside code are ignored."""
    text = FENCE_RE.sub(lambda m: "\n" * m.group(0).count("\n"), text)
    text = INLINE_CODE_RE.sub(" ", text)
    return text


def parse_frontmatter(content: str) -> tuple[dict[str, Any], str]:
    """Parse optional YAML frontmatter and return (metadata_dict, body)."""
    m = FRONTMATTER_RE.match(content)
    if not m:
        return {}, content
    raw = m.group(1)
    try:
        parsed = yaml.safe_load(raw)
        meta = parsed if isinstance(parsed, dict) else {}
    except Exception:
        meta = {}
    return meta, content[m.end() :]


def parse_wikilink_target(raw_inner: str) -> tuple[str, str]:
    """Return (target_without_heading, display_alias)."""
    parts = raw_inner.split("|", 1)
    target = parts[0].strip()
    alias = parts[1].strip() if len(parts) > 1 else ""
    if "#" in target:
        target = target.split("#", 1)[0].strip()
    return target, alias


@dataclass
class NoteRecord:
    path: str  # relative posix path, e.g. "Projects/Rhyolite.md"
    title: str  # filename without .md
    folder: str  # parent relative folder or ""
    content: str
    frontmatter: dict[str, Any] = field(default_factory=dict)
    tags: list[str] = field(default_factory=list)
    aliases: list[str] = field(default_factory=list)
    raw_links: list[str] = field(default_factory=list)
    resolved_links: list[str] = field(default_factory=list)
    link_snippets: dict[str, str] = field(default_factory=dict)
    link_contexts: dict[str, dict[str, Any]] = field(default_factory=dict)
    content_low: str = ""
    clean_text: str = ""
    has_task: bool = False
    mtime: float = 0.0
    size: int = 0
