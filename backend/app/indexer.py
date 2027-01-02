"""In-memory Obsidian-compatible Markdown vault indexer."""

from __future__ import annotations

import hashlib
import json
import os
import re
import threading
import time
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
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".avif"}


def normalize_rel(rel_path: str) -> str:
    """Normalize relative vault path to forward slashes without leading slash."""
    return rel_path.replace("\\", "/").strip("/")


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


class VaultIndex:
    """Thread-safe index over a plain folder of Markdown files."""

    def __init__(self, vault_dir: Path) -> None:
        self.vault_dir = vault_dir.resolve()
        self._lock = threading.RLock()
        self._reindex_state_lock = threading.Lock()
        self._reindexing = False
        self._reindex_pending = False
        self._reindex_event = threading.Event()
        self._reindex_event.set()
        self.notes: dict[str, NoteRecord] = {}
        self.by_stem: dict[str, list[str]] = {}
        self.by_alias: dict[str, list[str]] = {}
        self.by_path_no_ext: dict[str, str] = {}
        self.backlinks: dict[str, list[dict[str, str]]] = {}
        self.tags: dict[str, list[str]] = {}
        self.attachments: list[str] = []
        self.attachments_by_name: dict[str, list[str]] = {}
        self.empty_folders: list[tuple[str, ...]] = []
        self._paths_signature: int = 0
        self.custom_ignored: list[str] = []
        self.custom_ignored_low: list[str] = []
        self.last_indexed: float = 0.0
        self.reload_ignored_folders()
        self.reindex()

    def reload_ignored_folders(self) -> list[str]:
        """Reload user-configured ignoredFolders from .rhyolite/settings.json."""
        with self._lock:
            self.custom_ignored = load_vault_ignored_folders(self.vault_dir)
            self.custom_ignored_low = [p.lower() for p in self.custom_ignored]
            return list(self.custom_ignored)

    def _is_dir_ignored(self, rel: Path) -> bool:
        if any(part in IGNORED_DIRS or part.startswith(".") for part in rel.parts):
            return True
        return is_path_user_ignored(rel, self.custom_ignored_low)

    def register_attachment(self, rel_path: str) -> None:
        """Incrementally add an uploaded attachment path to the in-memory cache."""
        norm = normalize_rel(rel_path)
        if not norm:
            return
        with self._lock:
            if norm not in self.attachments:
                self.attachments.append(norm)
                self.attachments.sort()
                self._paths_signature += self._path_hash(norm)
            name_low = Path(norm).name.lower()
            bucket = self.attachments_by_name.setdefault(name_low, [])
            if norm not in bucket:
                bucket.append(norm)

    def safe_path(self, rel_path: str) -> Path:
        """Resolve a user-supplied relative path safely inside vault_dir."""
        cleaned = normalize_rel(rel_path)
        if not cleaned:
            raise ValueError(f"Invalid path: {rel_path}")
        parts = Path(cleaned).parts
        if any(p in {".", ".."} or p.startswith(".") or p in IGNORED_DIRS for p in parts):
            raise ValueError(f"Invalid path: {rel_path}")
        full = (self.vault_dir / cleaned).resolve()
        if self.vault_dir not in full.parents:
            raise ValueError(f"Path escapes vault: {rel_path}")
        return full

    def _is_ignored(self, rel: Path) -> bool:
        return self._is_dir_ignored(rel)

    def _parse_file(self, full: Path) -> NoteRecord | None:
        rel = full.relative_to(self.vault_dir)
        rel_str = rel.as_posix()
        try:
            content = full.read_text(encoding="utf-8", errors="replace")
            stat = full.stat()
        except OSError:
            return None

        meta, body = parse_frontmatter(content)
        clean_body = strip_code(body)

        # Extract tags (frontmatter + inline)
        tag_set: list[str] = []
        seen_tags: set[str] = set()
        fm_tags = meta.get("tags")
        if isinstance(fm_tags, str):
            fm_items = [t.strip().lstrip("#") for t in re.split(r"[,\s]+", fm_tags) if t.strip()]
        elif isinstance(fm_tags, list):
            fm_items = [str(t).strip().lstrip("#") for t in fm_tags if str(t).strip()]
        else:
            fm_items = []
        for t in fm_items:
            tl = t.lower()
            if tl not in seen_tags:
                seen_tags.add(tl)
                tag_set.append(t)
        for m in TAG_RE.finditer(clean_body):
            t = m.group(1).strip()
            tl = t.lower()
            if t and tl not in seen_tags:
                seen_tags.add(tl)
                tag_set.append(t)

        # Extract aliases (frontmatter aliases/alias)
        alias_values: list[Any] = []
        for meta_key, meta_value in meta.items():
            if str(meta_key).lower() in {"aliases", "alias"}:
                if isinstance(meta_value, str):
                    alias_values.extend(meta_value.split(","))
                elif isinstance(meta_value, list):
                    alias_values.extend(meta_value)
        aliases: list[str] = []
        seen_aliases: set[str] = set()
        for item in alias_values:
            alias = str(item).strip()
            if alias and alias.lower() not in seen_aliases:
                seen_aliases.add(alias.lower())
                aliases.append(alias)

        # Extract wikilinks + precompute snippets once during parse
        raw_links: list[str] = []
        seen_links: set[str] = set()
        for m in WIKILINK_RE.finditer(clean_body):
            target, _ = parse_wikilink_target(m.group(1))
            if target and target not in seen_links:
                seen_links.add(target)
                raw_links.append(target)

        lines = content.splitlines() if raw_links else []
        link_contexts = {t: self._find_snippet_detail(lines, t) for t in raw_links}
        link_snippets = {t: ctx["snippet"] for t, ctx in link_contexts.items()}
        content_low = content.lower()
        clean_text = WIKILINK_RE.sub(" ", strip_code(content))
        has_task = bool(TASK_ANY_RE.search(clean_body))

        stem = full.stem
        folder = rel.parent.as_posix() if rel.parent != Path(".") else ""
        return NoteRecord(
            path=rel_str,
            title=stem,
            folder=folder,
            content=content,
            frontmatter=meta,
            tags=tag_set,
            aliases=aliases,
            raw_links=raw_links,
            link_snippets=link_snippets,
            link_contexts=link_contexts,
            content_low=content_low,
            clean_text=clean_text,
            has_task=has_task,
            mtime=stat.st_mtime,
            size=stat.st_size,
        )

    @staticmethod
    def _path_hash(path: str) -> int:
        return int.from_bytes(hashlib.blake2b(path.encode("utf-8"), digest_size=8).digest(), "big")

    def _recompute_paths_signature(self) -> None:
        total = sum(self._path_hash(p) for p in self.notes)
        total += sum(self._path_hash(a) for a in self.attachments)
        self._paths_signature = total

    def _rebuild_relations(self) -> None:
        """Rebuild lookup maps, backlinks, and tag catalog from in-memory notes."""
        by_stem: dict[str, list[str]] = {}
        by_alias: dict[str, list[str]] = {}
        by_path_no_ext: dict[str, str] = {}
        for rel_str, rec in self.notes.items():
            no_ext = rel_str[:-3] if rel_str.lower().endswith(".md") else rel_str
            by_stem.setdefault(rec.title.lower(), []).append(rel_str)
            for alias in rec.aliases:
                by_alias.setdefault(alias.lower(), []).append(rel_str)
            by_path_no_ext[no_ext.lower()] = rel_str

        self.by_stem = by_stem
        self.by_alias = by_alias
        self.by_path_no_ext = by_path_no_ext

        backlinks: dict[str, list[dict[str, str]]] = {p: [] for p in self.notes}
        tags_map: dict[str, list[str]] = {}

        for src_path, rec in self.notes.items():
            for tag in rec.tags:
                tags_map.setdefault(tag, []).append(src_path)

            resolved: list[str] = []
            for target in rec.raw_links:
                dst = self.resolve_link(target)
                if dst and dst != src_path:
                    if dst in resolved:
                        continue
                    resolved.append(dst)
                    ctx = rec.link_contexts.get(target)
                    entry: dict[str, Any] = {
                        "source": src_path,
                        "title": rec.title,
                        "snippet": ctx["snippet"] if ctx else rec.link_snippets.get(target, ""),
                    }
                    if ctx and ctx.get("line"):
                        entry["line"] = ctx["line"]
                    if ctx and ctx.get("context"):
                        entry["context"] = ctx["context"]
                    backlinks.setdefault(dst, []).append(entry)
            rec.resolved_links = resolved

        self.backlinks = backlinks
        self.tags = {k: sorted(v) for k, v in sorted(tags_map.items(), key=lambda x: x[0].lower())}
        self._recompute_paths_signature()
        self.last_indexed = time.time()

    def _remove_note_relations(self, rec: NoteRecord) -> None:
        no_ext = rec.path[:-3] if rec.path.lower().endswith(".md") else rec.path
        stem_low = rec.title.lower()
        bucket = self.by_stem.get(stem_low)
        if bucket and rec.path in bucket:
            bucket.remove(rec.path)
            if not bucket:
                self.by_stem.pop(stem_low, None)
        for alias in rec.aliases:
            alias_low = alias.lower()
            alias_bucket = self.by_alias.get(alias_low)
            if alias_bucket and rec.path in alias_bucket:
                alias_bucket.remove(rec.path)
                if not alias_bucket:
                    self.by_alias.pop(alias_low, None)
        if self.by_path_no_ext.get(no_ext.lower()) == rec.path:
            self.by_path_no_ext.pop(no_ext.lower(), None)
        for target in rec.resolved_links:
            entries = self.backlinks.get(target)
            if entries:
                self.backlinks[target] = [e for e in entries if e.get("source") != rec.path]
        for tag in rec.tags:
            sources = self.tags.get(tag)
            if sources and rec.path in sources:
                sources.remove(rec.path)
                if sources:
                    self.tags[tag] = sorted(sources)
                else:
                    self.tags.pop(tag, None)

    def _add_note_relations(self, rec: NoteRecord) -> None:
        no_ext = rec.path[:-3] if rec.path.lower().endswith(".md") else rec.path
        self.by_stem.setdefault(rec.title.lower(), []).append(rec.path)
        for alias in rec.aliases:
            self.by_alias.setdefault(alias.lower(), []).append(rec.path)
        self.by_path_no_ext[no_ext.lower()] = rec.path
        self.backlinks.setdefault(rec.path, [])
        for tag in rec.tags:
            sources = self.tags.setdefault(tag, [])
            if rec.path not in sources:
                sources.append(rec.path)
                sources.sort()
        resolved: list[str] = []
        for target in rec.raw_links:
            dst = self.resolve_link(target)
            if dst and dst != rec.path:
                if dst in resolved:
                    continue
                resolved.append(dst)
                ctx = rec.link_contexts.get(target)
                entry: dict[str, Any] = {
                    "source": rec.path,
                    "title": rec.title,
                    "snippet": ctx["snippet"] if ctx else rec.link_snippets.get(target, ""),
                }
                if ctx and ctx.get("line"):
                    entry["line"] = ctx["line"]
                if ctx and ctx.get("context"):
                    entry["context"] = ctx["context"]
                self.backlinks.setdefault(dst, []).append(entry)
        rec.resolved_links = resolved

    def _refresh_unresolved_links(self) -> None:
        """Resolve pending links after a note is added or removed."""
        for src_path, rec in self.notes.items():
            changed = False
            resolved: list[str] = []
            for dst in rec.resolved_links:
                if dst in self.notes:
                    resolved.append(dst)
                else:
                    changed = True
            for target in rec.raw_links:
                dst = self.resolve_link(target)
                if not dst or dst == src_path:
                    continue
                if dst not in resolved:
                    resolved.append(dst)
                    changed = True
                    ctx = rec.link_contexts.get(target)
                    entry: dict[str, Any] = {
                        "source": src_path,
                        "title": rec.title,
                        "snippet": ctx["snippet"] if ctx else rec.link_snippets.get(target, ""),
                    }
                    if ctx and ctx.get("line"):
                        entry["line"] = ctx["line"]
                    if ctx and ctx.get("context"):
                        entry["context"] = ctx["context"]
                    self.backlinks.setdefault(dst, []).append(entry)
            if changed:
                rec.resolved_links = resolved

    def upsert_note(self, rel_path: str) -> None:
        """Incrementally reindex a single note without rebuilding all relations."""
        norm = normalize_rel(rel_path)
        try:
            full = self.safe_path(norm)
        except ValueError:
            return
        if not full.is_file() or not full.name.lower().endswith(".md"):
            return
        rec = self._parse_file(full)
        if rec is None:
            return
        with self._lock:
            old = self.notes.get(rec.path)
            old_aliases = old.aliases if old is not None else None
            if old is not None:
                self._remove_note_relations(old)
            else:
                self._paths_signature += self._path_hash(rec.path)
            self.notes[rec.path] = rec
            self._add_note_relations(rec)
            if old is None:
                self._refresh_unresolved_links()
            elif old_aliases != rec.aliases:
                self._rebuild_relations()
            self.last_indexed = time.time()

    def remove_note(self, rel_path: str) -> None:
        """Incrementally remove a deleted note from the index without rebuilding all relations."""
        norm = normalize_rel(rel_path)
        with self._lock:
            rec = self.notes.pop(norm, None)
            if rec is None:
                return
            self._remove_note_relations(rec)
            self.backlinks.pop(norm, None)
            self._paths_signature -= self._path_hash(norm)
            self._refresh_unresolved_links()
            self.last_indexed = time.time()

    def add_folder(self, rel_path: str) -> None:
        """Add a newly created folder to the cached tree without a full reindex."""
        norm = normalize_rel(rel_path)
        if not norm:
            return
        with self._lock:
            if is_path_user_ignored(Path(norm), self.custom_ignored_low):
                return
            acc: list[str] = []
            changed = False
            for part in norm.split("/"):
                if not part:
                    continue
                acc.append(part)
                tup = tuple(acc)
                if tup not in self.empty_folders:
                    self.empty_folders.append(tup)
                    changed = True
            if changed:
                self.last_indexed = time.time()

    def remove_path(self, rel_path: str) -> None:
        """Remove a deleted folder, or single path, from the cache without a full reindex."""
        norm = normalize_rel(rel_path)
        if not norm:
            return
        prefix = norm + "/"
        with self._lock:
            changed = False
            for rel in list(self.notes.keys()):
                if rel == norm or rel.startswith(prefix):
                    rec = self.notes.pop(rel)
                    self._remove_note_relations(rec)
                    self.backlinks.pop(rel, None)
                    self._paths_signature -= self._path_hash(rel)
                    changed = True
            kept_att: list[str] = []
            att_changed = False
            for att in self.attachments:
                if att == norm or att.startswith(prefix):
                    self._paths_signature -= self._path_hash(att)
                    att_changed = True
                    changed = True
                else:
                    kept_att.append(att)
            if att_changed:
                self.attachments = kept_att
                new_by_name: dict[str, list[str]] = {}
                for att in self.attachments:
                    new_by_name.setdefault(Path(att).name.lower(), []).append(att)
                self.attachments_by_name = new_by_name
            if self.empty_folders:
                self.empty_folders = [
                    parts
                    for parts in self.empty_folders
                    if not ("/".join(parts) == norm or "/".join(parts).startswith(prefix))
                ]
            if changed:
                self._refresh_unresolved_links()
                self.last_indexed = time.time()

    def move_path(self, old_rel: str, new_rel: str) -> None:
        """Update the in-memory index after a note, attachment, or folder move.

        Avoids a full vault walk after rename/move. Handles both a single item
        and every item under a moved folder prefix.
        """
        old_norm = normalize_rel(old_rel)
        new_norm = normalize_rel(new_rel)
        if not old_norm or not new_norm or old_norm == new_norm:
            return
        old_prefix = old_norm + "/"
        with self._lock:
            moved_notes: list[tuple[str, NoteRecord]] = []
            if old_norm in self.notes:
                rec = self.notes.pop(old_norm)
                rec.path = new_norm
                rec.title = Path(new_norm).stem
                parent = Path(new_norm).parent.as_posix()
                rec.folder = "" if parent == "." else parent
                moved_notes.append((new_norm, rec))
            else:
                for rel in list(self.notes.keys()):
                    if not rel.startswith(old_prefix):
                        continue
                    rec = self.notes.pop(rel)
                    updated = new_norm + rel[len(old_norm) :]
                    rec.path = updated
                    rec.title = Path(updated).stem
                    parent = Path(updated).parent.as_posix()
                    rec.folder = "" if parent == "." else parent
                    moved_notes.append((updated, rec))
            for path, rec in moved_notes:
                self.notes[path] = rec

            attachments_changed = False
            new_attachments: list[str] = []
            new_by_name: dict[str, list[str]] = {}
            for att in self.attachments:
                if att == old_norm:
                    updated = new_norm
                elif att.startswith(old_prefix):
                    updated = new_norm + att[len(old_norm) :]
                else:
                    updated = att
                if updated != att:
                    attachments_changed = True
                new_attachments.append(updated)
                new_by_name.setdefault(Path(updated).name.lower(), []).append(updated)
            if attachments_changed:
                self.attachments = sorted(new_attachments)
                self.attachments_by_name = new_by_name

            if self.empty_folders:
                new_empty: list[tuple[str, ...]] = []
                for parts in self.empty_folders:
                    rel = "/".join(parts)
                    if rel == old_norm:
                        rel = new_norm
                    elif rel.startswith(old_prefix):
                        rel = new_norm + rel[len(old_norm) :]
                    new_empty.append(tuple(p for p in rel.split("/") if p))
                self.empty_folders = new_empty

            self._rebuild_relations()

    def apply_external_changes(self, changed: set[str], removed: set[str]) -> None:
        """Apply watcher file events incrementally without walking the vault."""
        new_notes: dict[str, NoteRecord] = {}
        removed_norm: set[str] = set()
        for rel in removed:
            norm = normalize_rel(rel)
            if norm:
                removed_norm.add(norm)
        for rel in changed:
            norm = normalize_rel(rel)
            if not norm or not norm.lower().endswith((".md", ".markdown")):
                continue
            try:
                full = self.safe_path(norm)
            except ValueError:
                continue
            if full.is_file():
                rec = self._parse_file(full)
                if rec is not None:
                    new_notes[rec.path] = rec
            else:
                removed_norm.add(norm)
        if not new_notes and not removed_norm:
            return
        with self._lock:
            changed_flag = False
            membership_changed = False
            aliases_changed = False
            for rel in removed_norm:
                rec = self.notes.pop(rel, None)
                if rec is None:
                    continue
                self._remove_note_relations(rec)
                self.backlinks.pop(rel, None)
                self._paths_signature -= self._path_hash(rel)
                changed_flag = True
                membership_changed = True
            for rel, rec in new_notes.items():
                old = self.notes.get(rel)
                if old is not None and old.mtime == rec.mtime and old.size == rec.size:
                    continue
                if old is not None:
                    if old.aliases != rec.aliases:
                        aliases_changed = True
                    self._remove_note_relations(old)
                else:
                    self._paths_signature += self._path_hash(rel)
                    membership_changed = True
                self.notes[rel] = rec
                self._add_note_relations(rec)
                changed_flag = True
            if aliases_changed:
                self._rebuild_relations()
            elif membership_changed:
                self._refresh_unresolved_links()
            if changed_flag:
                self.last_indexed = time.time()

    def signature(self) -> list[int]:
        """Cheap fingerprint of the index so clients can poll for external changes."""
        with self._lock:
            return [
                len(self.notes),
                len(self.attachments),
                sum(rec.size for rec in self.notes.values()),
                sum(int(rec.mtime * 1_000_000_000) for rec in self.notes.values()),
                self._paths_signature,
            ]

    def reindex(self) -> None:
        """Scan the vault outside self._lock and coalesce concurrent reindex calls."""
        with self._reindex_state_lock:
            if self._reindexing:
                self._reindex_pending = True
                wait_event = self._reindex_event
                is_owner = False
            else:
                self._reindexing = True
                self._reindex_pending = False
                self._reindex_event = threading.Event()
                wait_event = self._reindex_event
                is_owner = True

        if not is_owner:
            # Wait for the active scan to finish instead of piling up duplicate disk walks.
            wait_event.wait(timeout=30.0)
            return

        try:
            while True:
                with self._lock:
                    ignored_low = list(self.custom_ignored_low)

                self.vault_dir.mkdir(parents=True, exist_ok=True)
                notes: dict[str, NoteRecord] = {}
                attachments: list[str] = []
                attachments_by_name: dict[str, list[str]] = {}
                folders: list[tuple[str, ...]] = []

                for root, dirs, files in os.walk(self.vault_dir):
                    # Prune hidden / ignored directories in-place (no lock held during disk I/O)
                    root_path = Path(root)
                    rel_root = root_path.relative_to(self.vault_dir) if root_path != self.vault_dir else Path()
                    if root_path != self.vault_dir:
                        folders.append(rel_root.parts)
                    dirs[:] = sorted(
                        d
                        for d in dirs
                        if d not in IGNORED_DIRS
                        and not d.startswith(".")
                        and not is_path_user_ignored(rel_root / d, ignored_low)
                    )
                    for fname in sorted(files):
                        if fname.startswith("."):
                            continue
                        full = root_path / fname
                        rel = full.relative_to(self.vault_dir)
                        if any(part in IGNORED_DIRS or part.startswith(".") for part in rel.parts):
                            continue
                        if is_path_user_ignored(rel, ignored_low):
                            continue
                        if fname.lower().endswith(".md"):
                            rec = self._parse_file(full)
                            if rec is not None:
                                notes[rec.path] = rec
                        else:
                            rel_str = rel.as_posix()
                            attachments.append(rel_str)
                            attachments_by_name.setdefault(fname.lower(), []).append(rel_str)

                # Atomic swap under lock so reads never block on slow disk I/O
                with self._lock:
                    self.notes = notes
                    self.attachments = attachments
                    self.attachments_by_name = attachments_by_name
                    self.empty_folders = folders
                    self._rebuild_relations()

                with self._reindex_state_lock:
                    if self._reindex_pending:
                        self._reindex_pending = False
                        continue
                    self._reindexing = False
                    self._reindex_event.set()
                    break
        except BaseException:
            with self._reindex_state_lock:
                self._reindexing = False
                self._reindex_pending = False
                self._reindex_event.set()
            raise

    def _find_snippet(self, lines: list[str], target: str) -> str:
        return str(self._find_snippet_detail(lines, target)["snippet"])

    def _find_snippet_detail(self, lines: list[str], target: str) -> dict[str, Any]:
        t_low = target.lower()
        for idx, line in enumerate(lines):
            if f"[[{t_low}" in line.lower() or t_low in line.lower():
                stripped = line.strip()
                snippet = stripped[:177] + "..." if len(stripped) > 180 else stripped
                ctx_lines: list[str] = []
                if idx > 0:
                    prev_s = lines[idx - 1].strip()
                    if prev_s:
                        ctx_lines.append(prev_s[:160])
                ctx_lines.append(stripped[:200])
                if idx + 1 < len(lines):
                    next_s = lines[idx + 1].strip()
                    if next_s:
                        ctx_lines.append(next_s[:160])
                return {
                    "snippet": snippet,
                    "context": "\n".join(ctx_lines),
                    "line": idx + 1,
                }
        return {"snippet": "", "context": "", "line": 0}

    def resolve_link(self, target: str) -> str | None:
        cleaned = normalize_rel(target)
        if not cleaned:
            return None
        no_ext = cleaned[:-3] if cleaned.lower().endswith(".md") else cleaned
        low = no_ext.lower()
        if low in self.by_path_no_ext:
            return self.by_path_no_ext[low]
        stem = Path(no_ext).name.lower()
        candidates = self.by_stem.get(stem)
        if candidates:
            return candidates[0]
        alias_candidates = self.by_alias.get(low)
        if not alias_candidates:
            alias_candidates = self.by_alias.get(stem)
        if alias_candidates:
            return alias_candidates[0]
        return None

    def build_tree(self) -> list[dict[str, Any]]:
        """Return nested folder/note tree sorted folders-first, case-insensitive."""
        with self._lock:
            root_node: dict[str, Any] = {"children": {}}

            def ensure_dir(parts: tuple[str, ...]) -> dict[str, Any]:
                cur = root_node
                acc: list[str] = []
                for p in parts:
                    acc.append(p)
                    if p not in cur["children"]:
                        cur["children"][p] = {
                            "type": "folder",
                            "name": p,
                            "path": "/".join(acc),
                            "children": {},
                        }
                    cur = cur["children"][p]
                return cur

            # Include cached folders (including empty folders) without walking disk twice
            for folder_parts in self.empty_folders:
                ensure_dir(folder_parts)

            for rel_str, rec in self.notes.items():
                parts = Path(rel_str).parts
                parent = ensure_dir(parts[:-1]) if len(parts) > 1 else root_node
                parent["children"][parts[-1]] = {
                    "type": "note",
                    "name": rec.title,
                    "path": rel_str,
                    "tags": rec.tags,
                    "mtime": rec.mtime,
                }

            for rel_str in self.attachments:
                p = Path(rel_str)
                parts = p.parts
                parent = ensure_dir(parts[:-1]) if len(parts) > 1 else root_node
                if parts[-1] not in parent["children"]:
                    parent["children"][parts[-1]] = {
                        "type": "attachment",
                        "name": parts[-1],
                        "path": rel_str,
                        "is_image": p.suffix.lower() in IMAGE_EXTS,
                    }

            def to_list(node: dict[str, Any]) -> list[dict[str, Any]]:
                items = list(node["children"].values())
                folders = sorted(
                    (i for i in items if i["type"] == "folder"),
                    key=lambda x: x["name"].lower(),
                )
                files = sorted(
                    (i for i in items if i["type"] in {"note", "attachment"}),
                    key=lambda x: x["name"].lower(),
                )
                out: list[dict[str, Any]] = []
                for f in folders:
                    out.append(
                        {
                            "type": "folder",
                            "name": f["name"],
                            "path": f["path"],
                            "children": to_list(f),
                        }
                    )
                out.extend(files)
                return out

            return to_list(root_node)

    def list_notes(self) -> list[dict[str, Any]]:
        with self._lock:
            return [
                {
                    "path": r.path,
                    "title": r.title,
                    "folder": r.folder,
                    "tags": r.tags,
                    "aliases": r.aliases,
                    "mtime": r.mtime,
                }
                for r in sorted(self.notes.values(), key=lambda x: x.path.lower())
            ]

    def get_note(self, rel_path: str) -> dict[str, Any] | None:
        with self._lock:
            norm = normalize_rel(rel_path)
            if not norm.lower().endswith(".md"):
                resolved = self.resolve_link(norm)
                norm = resolved if resolved else f"{norm}.md"
            rec = self.notes.get(norm)
            if not rec:
                return None
            outgoing = []
            for raw in rec.raw_links:
                dst = self.resolve_link(raw)
                outgoing.append(
                    {
                        "target": raw,
                        "path": dst,
                        "exists": dst is not None,
                    }
                )
            # Unlinked mentions: notes mentioning this note's title without [[...]]
            unlinked: list[dict[str, str]] = []
            title_clean = rec.title.strip()
            if len(title_clean) >= 3:
                pat = re.compile(
                    r"(?<!\[)\b" + re.escape(title_clean) + r"\b(?!\])",
                    re.IGNORECASE,
                )
                already_linked = {b["source"] for b in self.backlinks.get(rec.path, [])}
                for other_path, other_rec in self.notes.items():
                    if other_path == rec.path or other_path in already_linked:
                        continue
                    cleaned = other_rec.clean_text
                    m = pat.search(cleaned)
                    if not m:
                        continue
                    start = max(0, m.start() - 40)
                    end = min(len(cleaned), m.end() + 60)
                    snippet = cleaned[start:end].replace("\n", " ").strip()
                    if start > 0:
                        snippet = "..." + snippet
                    if end < len(cleaned):
                        snippet = snippet + "..."
                    unlinked.append(
                        {
                            "source": other_path,
                            "title": other_rec.title,
                            "snippet": snippet,
                        }
                    )
                    if len(unlinked) >= 25:
                        break

            return {
                "path": rec.path,
                "title": rec.title,
                "folder": rec.folder,
                "content": rec.content,
                "frontmatter": rec.frontmatter,
                "tags": rec.tags,
                "aliases": rec.aliases,
                "backlinks": self.backlinks.get(rec.path, []),
                "outgoing": outgoing,
                "unlinked_mentions": unlinked,
                "mtime": rec.mtime,
                "size": rec.size,
            }

    def list_tasks(self, include_completed: bool = False) -> list[dict[str, Any]]:
        """Aggregate markdown task checkboxes across all vault notes."""
        items: list[dict[str, Any]] = []
        with self._lock:
            for rel_str, rec in sorted(self.notes.items(), key=lambda x: x[0].lower()):
                if not rec.has_task:
                    continue
                in_fence = False
                for line_idx, line in enumerate(rec.content.splitlines()):
                    if FENCE_LINE_RE.match(line):
                        in_fence = not in_fence
                        continue
                    if in_fence:
                        continue
                    m = TASK_LINE_RE.match(line)
                    if not m:
                        continue
                    checked = m.group(1).lower() == "x"
                    if checked and not include_completed:
                        continue
                    items.append(
                        {
                            "path": rel_str,
                            "title": rec.title,
                            "line": line_idx,
                            "text": m.group(2).strip(),
                            "checked": checked,
                        }
                    )
        return items

    def toggle_task_line(self, rel_path: str, line_index: int) -> bool:
        """Toggle a specific task checkbox line atomically on disk."""
        with self._lock:
            try:
                full = self.safe_path(rel_path)
            except ValueError:
                return False
            if not full.is_file():
                return False
            lines = full.read_text(encoding="utf-8", errors="replace").splitlines()
            if line_index < 0 or line_index >= len(lines):
                return False
            m = re.match(r"^(\s*[-*+]\s+\[)([ xX])(\].*)$", lines[line_index])
            if not m:
                return False
            next_mark = "x" if m.group(2) == " " else " "
            lines[line_index] = f"{m.group(1)}{next_mark}{m.group(3)}"
            tmp = full.with_suffix(full.suffix + ".rhyolite-tmp")
            tmp.write_text("\n".join(lines) + "\n", encoding="utf-8")
            os.replace(tmp, full)
            self.upsert_note(rel_path)
            return True

    def search(
        self,
        query: str,
        case_sensitive: bool = False,
        whole_word: bool = False,
    ) -> list[dict[str, Any]]:
        raw = query.strip()
        if not raw:
            return []

        tag_filters: list[str] = []
        path_filters: list[str] = []
        before_date = ""
        after_date = ""
        require_task = False
        free_tokens: list[str] = []

        date_re = re.compile(r"^\d{4}-\d{2}-\d{2}$")
        for token in raw.split():
            low_tok = token.lower()
            if low_tok.startswith("tag:") and len(token) > 4:
                tag_filters.append(token[4:].lstrip("#").lower())
            elif low_tok.startswith("path:") and len(token) > 5:
                path_filters.append(token[5:].replace("\\", "/").lower())
            elif low_tok.startswith("before:") and date_re.match(token[7:]):
                before_date = token[7:]
            elif low_tok.startswith("after:") and date_re.match(token[6:]):
                after_date = token[6:]
            elif low_tok == "has:task":
                require_task = True
            else:
                free_tokens.append(token)

        q_raw = " ".join(free_tokens).strip()
        has_filters = bool(tag_filters or path_filters or before_date or after_date or require_task)
        if not q_raw and not has_filters:
            return []

        q_flags = 0 if case_sensitive else re.IGNORECASE
        q_pat: re.Pattern[str] | None = None
        if q_raw:
            escaped = re.escape(q_raw)
            q_pat = re.compile(rf"\b{escaped}\b" if whole_word else escaped, q_flags)

        def note_date_str(rec: NoteRecord) -> str:
            fm_date = rec.frontmatter.get("date")
            if fm_date is not None:
                s = str(fm_date).strip()[:10]
                if date_re.match(s):
                    return s
            return time.strftime("%Y-%m-%d", time.localtime(rec.mtime))

        with self._lock:
            results: list[dict[str, Any]] = []
            for rec in self.notes.values():
                rec_tags_low = [t.lower() for t in rec.tags]
                if tag_filters and not all(
                    any(tf in rt for rt in rec_tags_low) for tf in tag_filters
                ):
                    continue
                if path_filters and not all(pf in rec.path.lower() for pf in path_filters):
                    continue
                if before_date or after_date:
                    nds = note_date_str(rec)
                    if before_date and nds > before_date:
                        continue
                    if after_date and nds < after_date:
                        continue
                if require_task and not rec.has_task:
                    continue

                score = 10 if has_filters and not q_raw else 0
                snippet = ""
                match_line: int | None = None
                if q_pat is not None:
                    title_cmp = rec.title if case_sensitive else rec.title.lower()
                    q_cmp = q_raw if case_sensitive else q_raw.lower()
                    if title_cmp == q_cmp:
                        score += 100
                    elif q_pat.search(rec.title):
                        score += 40
                    if q_pat.search(rec.path):
                        score += 15
                    if any(q_pat.search(rt) for rt in rec.tags):
                        score += 20
                    matches = list(q_pat.finditer(rec.content))
                    if matches:
                        first_m = matches[0]
                        score += 10 + min(len(matches), 10)
                        match_line = rec.content.count("\n", 0, first_m.start()) + 1
                        start = max(0, first_m.start() - 50)
                        end = min(len(rec.content), first_m.end() + 90)
                        snippet = rec.content[start:end].replace("\n", " ").strip()
                        if start > 0:
                            snippet = "..." + snippet
                        if end < len(rec.content):
                            snippet = snippet + "..."
                else:
                    clean_lines = [
                        line.strip()
                        for line in rec.content.splitlines()
                        if line.strip() and not line.strip().startswith("#") and line.strip() != "---"
                    ]
                    if clean_lines:
                        joined = " ".join(clean_lines)
                        snippet = joined[:137] + "..." if len(joined) > 140 else joined

                if score > 0:
                    item: dict[str, Any] = {
                        "path": rec.path,
                        "title": rec.title,
                        "folder": rec.folder,
                        "tags": rec.tags,
                        "snippet": snippet,
                        "score": score,
                    }
                    if match_line is not None:
                        item["line"] = match_line
                    if q_raw:
                        item["match_query"] = q_raw
                    results.append(item)
            results.sort(key=lambda r: (-r["score"], r["title"].lower()))
            return results[:50]

    def graph(self, center: str | None = None, depth: int = 1) -> dict[str, Any]:
        with self._lock:
            edges_set: set[tuple[str, str]] = set()
            degree: dict[str, int] = {p: 0 for p in self.notes}
            for src, rec in self.notes.items():
                for dst in rec.resolved_links:
                    if dst in self.notes and dst != src:
                        edges_set.add((src, dst))
                        degree[src] = degree.get(src, 0) + 1
                        degree[dst] = degree.get(dst, 0) + 1

            included: set[str]
            if center:
                norm = normalize_rel(center)
                if not norm.lower().endswith(".md"):
                    norm = self.resolve_link(norm) or f"{norm}.md"
                if norm not in self.notes:
                    return {"nodes": [], "edges": []}
                included = {norm}
                frontier = {norm}
                for _ in range(max(1, min(depth, 3))):
                    nxt: set[str] = set()
                    for s, d in edges_set:
                        if s in frontier and d not in included:
                            nxt.add(d)
                        if d in frontier and s not in included:
                            nxt.add(s)
                    included.update(nxt)
                    frontier = nxt
            else:
                included = set(self.notes.keys())

            nodes = [
                {
                    "id": p,
                    "title": self.notes[p].title,
                    "folder": self.notes[p].folder,
                    "tags": self.notes[p].tags,
                    "degree": degree.get(p, 0),
                    "mtime": self.notes[p].mtime,
                }
                for p in sorted(included)
            ]
            edges = [
                {"source": s, "target": d}
                for s, d in sorted(edges_set)
                if s in included and d in included
            ]
            return {"nodes": nodes, "edges": edges}

    def rewrite_wikilinks(self, old_rel: str, new_rel: str) -> int:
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
        is_unique_stem = len(self.by_stem.get(old_stem_low, [])) <= 1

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
        with self._lock:
            for rel_str, rec in list(self.notes.items()):
                if rel_str == old_rel or rel_str == new_rel:
                    continue
                new_content, changed = rewrite_content(rec.content)
                if not changed:
                    continue
                full = (self.vault_dir / rel_str).resolve()
                if not full.is_file() or self.vault_dir not in full.parents:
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
            with self._lock:
                for rel_str, full in written:
                    rec = self._parse_file(full)
                    if rec is not None:
                        old = self.notes.get(rel_str)
                        if old is not None:
                            self._remove_note_relations(old)
                        self.notes[rel_str] = rec
                        self._add_note_relations(rec)
        return updated_count

    def rewrite_wikilinks_for_folder(self, old_rel: str, new_rel: str) -> int:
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
                    replacement = new_base + t_no_ext[len(old_base):]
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
        with self._lock:
            for rel_str, rec in list(self.notes.items()):
                new_content, changed = rewrite_content(rec.content)
                if not changed:
                    continue
                full = (self.vault_dir / rel_str).resolve()
                if not full.is_file() or self.vault_dir not in full.parents:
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
            with self._lock:
                for rel_str, full in written:
                    rec = self._parse_file(full)
                    if rec is not None:
                        old = self.notes.get(rel_str)
                        if old is not None:
                            self._remove_note_relations(old)
                        self.notes[rel_str] = rec
                        self._add_note_relations(rec)
        return updated_count

    def list_templates(self) -> list[dict[str, str]]:
        """List Markdown template notes under configured templates folder (default Templates/)."""
        folder = load_vault_templates_folder(self.vault_dir)
        prefix = f"{folder.lower()}/"
        with self._lock:
            items: list[dict[str, str]] = []
            for rel_str, rec in sorted(self.notes.items(), key=lambda x: x[0].lower()):
                if rel_str.lower().startswith(prefix):
                    items.append({"path": rel_str, "title": rec.title})
            return items

    def list_attachments(self) -> list[str]:
        with self._lock:
            return list(self.attachments)

    def find_attachment(self, name_or_path: str) -> Path | None:
        cleaned = normalize_rel(name_or_path)
        try:
            direct = self.safe_path(cleaned)
            if direct.is_file():
                return direct
        except ValueError:
            pass
        target_low = Path(cleaned).name.lower()
        with self._lock:
            candidates = list(self.attachments_by_name.get(target_low, []))
        for rel in candidates:
            resolved = (self.vault_dir / rel).resolve()
            if resolved.is_file() and self.vault_dir in resolved.parents:
                return resolved
        return None
