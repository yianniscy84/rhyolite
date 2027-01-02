"""Tests for v0.4.6 search operators, flags, and backlink context."""

from __future__ import annotations

from pathlib import Path

from app.indexer import VaultIndex


def test_search_case_sensitive_and_whole_word(tmp_path: Path) -> None:
    (tmp_path / "Alpha.md").write_text("Hello world.\nTesting cat and scatter.\n", encoding="utf-8")
    (tmp_path / "Beta.md").write_text("hello WORLD.\nOnly scattering here.\n", encoding="utf-8")
    idx = VaultIndex(tmp_path)

    res_ci = idx.search("Hello")
    assert {r["path"] for r in res_ci} == {"Alpha.md", "Beta.md"}

    res_cs = idx.search("Hello", case_sensitive=True)
    assert [r["path"] for r in res_cs] == ["Alpha.md"]

    res_ww = idx.search("cat", whole_word=True)
    assert [r["path"] for r in res_ww] == ["Alpha.md"]
    assert res_ww[0]["line"] == 2
    assert res_ww[0]["match_query"] == "cat"


def test_search_before_and_after_dates(tmp_path: Path) -> None:
    (tmp_path / "Old.md").write_text("---\ndate: 2025-01-10\n---\nOld note body\n", encoding="utf-8")
    (tmp_path / "New.md").write_text("---\ndate: 2026-06-15\n---\nNew note body\n", encoding="utf-8")
    idx = VaultIndex(tmp_path)

    after_res = idx.search("after:2026-01-01")
    assert [r["path"] for r in after_res] == ["New.md"]

    before_res = idx.search("before:2025-12-31")
    assert [r["path"] for r in before_res] == ["Old.md"]

    combo = idx.search("after:2025-01-01 before:2025-02-01")
    assert [r["path"] for r in combo] == ["Old.md"]


def test_backlink_context_and_line(tmp_path: Path) -> None:
    (tmp_path / "Target.md").write_text("# Target\n", encoding="utf-8")
    (tmp_path / "Source.md").write_text(
        "Line before link.\nSee [[Target]] for details.\nLine after link.\n",
        encoding="utf-8",
    )
    idx = VaultIndex(tmp_path)
    detail = idx.get_note("Target.md")
    assert detail is not None
    assert len(detail["backlinks"]) == 1
    bl = detail["backlinks"][0]
    assert bl["source"] == "Source.md"
    assert bl["line"] == 2
    assert "Line before link." in bl["context"]
    assert "See [[Target]] for details." in bl["context"]
    assert "Line after link." in bl["context"]
