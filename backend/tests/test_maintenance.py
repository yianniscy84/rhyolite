"""Integration tests for vault info, space usage, cleanup, consistency, and integrity routes."""

from __future__ import annotations

import importlib
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def make_vault_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    vaults_dir = tmp_path / "vaults"
    alpha = vaults_dir / "Alpha"
    alpha.mkdir(parents=True)
    auth_file = tmp_path / "auth.json"

    def _build(*, read_only: bool = False) -> tuple[TestClient, Path]:
        monkeypatch.setenv("VAULTS_DIR", str(vaults_dir))
        monkeypatch.delenv("VAULT_DIR", raising=False)
        monkeypatch.setenv("AUTH_FILE", str(auth_file))
        monkeypatch.setenv("AUTH_SECRET", "test-secret-maint")
        monkeypatch.setenv("READ_ONLY", "1" if read_only else "0")
        auth_file.write_text('{"enabled": false, "users": {}}', encoding="utf-8")
        if "app.main" in sys.modules:
            importlib.reload(sys.modules["app.main"])
        import app.main as main_mod

        return TestClient(main_mod.app), alpha

    return _build


def test_vault_info_and_analyze(make_vault_client):
    client, vault_dir = make_vault_client()
    (vault_dir / "Welcome.md").write_text("# Welcome\n\n" + ("a" * 500), encoding="utf-8")
    (vault_dir / "Attachments").mkdir()
    (vault_dir / "Attachments" / "img.png").write_bytes(b"\x89PNG" + b"\x00" * 1024)
    (vault_dir / ".trash").mkdir()
    (vault_dir / ".trash" / "Old.md").write_text("deleted note", encoding="utf-8")

    with client:
        info = client.get("/api/vault/maintenance/info")
        assert info.status_code == 200
        data = info.json()
        assert data["note_count"] == 1
        assert data["attachment_count"] == 1
        assert data["trash_count"] == 1
        assert data["trash_bytes"] == len("deleted note")
        assert data["total_bytes"] >= 1028 + 500
        assert data["created_at"] is not None

        analyze = client.get("/api/vault/maintenance/analyze")
        assert analyze.status_code == 200
        adata = analyze.json()
        cats = {c["id"]: c for c in adata["categories"]}
        assert cats["notes"]["count"] == 1
        assert cats["attachments"]["count"] == 1
        assert cats["trash"]["count"] == 1
        assert adata["largest_notes"][0]["path"] == "Welcome.md"
        assert adata["largest_attachments"][0]["path"] == "Attachments/img.png"


