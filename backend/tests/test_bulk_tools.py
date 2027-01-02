"""Tests for tag rename/merge and global search & replace helpers."""

from __future__ import annotations

from app.routers.bulk_tools import rename_tag_in_content


def test_rename_tag_updates_frontmatter_and_inline_skips_code() -> None:
    content = (
        "---\n"
        "tags:\n"
        "  - old\n"
        "  - old/sub\n"
        "  - new\n"
        "---\n"
        "Paragraph with #old and #old/sub and `#old`.\n"
        "```\n"
        "#old inside fence\n"
        "```\n"
    )
    updated, count, sub_count = rename_tag_in_content(content, "old", "new", include_subtags=True)
    assert count == 4
    assert sub_count == 2
    assert "#new/sub" in updated
    assert "Paragraph with #new and #new/sub and `#old`." in updated
    assert "#old inside fence" in updated
    # Deduplicated merged tag in frontmatter
    assert updated.count("- new\n") == 1


def test_rename_tag_exact_only_preserves_subtags() -> None:
    content = "Tags: #proj and #proj/alpha\n"
    updated, count, sub_count = rename_tag_in_content(content, "proj", "work", include_subtags=False)
    assert count == 1
    assert sub_count == 0
    assert updated == "Tags: #work and #proj/alpha\n"
