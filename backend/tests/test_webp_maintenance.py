"""Tests for WebP maintenance image listing, link rewriting, and replacement."""

from __future__ import annotations

import importlib
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.routers.maintenance import rewrite_image_references


@pytest.fixture()
def make_vault_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    vaults_dir = tmp_path / "vaults"
    alpha = vaults_dir / "Alpha"
    alpha.mkdir(parents=True)
    auth_file = tmp_path / "auth.json"

    def _build() -> tuple[TestClient, Path]:
        monkeypatch.setenv("VAULTS_DIR", str(vaults_dir))
        monkeypatch.delenv("VAULT_DIR", raising=False)
        monkeypatch.setenv("AUTH_FILE", str(auth_file))
        monkeypatch.setenv("AUTH_SECRET", "test-secret-webp")
        monkeypatch.setenv("READ_ONLY", "0")
        auth_file.write_text('{"enabled": false, "users": {}}', encoding="utf-8")
        if "app.main" in sys.modules:
            importlib.reload(sys.modules["app.main"])
        import app.main as main_mod

        return TestClient(main_mod.app), alpha

    return _build


def test_rewrite_image_references_preserves_sizes_and_skips_code() -> None:
    content = (
        "Embed: ![[Attachments/photo.png|320]]\n"
        "Short: ![[photo.png]]\n"
        "Md: ![alt text](./Attachments/photo.png)\n"
        "Inline code: `![[photo.png]]`\n"
        "```\n"
        "![[photo.png]]\n"
        "```\n"
    )
    updated, count = rewrite_image_references(
        content,
        "Attachments/photo.png",
        "Attachments/photo.webp",
    )
    assert count == 3
    assert "![[Attachments/photo.webp|320]]" in updated
    assert "![[photo.webp]]" in updated
    assert "![alt text](./Attachments/photo.webp)" in updated
    assert "`![[photo.png]]`" in updated
    assert "```\n![[photo.png]]\n```" in updated


def test_list_and_replace_image_endpoint(make_vault_client) -> None:
    client, _vault_dir = make_vault_client()
    with client:
        png_bytes = b"\x89PNG\r\n\x1a\n" + b"a" * 256
        webp_bytes = b"RIFF\x00\x00\x00\x00WEBP" + b"b" * 32

        up = client.post(
            "/api/upload",
            files={"file": ("hero.png", png_bytes, "image/png")},
            data={"folder": "Attachments"},
        )
        assert up.status_code == 200
        client.post(
            "/api/note",
            json={"path": "Doc.md", "content": "# Doc\n\n![[hero.png|400]]\n"},
        )

        listed = client.get("/api/vault/maintenance/images")
        assert listed.status_code == 200
        data = listed.json()
        assert data["total_count"] == 1
        assert data["images"][0]["path"] == "Attachments/hero.png"
        assert data["images"][0]["ref_count"] == 1

        rep = client.post(
            "/api/vault/maintenance/replace-image",
            data={"original_path": "Attachments/hero.png"},
            files={"file": ("hero.webp", webp_bytes, "image/webp")},
        )
        assert rep.status_code == 200
        rep_json = rep.json()
        assert rep_json["new_path"] == "Attachments/hero.webp"
        assert rep_json["updated_notes"] == 1
        assert rep_json["trashed_name"]

        note = client.get("/api/note", params={"path": "Doc.md"}).json()
        assert "![[hero.webp|400]]" in note["content"]

        # Original should now be gone from convertible list and present in trash
        listed_after = client.get("/api/vault/maintenance/images").json()
        assert listed_after["total_count"] == 0
        trash = client.get("/api/trash").json()
        assert len(trash["items"]) == 1