def test_cleanup_trash_and_empty_folders(make_vault_client):
    client, vault_dir = make_vault_client()
    (vault_dir / "Welcome.md").write_text("# Welcome\n", encoding="utf-8")
    (vault_dir / ".trash").mkdir()
    (vault_dir / ".trash" / "Gone.md").write_text("bye", encoding="utf-8")
    (vault_dir / "Empty" / "Nested").mkdir(parents=True)
    (vault_dir / ".rhyolite").mkdir()

    with client:
        res = client.post(
            "/api/vault/maintenance/cleanup",
            json={"empty_trash": True, "remove_empty_folders": True, "reindex": True},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["trash_items_removed"] == 1
        assert body["trash_bytes_freed"] == 3
        assert "Empty/Nested" in body["empty_folders_removed"]
        assert "Empty" in body["empty_folders_removed"]
        assert body["reindexed"] is True
        assert not (vault_dir / ".trash").exists()
        assert not (vault_dir / "Empty").exists()
        assert (vault_dir / ".rhyolite").is_dir()


def test_consistency_scan_and_safe_fix(make_vault_client):
    client, vault_dir = make_vault_client()
    (vault_dir / "Welcome.md").write_text(
        "# Welcome\n\nSee [[MissingNote]] and ![[missing.png]].\n",
        encoding="utf-8",
    )
    (vault_dir / "Orphan.md").write_text(
        "---\nbroken: [unclosed\n---\nStandalone note.\n",
        encoding="utf-8",
    )
    (vault_dir / "FolderA").mkdir()
    (vault_dir / "FolderB").mkdir()
    (vault_dir / "FolderA" / "Dup.md").write_text("one", encoding="utf-8")
    (vault_dir / "FolderB" / "Dup.md").write_text("two", encoding="utf-8")
    (vault_dir / "EmptyDir").mkdir()
    (vault_dir / "Attachments").mkdir()
    (vault_dir / "Attachments" / "unused.png").write_bytes(b"\x89PNG" + b"\x00" * 512)
    (vault_dir / "Attachments" / "used.png").write_bytes(b"\x89PNG" + b"\x00" * 128)
    (vault_dir / "Welcome.md").write_text(
        "# Welcome\n\nSee [[MissingNote]], ![[missing.png]], and ![[used.png]].\n",
        encoding="utf-8",
    )

    with client:
        scan = client.get("/api/vault/maintenance/consistency")
        assert scan.status_code == 200
        report = scan.json()
        assert report["broken_links_count"] == 1
        assert report["broken_links"][0]["target"] == "MissingNote"
        assert report["missing_embeds_count"] == 1
        assert report["missing_embeds"][0]["target"] == "missing.png"
        assert report["invalid_frontmatter_count"] == 1
        assert report["invalid_frontmatter"][0]["path"] == "Orphan.md"
        assert report["duplicate_stems_count"] == 1
        assert report["duplicate_stems"][0]["stem"] == "dup"
        assert "Orphan.md" in report["orphaned_notes"]
        assert report["orphaned_attachments_count"] == 1
        assert report["orphaned_attachments"][0]["path"] == "Attachments/unused.png"
        assert report["empty_folders"] == ["EmptyDir"]

        fix = client.post("/api/vault/maintenance/consistency/fix")
        assert fix.status_code == 200
        fdata = fix.json()
        assert fdata["empty_folders_removed"] == ["EmptyDir"]
        assert fdata["reindexed"] is True
        assert fdata["report"]["empty_folders_count"] == 0
        # Safe fix must not mutate user note content
        assert fdata["report"]["broken_links_count"] == 1

        trash_res = client.post(
            "/api/vault/maintenance/trash-attachment",
            json={"path": "Attachments/unused.png"},
        )
        assert trash_res.status_code == 200
        assert not (vault_dir / "Attachments" / "unused.png").exists()
        assert (vault_dir / ".trash").is_dir()
        rescan = client.get("/api/vault/maintenance/consistency").json()
        assert rescan["orphaned_attachments_count"] == 0

        # Batch trash attachments
        (vault_dir / "Attachments" / "a.png").write_bytes(b"\x89PNGa")
        (vault_dir / "Attachments" / "b.png").write_bytes(b"\x89PNGb")
        batch = client.post(
            "/api/vault/maintenance/trash-attachments",
            json={"paths": ["Attachments/a.png", "Attachments/b.png", "Welcome.md"]},
        )
        assert batch.status_code == 200
        bdata = batch.json()
        assert bdata["trashed_count"] == 2
        assert "Welcome.md" in bdata["skipped"]
        assert (vault_dir / "Welcome.md").is_file()


def test_integrity_check_reports_invalid_utf8_and_json(make_vault_client):
    client, vault_dir = make_vault_client()
    (vault_dir / "Good.md").write_text("# Good\n", encoding="utf-8")
    (vault_dir / "Bad.md").write_bytes(b"\xff\xfeinvalid")
    (vault_dir / ".rhyolite").mkdir()
    (vault_dir / ".rhyolite" / "settings.json").write_text("{not json", encoding="utf-8")

    with client:
        res = client.get("/api/vault/maintenance/integrity")
        assert res.status_code == 200
        body = res.json()
        assert body["ok"] is False
        kinds = {(i["kind"], i["path"]) for i in body["issues"]}
        assert ("invalid_utf8", "Bad.md") in kinds
        assert ("invalid_json", ".rhyolite/settings.json") in kinds


def test_consistency_ignores_template_notes_as_orphans(make_vault_client):
    client, vault_dir = make_vault_client()
    (vault_dir / "Welcome.md").write_text("# Welcome\n", encoding="utf-8")
    (vault_dir / "Orphan.md").write_text("# Orphan\n", encoding="utf-8")
    (vault_dir / "Templates").mkdir()
    (vault_dir / "Templates" / "Default Template.md").write_text("# Default\n", encoding="utf-8")
    (vault_dir / "99 - Meta" / "00 - Templates").mkdir(parents=True)
    (vault_dir / "99 - Meta" / "00 - Templates" / "Custom Template.md").write_text(
        "# Custom\n", encoding="utf-8"
    )
    (vault_dir / "Templates" / "Nested.md").write_text("# Nested\n", encoding="utf-8")

    with client:
        report = client.get("/api/vault/maintenance/consistency").json()
        orphans = report["orphaned_notes"]
        assert "Orphan.md" in orphans
        assert "Templates/Default Template.md" not in orphans
        assert "Templates/Nested.md" not in orphans
        # Custom folder is not the default Templates folder yet
        assert "99 - Meta/00 - Templates/Custom Template.md" in orphans

        (vault_dir / ".rhyolite").mkdir(exist_ok=True)
        (vault_dir / ".rhyolite" / "settings.json").write_text(
            '{"templatesFolder": "99 - Meta/00 - Templates"}', encoding="utf-8"
        )
        report = client.get("/api/vault/maintenance/consistency").json()
        orphans = report["orphaned_notes"]
        assert "Orphan.md" in orphans
        assert "99 - Meta/00 - Templates/Custom Template.md" not in orphans
        assert "Templates/Default Template.md" in orphans
