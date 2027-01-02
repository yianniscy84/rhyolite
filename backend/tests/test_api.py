"""FastAPI TestClient integration tests for Rhyolite REST API."""

from __future__ import annotations

import importlib
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def make_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Factory that loads app.main with isolated env vars, auth.json, and multi-vault dir."""
    import json
    from app.auth import hash_password

    vaults_dir = tmp_path / "vaults"
    alpha = vaults_dir / "Alpha"
    alpha.mkdir(parents=True)
    (alpha / "Welcome.md").write_text("# Welcome\n\nHello Alpha.\n", encoding="utf-8")
    auth_file = tmp_path / "auth.json"

    def _build(
        *,
        auth_username: str = "",
        auth_password: str = "",
        fresh_setup: bool = False,
        read_only: bool = False,
        multi_vault: bool = True,
    ) -> TestClient:
        if multi_vault:
            monkeypatch.setenv("VAULTS_DIR", str(vaults_dir))
            monkeypatch.delenv("VAULT_DIR", raising=False)
        else:
            monkeypatch.setenv("VAULT_DIR", str(alpha))
            monkeypatch.delenv("VAULTS_DIR", raising=False)

        monkeypatch.setenv("AUTH_FILE", str(auth_file))
        monkeypatch.setenv("AUTH_SECRET", "test-secret-fixed")

        if fresh_setup:
            if auth_file.exists():
                auth_file.unlink()
        elif auth_username and auth_password:
            auth_file.write_text(
                json.dumps(
                    {
                        "enabled": True,
                        "users": [
                            {
                                "username": auth_username,
                                "password_hash": hash_password(auth_password),
                                "role": "admin",
                                "vault_dir": "",
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )
        else:
            auth_file.write_text(
                json.dumps({"enabled": False, "users": []}),
                encoding="utf-8",
            )

        if read_only:
            monkeypatch.setenv("READ_ONLY", "true")
        else:
            monkeypatch.delenv("READ_ONLY", raising=False)

        if "app.main" in sys.modules:
            mod = importlib.reload(sys.modules["app.main"])
        else:
            mod = importlib.import_module("app.main")
        return TestClient(mod.app)

    return _build


def test_note_crud_and_mtime_conflict(make_client):
    with make_client() as client:
        r = client.post("/api/note", json={"path": "Notes/Hello", "content": "# Hello\n"})
        assert r.status_code == 200
        note = r.json()
        assert note["path"] == "Notes/Hello.md"
        mtime = note["mtime"]

        # Stale expected_mtime should return 409 Conflict
        stale = client.put(
            "/api/note",
            json={
                "path": "Notes/Hello.md",
                "content": "# Stale overwrite\n",
                "expected_mtime": mtime - 60,
            },
        )
        assert stale.status_code == 409

        # Fresh expected_mtime succeeds
        ok = client.put(
            "/api/note",
            json={
                "path": "Notes/Hello.md",
                "content": "# Updated\n",
                "expected_mtime": mtime,
            },
        )
        assert ok.status_code == 200
        assert ok.json()["content"] == "# Updated\n"

        deleted = client.delete("/api/note", params={"path": "Notes/Hello.md"})
        assert deleted.status_code == 200


def test_upload_and_serve_jpg_attachment(make_client):
    with make_client() as client:
        fake_jpg = b"\xff\xd8\xff\xe0" + b"0" * 64
        r = client.post(
            "/api/upload",
            files={"file": ("photo.jpg", fake_jpg, "image/jpeg")},
            data={"folder": "Attachments"},
        )
        assert r.status_code == 200
        uploaded = r.json()
        assert uploaded["path"] == "Attachments/photo.jpg"

        # Served back by both full path and bare filename
        full = client.get("/api/attachment", params={"path": "Attachments/photo.jpg"})
        assert full.status_code == 200
        assert full.headers["content-type"] == "image/jpeg"
        assert full.content == fake_jpg

        short = client.get("/api/attachment", params={"path": "photo.jpg"})
        assert short.status_code == 200
        assert short.content == fake_jpg

        # Appears in /api/tree as attachment with is_image=True
        tree = client.get("/api/tree").json()["tree"]
        att_folder = next(n for n in tree if n["name"] == "Attachments")
        assert att_folder["children"][0]["type"] == "attachment"
        assert att_folder["children"][0]["is_image"] is True


def test_vault_lifecycle(make_client):
    with make_client() as client:
        # Initial state
        res = client.get("/api/vaults")
        assert res.status_code == 200
        assert res.json()["active"] == "Alpha"

        # Cannot close or delete the last remaining vault
        assert client.post("/api/vaults/close", json={"name": "Alpha"}).status_code == 400
        assert client.delete("/api/vaults/Alpha").status_code == 400

        # Create second vault
        created = client.post("/api/vaults", json={"name": "Work"})
        assert created.status_code == 200
        assert created.json()["active"] == "Work"

        # Rename active vault
        renamed = client.post("/api/vaults/rename", json={"old_name": "Work", "new_name": "Office"})
        assert renamed.status_code == 200
        assert renamed.json()["active"] == "Office"

        # Close removes it from the list entirely without deleting files
        closed = client.post("/api/vaults/close", json={"name": "Office"})
        assert closed.status_code == 200
        assert closed.json()["active"] == "Alpha"
        assert closed.json()["hidden_vaults"] == []
        assert [v["name"] for v in closed.json()["vaults"]] == ["Alpha"]
        assert client.post("/api/vaults/reopen", json={"name": "Office"}).status_code in (404, 405)

        # Re-add it by opening its folder
        office_path = str(Path(client.get("/api/fs/browse").json()["path"]) / "Office")
        reopened = client.post("/api/vaults/open", json={"path": office_path})
        assert reopened.status_code == 200
        assert "Office" in [v["name"] for v in reopened.json()["vaults"]]

        # Delete removes it permanently
        deleted = client.delete("/api/vaults/Office")
        assert deleted.status_code == 200
        names = [v["name"] for v in deleted.json()["vaults"]]
        assert names == ["Alpha"]


def test_open_external_folder_and_close(make_client, tmp_path, monkeypatch):
    external = tmp_path / "elsewhere" / "Notes"
    external.mkdir(parents=True)
    (external / "Hello.md").write_text("# Hello\n", encoding="utf-8")
    with make_client() as client:
        opened = client.post("/api/vaults/open", json={"path": str(external)})
        assert opened.status_code == 200
        body = opened.json()
        assert body["active"] == "Notes"
        item = next(v for v in body["vaults"] if v["name"] == "Notes")
        assert item["external"] is True
        assert item["path"] == str(external.resolve())

        # Opening it again is a conflict
        assert client.post("/api/vaults/open", json={"path": str(external)}).status_code == 409

        # Persists in the registry
        registry = tmp_path / "vaults" / ".rhyolite-vaults.json"
        assert "Notes" in registry.read_text(encoding="utf-8")

        # Close unregisters it, files stay on disk
        closed = client.post("/api/vaults/close", json={"name": "Notes"})
        assert closed.status_code == 200
        assert [v["name"] for v in closed.json()["vaults"]] == ["Alpha"]
        assert (external / "Hello.md").is_file()

        # Deleting an external vault only unregisters it
        assert client.post("/api/vaults/open", json={"path": str(external)}).status_code == 200
        deleted = client.delete("/api/vaults/Notes")
        assert deleted.status_code == 200
        assert (external / "Hello.md").is_file()


def test_open_folder_rejections(make_client, tmp_path):
    plain_file = tmp_path / "file.txt"
    plain_file.write_text("x", encoding="utf-8")
    clash = tmp_path / "elsewhere" / "Alpha"
    clash.mkdir(parents=True)
    with make_client() as client:
        vaults_root = client.get("/api/fs/browse").json()["path"]
        for bad in ("", str(tmp_path / "missing"), str(plain_file), vaults_root, str(tmp_path)):
            assert client.post("/api/vaults/open", json={"path": bad}).status_code == 400
        # Name collision with an existing vault
        assert client.post("/api/vaults/open", json={"path": str(clash)}).status_code == 409


def test_browse_folders_and_open_roots(make_client, tmp_path, monkeypatch):
    base = tmp_path / "elsewhere"
    (base / "One").mkdir(parents=True)
    (base / "Two").mkdir()
    (base / ".hidden").mkdir()
    (base / "One" / "a.md").write_text("# a", encoding="utf-8")
    monkeypatch.setenv("VAULT_OPEN_ROOTS", str(base))
    with make_client() as client:
        roots = client.get("/api/fs/browse").json()
        assert [e["path"] for e in roots["entries"]] == [str(base.resolve())]
        listing = client.get("/api/fs/browse", params={"path": str(base)}).json()
        assert [e["name"] for e in listing["entries"]] == ["One", "Two"]
        assert listing["parent"] is None
        one = client.get("/api/fs/browse", params={"path": str(base / "One")}).json()
        assert one["looks_like_vault"] is True
        assert client.get("/api/fs/browse", params={"path": str(tmp_path)}).status_code == 403
        assert (
            client.post("/api/vaults/open", json={"path": str(tmp_path / "vaults")}).status_code
            == 403
        )


def test_hidden_vaults_file_migrates_to_registry(make_client, tmp_path):
    work = tmp_path / "vaults" / "Work"
    work.mkdir(parents=True)
    (tmp_path / "vaults" / ".rhyolite-hidden-vaults").write_text('["Work"]', encoding="utf-8")
    with make_client() as client:
        names = [v["name"] for v in client.get("/api/vaults").json()["vaults"]]
        assert names == ["Alpha"]
    assert not (tmp_path / "vaults" / ".rhyolite-hidden-vaults").exists()
    assert "Work" in (tmp_path / "vaults" / ".rhyolite-vaults.json").read_text(encoding="utf-8")


def test_auth_middleware(make_client):
    with make_client(auth_username="admin", auth_password="secret") as client:
        # Unauthenticated API call returns 401
        assert client.get("/api/tree").status_code == 401
        assert client.get("/api/vaults").status_code == 401

        # Public health returns minimal payload
        health = client.get("/api/health").json()
        assert health == {"status": "ok"}

        # Wrong password fails
        bad = client.post("/api/auth/login", json={"username": "admin", "password": "wrong"})
        assert bad.status_code == 401

        # Valid login sets cookie and unlocks API
        ok = client.post(
            "/api/auth/login",
            json={"username": "admin", "password": "secret", "remember": True},
        )
        assert ok.status_code == 200
        assert client.get("/api/tree").status_code == 200

        # Logout revokes session
        assert client.post("/api/auth/logout").status_code == 200
        assert client.get("/api/tree").status_code == 401


def test_read_only_blocks_writes(make_client):
    with make_client(read_only=True) as client:
        assert client.get("/api/tree").status_code == 200
        assert client.post("/api/note", json={"path": "Nope", "content": "x"}).status_code == 403
        assert client.post("/api/folder", json={"path": "Nope"}).status_code == 403
        assert client.post("/api/vaults", json={"name": "Nope"}).status_code == 403
        assert (
            client.post("/api/vaults/rename", json={"old_name": "Alpha", "new_name": "Beta"}).status_code
            == 403
        )
        assert client.post("/api/vaults/close", json={"name": "Alpha"}).status_code == 403
        assert client.delete("/api/vaults/Alpha").status_code == 403


def test_folders_and_rename_refactors_wikilinks(make_client):
    with make_client() as client:
        # Create folder and nested note
        assert client.post("/api/folder", json={"path": "Projects"}).status_code == 200
        assert (
            client.post(
                "/api/note",
                json={"path": "Projects/Alpha.md", "content": "# Alpha\n\nTask list.\n"},
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/api/note",
                json={
                    "path": "Index.md",
                    "content": "# Index\n\nSee [[Projects/Alpha|Alpha Project]] and Alpha mention.\n",
                },
            ).status_code
            == 200
        )

        # Rename note and verify wikilink rewrite
        ren = client.post(
            "/api/rename",
            json={"old_path": "Projects/Alpha.md", "new_path": "Projects/Beta.md"},
        )
        assert ren.status_code == 200
        assert ren.json()["updated_links"] >= 1

        idx = client.get("/api/note", params={"path": "Index.md"}).json()
        assert "[[Projects/Beta|Alpha Project]]" in idx["content"]

        # Unlinked mentions detected on Beta
        beta = client.get("/api/note", params={"path": "Projects/Beta.md"}).json()
        assert beta["title"] == "Beta"

        # Rename to same path / missing path error cases
        assert (
            client.post(
                "/api/rename",
                json={"old_path": "DoesNotExist.md", "new_path": "X.md"},
            ).status_code
            == 404
        )
        assert (
            client.post(
                "/api/rename",
                json={"old_path": "Projects/Beta.md", "new_path": "Index.md"},
            ).status_code
            == 409
        )

        # Delete folder
        assert client.delete("/api/folder", params={"path": "Projects"}).status_code == 200
        assert client.delete("/api/folder", params={"path": "Projects"}).status_code == 404


def test_tasks_list_and_toggle(make_client):
    with make_client() as client:
        client.post(
            "/api/note",
            json={
                "path": "Todo.md",
                "content": (
                    "# Todo\n\n"
                    "- [ ] Buy milk\n"
                    "- [x] Walk dog\n"
                    "```md\n- [ ] Not a real task\n```\n"
                ),
            },
        )
        client.post("/api/reindex")

        open_only = client.get("/api/tasks").json()["tasks"]
        assert len(open_only) == 1
        assert open_only[0]["text"] == "Buy milk"

        all_tasks = client.get("/api/tasks", params={"include_completed": "true"}).json()["tasks"]
        assert len(all_tasks) == 2

        # Toggle first open task -> checked
        tog = client.post(
            "/api/tasks/toggle",
            json={"path": "Todo.md", "line": open_only[0]["line"]},
        )
        assert tog.status_code == 200
        assert tog.json()["ok"] is True

        # Verify toggled
        after = client.get("/api/tasks").json()["tasks"]
        assert len(after) == 0

        # Invalid line returns 404
        bad = client.post("/api/tasks/toggle", json={"path": "Todo.md", "line": 999})
        assert bad.status_code == 404


def test_settings_search_tags_graph_templates_and_reindex(make_client):
    with make_client() as client:
        # Empty settings initially
        assert client.get("/api/settings").json() == {"settings": {}}

        # Device-local keys (theme, palette) are rejected from vault-synced settings
        assert (
            client.put("/api/settings", json={"settings": {"theme": "light", "palette": "emerald"}}).status_code
            == 400
        )

        # Save vault-synced settings and read back
        saved = client.put(
            "/api/settings",
            json={
                "settings": {
                    "displayName": "Alex",
                    "editorFontFamily": "serif",
                    "lineHeight": "relaxed",
                    "tabSize": 4,
                    "tableAutoFormat": False,
                    "dailyDateFormat": "YYYY/MM/YYYY-MM-DD",
                }
            },
        )
        assert saved.status_code == 200
        loaded_settings = client.get("/api/settings").json()["settings"]
        assert loaded_settings["displayName"] == "Alex"
        assert loaded_settings["editorFontFamily"] == "serif"
        assert loaded_settings["tableAutoFormat"] is False
        assert loaded_settings["dailyDateFormat"] == "YYYY/MM/YYYY-MM-DD"

        # Invalid settings payload
        assert client.put("/api/settings", json={"settings": "nope"}).status_code == 400

        # Add tagged linked notes + template
        client.post(
            "/api/note",
            json={"path": "Templates/Daily.md", "content": "# {{date}}\n"},
        )
        client.post(
            "/api/note",
            json={
                "path": "Notes/One.md",
                "content": "---\ntags: [alpha, beta]\n---\n# One\n\nLinks to [[Notes/Two]].\n",
            },
        )
        client.post(
            "/api/note",
            json={
                "path": "Notes/Two.md",
                "content": "# Two\n\nPlain mention of One inside body.\n",
            },
        )

        # Templates
        tpls = client.get("/api/templates").json()["templates"]
        assert any(t["path"] == "Templates/Daily.md" for t in tpls)

        # Tags
        tags = {t["tag"]: t["count"] for t in client.get("/api/tags").json()["tags"]}
        assert tags["alpha"] == 1
        assert tags["beta"] == 1

        # Search
        res = client.get("/api/search", params={"q": "One"}).json()["results"]
        assert len(res) >= 1
        assert res[0]["path"] == "Notes/One.md"

        # Graph global & local
        g_all = client.get("/api/graph").json()
        assert len(g_all["nodes"]) >= 3
        g_local = client.get("/api/graph", params={"center": "Notes/One.md", "depth": 1}).json()
        assert any(n["id"] == "Notes/Two.md" for n in g_local["nodes"])

        # Unlinked mention present on One
        one = client.get("/api/note", params={"path": "Notes/One.md"}).json()
        assert any(m["source"] == "Notes/Two.md" for m in one.get("unlinked_mentions", []))

        # Notes list & health
        notes = client.get("/api/notes").json()["notes"]
        assert len(notes) >= 3
        assert client.get("/api/health").json()["status"] == "ok"

        # Reindex
        ri = client.post("/api/reindex").json()
        assert ri["status"] == "ok"
        assert ri["note_count"] >= 3


def test_upload_collision_and_missing_attachment(make_client):
    with make_client() as client:
        data = b"\x89PNG\r\n\x1a\n" + b"1" * 16
        data2 = b"\x89PNG\r\n\x1a\n" + b"2" * 16
        r1 = client.post(
            "/api/upload",
            files={"file": ("dup.png", data, "image/png")},
            data={"folder": "Attachments"},
        )
        r_dedup = client.post(
            "/api/upload",
            files={"file": ("dup-copy.png", data, "image/png")},
            data={"folder": "Attachments"},
        )
        r2 = client.post(
            "/api/upload",
            files={"file": ("dup.png", data2, "image/png")},
            data={"folder": "Attachments"},
        )
        assert r1.status_code == 200
        assert r_dedup.status_code == 200
        assert r2.status_code == 200
        assert r_dedup.json()["path"] == r1.json()["path"]
        assert r_dedup.json()["deduped"] is True
        assert r1.json()["path"] != r2.json()["path"]
        assert r2.json()["deduped"] is False

        assert client.get("/api/attachment", params={"path": "missing.png"}).status_code == 404


def test_vault_error_cases_and_single_vault_mode(make_client):
    # Multi-vault error cases
    with make_client(multi_vault=True) as client:
        assert client.post("/api/vaults", json={"name": "..."}).status_code == 400
        assert client.post("/api/vaults", json={"name": "Alpha"}).status_code == 409
        assert client.post("/api/vaults/select", json={"name": "Nope"}).status_code == 404
        assert (
            client.post("/api/vaults/rename", json={"old_name": "Nope", "new_name": "X"}).status_code
            == 404
        )
        assert (
            client.post("/api/vaults/rename", json={"old_name": "Alpha", "new_name": "Alpha"}).status_code
            == 200
        )
        assert client.post("/api/vaults/close", json={"name": "Nope"}).status_code == 404
        assert client.delete("/api/vaults/Nope").status_code == 404

    # Single-vault mode blocks multi-vault mutations
    with make_client(multi_vault=False) as client:
        assert client.get("/api/vaults").json()["multi_vault"] is False
        assert client.post("/api/vaults", json={"name": "Beta"}).status_code == 400
        assert (
            client.post("/api/vaults/rename", json={"old_name": "Alpha", "new_name": "Beta"}).status_code
            == 400
        )
        assert client.post("/api/vaults/close", json={"name": "Alpha"}).status_code == 400
        assert client.delete("/api/vaults/Alpha").status_code == 400


def test_auth_status_and_note_errors(make_client):
    with make_client() as client:
        status = client.get("/api/auth/status").json()
        assert status["enabled"] is False
        assert status["authenticated"] is True

        # Missing note returns 404
        assert client.get("/api/note", params={"path": "Missing.md"}).status_code == 404
        assert client.delete("/api/note", params={"path": "Missing.md"}).status_code == 404
        # Empty path returns 400
        assert client.post("/api/note", json={"path": "", "content": "x"}).status_code == 400
        # Creating duplicate note returns 409
        assert client.post("/api/note", json={"path": "Welcome.md", "content": "dup"}).status_code == 409


def test_security_hardening_controls(make_client):
    # Path traversal, dotfile, upload allowlist, headers, settings validation
    with make_client() as client:
        assert client.delete("/api/folder", params={"path": "."}).status_code == 400
        assert client.delete("/api/folder", params={"path": ".rhyolite"}).status_code == 400
        assert client.get("/api/note", params={"path": "Welcome.md"}).status_code == 200

        # Active web/script extensions rejected
        for bad_name in ("xss.html", "xss.htm", "evil.js", "run.sh"):
            r = client.post(
                "/api/upload",
                files={"file": (bad_name, b"payload", "application/octet-stream")},
                data={"folder": "Attachments"},
            )
            assert r.status_code == 400

        # Non-raster attachment (SVG) served as attachment with sandbox CSP + nosniff
        svg_bytes = b'<svg xmlns="http://www.w3.org/2000/svg"></svg>'
        up = client.post(
            "/api/upload",
            files={"file": ("icon.svg", svg_bytes, "image/svg+xml")},
            data={"folder": "Attachments"},
        )
        assert up.status_code == 200
        served = client.get("/api/attachment", params={"path": "Attachments/icon.svg"})
        assert served.status_code == 200
        assert served.headers["x-content-type-options"] == "nosniff"
        assert "attachment" in served.headers["content-disposition"].lower()
        assert served.headers["content-security-policy"] == "sandbox"

        # Baseline security headers on normal API responses
        h = client.get("/api/health")
        assert h.headers["x-content-type-options"] == "nosniff"
        assert h.headers["referrer-policy"] == "same-origin"
        assert h.headers["x-frame-options"] == "SAMEORIGIN"
        assert "default-src 'self'" in h.headers["content-security-policy"]

        # Unknown settings keys rejected
        assert client.put("/api/settings", json={"settings": {"unexpected": 1}}).status_code == 400


def test_read_only_blocks_vault_select_and_reindex(make_client):
    with make_client(read_only=True) as client:
        assert client.post("/api/vaults/select", json={"name": "Alpha"}).status_code == 403
        assert client.post("/api/reindex").status_code == 403


def test_login_rate_limit_and_logout_revocation(make_client):
    with make_client(auth_username="admin", auth_password="secret") as client:
        ok = client.post("/api/auth/login", json={"username": "admin", "password": "secret"})
        assert ok.status_code == 200
        token = client.cookies.get("rhyolite_session")
        assert token
        assert client.post("/api/auth/logout").status_code == 200
        # Replaying the revoked token must fail
        client.cookies.set("rhyolite_session", token)
        assert client.get("/api/tree").status_code == 401
        client.cookies.clear()

        # Exceed login rate limit (10 failures)
        for _ in range(10):
            r = client.post("/api/auth/login", json={"username": "admin", "password": "wrong"})
            assert r.status_code == 401
        blocked = client.post("/api/auth/login", json={"username": "admin", "password": "secret"})
        assert blocked.status_code == 429
        assert "retry-after" in blocked.headers


def test_first_run_register_disable_and_per_user_vaults(make_client):
    with make_client(fresh_setup=True) as client:
        # Fresh install locks API and reports needs_setup
        st = client.get("/api/auth/status").json()
        assert st["needs_setup"] is True
        assert client.get("/api/tree").status_code == 401

        # First user registers as admin
        reg = client.post(
            "/api/auth/register",
            json={"username": "alice", "password": "alice-password"},
        )
        assert reg.status_code == 200
        assert reg.json()["role"] == "admin"
        assert client.get("/api/tree").status_code == 200

        # Second registration rejected while allow_registration is false
        dup = client.post(
            "/api/auth/register",
            json={"username": "intruder", "password": "password123"},
        )
        assert dup.status_code == 403

        # Admin enables public registration -> visitor registers as member with own folder
        allow = client.put("/api/auth/settings", json={"allow_registration": True})
        assert allow.status_code == 200
        assert allow.json()["allow_registration"] is True
        client.post("/api/auth/logout")
        carol = client.post(
            "/api/auth/register",
            json={"username": "carol", "password": "carol-password"},
        )
        assert carol.status_code == 200
        assert carol.json()["role"] == "member"
        client.post("/api/auth/logout")
        client.post("/api/auth/login", json={"username": "alice", "password": "alice-password"})
        assert client.put("/api/auth/settings", json={"allow_registration": False}).status_code == 200

        # Admin creates bob and grants bob access only to a dedicated "Bob" vault
        added = client.post(
            "/api/auth/users",
            json={"username": "bob", "password": "bob-password", "role": "member"},
        )
        assert added.status_code == 200
        assert added.json()["user"]["vault_dir"] == ""
        assert client.post("/api/vaults", json={"name": "Bob"}).status_code == 200
        assert client.put(
            "/api/auth/vault-permissions/Bob",
            json={"default": "none", "users": {"bob": "write"}},
        ).status_code == 200
        assert client.post("/api/vaults/select", json={"name": "Alpha"}).status_code == 200

        # Alice creates a note in her Alpha vault
        assert (
            client.post("/api/note", json={"path": "AliceOnly.md", "content": "secret"}).status_code
            == 200
        )

        # Bob signs in and can only see his Bob vault (not Alice's note in Alpha)
        client.post("/api/auth/logout")
        assert (
            client.post("/api/auth/login", json={"username": "bob", "password": "bob-password"}).status_code
            == 200
        )
        bob_notes = [n["path"] for n in client.get("/api/notes").json()["notes"]]
        assert "AliceOnly.md" not in bob_notes
        assert client.post("/api/note", json={"path": "BobOnly.md", "content": "bob"}).status_code == 200
        # Member cannot manage users or disable auth
        assert client.get("/api/auth/users").status_code == 403
        assert client.put("/api/auth/settings", json={"enabled": False, "current_password": "bob-password"}).status_code == 403

        # Admin turns off login via settings (requires current password)
        client.post("/api/auth/logout")
        client.post("/api/auth/login", json={"username": "alice", "password": "alice-password"})
        assert client.put("/api/auth/settings", json={"enabled": False, "current_password": "wrong"}).status_code == 401
        off = client.put("/api/auth/settings", json={"enabled": False, "current_password": "alice-password"})
        assert off.status_code == 200
        assert off.json()["enabled"] is False
        client.cookies.clear()
        assert client.get("/api/tree").status_code == 200


def test_update_credentials_and_delete_user_invalidates_session(make_client):
    with make_client(auth_username="admin", auth_password="old-password") as client:
        assert client.post("/api/auth/login", json={"username": "admin", "password": "old-password"}).status_code == 200

        # Update own username and password
        assert (
            client.put(
                "/api/auth/settings",
                json={"current_password": "wrong", "new_password": "new-password"},
            ).status_code
            == 401
        )
        upd = client.put(
            "/api/auth/settings",
            json={
                "current_password": "old-password",
                "new_username": "owner",
                "new_password": "new-password",
            },
        )
        assert upd.status_code == 200
        assert upd.json()["username"] == "owner"

        # Old credentials fail, new credentials succeed
        assert client.post("/api/auth/login", json={"username": "admin", "password": "old-password"}).status_code == 401
        assert client.post("/api/auth/login", json={"username": "owner", "password": "new-password"}).status_code == 200

        # Create bob, capture his cookie, then delete bob as owner
        assert (
            client.post("/api/auth/users", json={"username": "bob", "password": "bob-password"}).status_code
            == 200
        )
        client.post("/api/auth/logout")
        assert client.post("/api/auth/login", json={"username": "bob", "password": "bob-password"}).status_code == 200
        bob_token = client.cookies.get("rhyolite_session")
        assert bob_token

        client.post("/api/auth/logout")
        assert client.post("/api/auth/login", json={"username": "owner", "password": "new-password"}).status_code == 200
        assert client.delete("/api/auth/users/bob").status_code == 200
        # Cannot delete last remaining admin
        assert client.delete("/api/auth/users/owner").status_code == 400

        # Bob's previously issued cookie is no longer accepted
        client.cookies.clear()
        client.cookies.set("rhyolite_session", bob_token)
        assert client.get("/api/tree").status_code == 401


def test_upload_over_limit_returns_413_without_temp_files(make_client, tmp_path: Path):
    with make_client() as client:
        oversized = b"x" * (25 * 1024 * 1024 + 1)
        r = client.post(
            "/api/upload",
            files={"file": ("huge.bin", oversized, "application/octet-stream")},
            data={"folder": "Attachments"},
        )
        # Disallowed extension rejected first
        assert r.status_code == 400

        r2 = client.post(
            "/api/upload",
            files={"file": ("huge.txt", oversized, "text/plain")},
            data={"folder": "Attachments"},
        )
        assert r2.status_code == 413
        att_dir = tmp_path / "vaults" / "Alpha" / "Attachments"
        if att_dir.exists():
            assert not any(p.name.startswith(".rhyolite-upload-") for p in att_dir.iterdir())


def test_trash_restore_empty_and_vault_export(make_client):
    import io
    import zipfile

    with make_client() as client:
        assert (
            client.post("/api/note", json={"path": "Temp/Keep.md", "content": "# Keep\n"}).status_code
            == 200
        )
        # Soft-delete moves note into .trash/
        del_res = client.delete("/api/note", params={"path": "Temp/Keep.md"})
        assert del_res.status_code == 200
        assert "trashed_as" in del_res.json()
        assert client.get("/api/note", params={"path": "Temp/Keep.md"}).status_code == 404

        trash = client.get("/api/trash").json()["items"]
        assert len(trash) == 1
        assert trash[0]["display_path"] == "Temp/Keep.md"

        # Restore brings it back
        restored = client.post("/api/trash/restore", json={"name": trash[0]["name"]})
        assert restored.status_code == 200
        assert client.get("/api/note", params={"path": "Temp/Keep.md"}).status_code == 200

        # Delete again and empty trash
        client.delete("/api/note", params={"path": "Temp/Keep.md"})
        assert client.delete("/api/trash").status_code == 200
        assert client.get("/api/trash").json()["items"] == []

        # Export vault as zip
        exp = client.get("/api/vaults/export")
        assert exp.status_code == 200
        assert exp.headers["content-type"] == "application/zip"
        with zipfile.ZipFile(io.BytesIO(exp.content)) as zf:
            names = zf.namelist()
            assert "Welcome.md" in names
            assert not any(n.startswith(".trash/") for n in names)


def test_trash_purge_older_than_days(make_client, tmp_path):
    import os
    import time

    with make_client() as client:
        for name in ("Old", "New"):
            client.post("/api/note", json={"path": f"{name}.md", "content": f"# {name}\n"})
            client.delete("/api/note", params={"path": f"{name}.md"})
        items = {i["display_path"]: i for i in client.get("/api/trash").json()["items"]}
        assert set(items) == {"Old.md", "New.md"}
        # Deletion time is stamped at trash time, not the file's old mtime
        assert time.time() - items["New.md"]["deleted_at"] < 60

        # Backdate Old.md by 40 days through the vault trash folder
        old_path = tmp_path / "vaults" / "Alpha" / ".trash" / "Old.md"
        assert old_path.exists()
        past = time.time() - 40 * 86400
        os.utime(old_path, (past, past))

        assert client.post("/api/trash/purge", json={"older_than_days": 0}).status_code == 422
        preview = client.post("/api/trash/purge", json={"older_than_days": 30}).json()
        assert preview["count"] == 1 and preview["dry_run"] is True
        assert len(client.get("/api/trash").json()["items"]) == 2

        done = client.post("/api/trash/purge", json={"older_than_days": 30, "dry_run": False}).json()
        assert done["count"] == 1
        left = [i["display_path"] for i in client.get("/api/trash").json()["items"]]
        assert left == ["New.md"]


def test_admin_edit_user_role_vault_dir_and_password_reset(make_client):
    with make_client(auth_username="admin", auth_password="admin-password") as client:
        assert client.post("/api/auth/login", json={"username": "admin", "password": "admin-password"}).status_code == 200
        assert (
            client.post("/api/auth/users", json={"username": "bob", "password": "bob-password"}).status_code
            == 200
        )

        # Cannot demote last admin
        assert client.put("/api/auth/users/admin", json={"role": "member"}).status_code == 400

        # Admin edits bob's role, vault_dir, and resets password
        edited = client.put(
            "/api/auth/users/bob",
            json={"role": "admin", "vault_dir": "team", "new_password": "bob-new-password"},
        )
        assert edited.status_code == 200
        assert edited.json()["user"]["role"] == "admin"
        assert edited.json()["user"]["vault_dir"] == "team"

        # Old password fails, new password succeeds
        client.post("/api/auth/logout")
        assert client.post("/api/auth/login", json={"username": "bob", "password": "bob-password"}).status_code == 401
        ok = client.post("/api/auth/login", json={"username": "bob", "password": "bob-new-password"})
        assert ok.status_code == 200
        assert ok.json()["role"] == "admin"


def test_import_zip_modes_strip_root_new_vault_and_security(make_client):
    import io
    import stat
    import zipfile

    def build_zip(entries: list[tuple[str, bytes, int | None]]) -> bytes:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for name, data, mode in entries:
                info = zipfile.ZipInfo(name)
                if mode is not None:
                    info.external_attr = mode << 16
                zf.writestr(info, data)
        return buf.getvalue()

    with make_client() as client:
        # 1. Import into active vault with wrapper folder stripping + overwrite default
        archive = build_zip(
            [
                ("MyNotes/Welcome.md", b"# Overwritten\n", None),
                ("MyNotes/Imported.md", b"# Imported note\n", None),
                ("MyNotes/Attachments/pic.png", b"\x89PNG\r\n\x1a\n", None),
                ("MyNotes/.git/config", b"ignored", None),
                ("MyNotes/__MACOSX/._Welcome.md", b"ignored", None),
                ("MyNotes/evil.sh", b"#!/bin/sh\necho nope", None),
                ("../escape.md", b"traversal", None),
                ("MyNotes/link.md", b"/etc/passwd", stat.S_IFLNK | 0o777),
            ]
        )
        res = client.post(
            "/api/vaults/import",
            files={"file": ("notes.zip", archive, "application/zip")},
            data={"target": "active", "conflict": "overwrite", "strip_root": "true"},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["created_vault"] is False
        assert body["stripped_root"] == "MyNotes"
        assert body["imported"] == 2
        assert body["overwritten"] == 1
        assert body["skipped"] == 2
        assert body["rejected"] == 3
        assert len(body["warnings"]) == 1
        assert client.get("/api/note", params={"path": "Welcome.md"}).json()["content"] == "# Overwritten\n"
        assert client.get("/api/note", params={"path": "Imported.md"}).status_code == 200

        # 2. Skip conflict mode preserves existing file
        skip_zip = build_zip([("Welcome.md", b"# Should Not Overwrite\n", None)])
        skip_res = client.post(
            "/api/vaults/import",
            files={"file": ("skip.zip", skip_zip, "application/zip")},
            data={"target": "active", "conflict": "skip", "strip_root": "true"},
        )
        assert skip_res.status_code == 200
        assert skip_res.json()["skipped"] == 1
        assert client.get("/api/note", params={"path": "Welcome.md"}).json()["content"] == "# Overwritten\n"

        # 3. Rename conflict mode keeps both files
        ren_zip = build_zip([("Welcome.md", b"# Renamed Copy\n", None)])
        ren_res = client.post(
            "/api/vaults/import",
            files={"file": ("ren.zip", ren_zip, "application/zip")},
            data={"target": "active", "conflict": "rename", "strip_root": "true"},
        )
        assert ren_res.status_code == 200
        assert ren_res.json()["imported"] == 1
        assert client.get("/api/note", params={"path": "Welcome-imported.md"}).json()["content"] == "# Renamed Copy\n"

        # 4. Import into a new vault
        new_zip = build_zip([("Pack/Start.md", b"# New Vault Note\n", None)])
        new_res = client.post(
            "/api/vaults/import",
            files={"file": ("pack.zip", new_zip, "application/zip")},
            data={"target": "new", "vault_name": "ImportedVault", "conflict": "overwrite", "strip_root": "true"},
        )
        assert new_res.status_code == 200
        assert new_res.json()["created_vault"] is True
        assert new_res.json()["vault"] == "ImportedVault"
        assert client.get("/api/note", params={"path": "Start.md"}).json()["content"] == "# New Vault Note\n"

        # 5. Reject non-zip and corrupt zip
        assert (
            client.post(
                "/api/vaults/import",
                files={"file": ("bad.txt", b"not a zip", "text/plain")},
            ).status_code
            == 400
        )
        assert (
            client.post(
                "/api/vaults/import",
                files={"file": ("corrupt.zip", b"not valid zip bytes", "application/zip")},
            ).status_code
            == 400
        )

    # 6. Blocked in READ_ONLY mode
    with make_client(read_only=True) as ro_client:
        ro_res = ro_client.post(
            "/api/vaults/import",
            files={"file": ("ro.zip", b"PK\x05\x06" + b"\x00" * 18, "application/zip")},
        )
        assert ro_res.status_code == 403


def test_per_vault_permissions(make_client) -> None:
    with make_client(auth_username="admin", auth_password="admin-password", multi_vault=True) as client:
        # Admin logs in and creates two extra vaults
        assert client.post(
            "/api/auth/login",
            json={"username": "admin", "password": "admin-password"},
        ).status_code == 200
        assert client.post("/api/vaults", json={"name": "Shared"}).status_code == 200
        assert client.post("/api/vaults", json={"name": "Secret"}).status_code == 200
        assert client.post("/api/vaults", json={"name": "ReadOnly"}).status_code == 200

        # Enable registration, register alice, disable registration
        assert client.put("/api/auth/settings", json={"allow_registration": True}).status_code == 200
        assert client.post(
            "/api/auth/register",
            json={"username": "alice", "password": "alice-password"},
        ).status_code == 200

        # Switch back to admin to configure permissions
        assert client.post(
            "/api/auth/login",
            json={"username": "admin", "password": "admin-password"},
        ).status_code == 200
        assert client.put("/api/auth/settings", json={"allow_registration": False}).status_code == 200

        # Shared -> write for alice, ReadOnly -> read for alice, Secret -> none (default)
        assert client.put(
            "/api/auth/vault-permissions/Shared",
            json={"default": "none", "users": {"alice": "write"}},
        ).status_code == 200
        assert client.put(
            "/api/auth/vault-permissions/ReadOnly",
            json={"default": "none", "users": {"alice": "read"}},
        ).status_code == 200
        assert client.put(
            "/api/auth/vault-permissions/Secret",
            json={"default": "none", "users": {}},
        ).status_code == 200

        # Log in as alice
        assert client.post(
            "/api/auth/login",
            json={"username": "alice", "password": "alice-password"},
        ).status_code == 200

        vaults_res = client.get("/api/vaults")
        assert vaults_res.status_code == 200
        names = {v["name"]: v["access"] for v in vaults_res.json()["vaults"]}
        assert names == {"ReadOnly": "read", "Shared": "write"}
        assert "Secret" not in names

        # Secret vault cannot be selected
        assert client.post("/api/vaults/select", json={"name": "Secret"}).status_code == 403

        # ReadOnly vault allows read but blocks writes
        assert client.post("/api/vaults/select", json={"name": "ReadOnly"}).status_code == 200
        assert client.get("/api/notes").status_code == 200
        assert client.post("/api/note", json={"path": "Nope.md", "content": "hi"}).status_code == 403

        # Shared vault allows writes
        assert client.post("/api/vaults/select", json={"name": "Shared"}).status_code == 200
        assert client.post("/api/note", json={"path": "Team.md", "content": "# Team"}).status_code == 200

        # Member cannot manage vault lifecycle or permissions
        assert client.post("/api/vaults", json={"name": "MemberVault"}).status_code == 403
        assert client.delete("/api/vaults/Shared").status_code == 403
        assert client.put(
            "/api/auth/vault-permissions/Secret",
            json={"default": "write", "users": {}},
        ).status_code == 403


def test_ignored_folders_setting_filters_tree_search_attachments_and_export(make_client):
    import io
    import zipfile

    with make_client() as client:
        # Create sample notes mimicking GoodSync metadata + a nested ignored folder
        client.post(
            "/api/note",
            json={"path": "_gsdata_/sync-log.md", "content": "# Sync Log\nGoodSyncEntry\n"},
        )
        client.post(
            "/api/note",
            json={"path": "Archive/Old/old-note.md", "content": "# Old Note\nArchiveOnlyToken\n"},
        )
        client.post(
            "/api/note",
            json={"path": "Archive/keep.md", "content": "# Keep\nKeepVisibleToken\n"},
        )

        # Initially visible
        initial_notes = {n["path"] for n in client.get("/api/notes").json()["notes"]}
        assert "_gsdata_/sync-log.md" in initial_notes
        assert "Archive/Old/old-note.md" in initial_notes
        assert "Archive/keep.md" in initial_notes

        # Invalid ignoredFolders payload returns 400
        bad = client.put("/api/settings", json={"settings": {"ignoredFolders": "_gsdata_"}})
        assert bad.status_code == 400

        # Ignore _gsdata_ (by name) and Archive/Old (by relative path)
        saved = client.put(
            "/api/settings",
            json={"settings": {"ignoredFolders": ["/_gsdata_/", "Archive\\Old", "_gsdata_"]}},
        )
        assert saved.status_code == 200
        assert saved.json()["settings"]["ignoredFolders"] == ["_gsdata_", "Archive/Old"]

        # Filtered out of notes, tree, search, and zip export
        notes = {n["path"] for n in client.get("/api/notes").json()["notes"]}
        assert "_gsdata_/sync-log.md" not in notes
        assert "Archive/Old/old-note.md" not in notes
        assert "Archive/keep.md" in notes

        tree_names = {n["name"] for n in client.get("/api/tree").json()["tree"]}
        assert "_gsdata_" not in tree_names
        assert "Archive" in tree_names

        assert client.get("/api/search", params={"q": "GoodSyncEntry"}).json()["results"] == []
        assert client.get("/api/search", params={"q": "ArchiveOnlyToken"}).json()["results"] == []
        assert len(client.get("/api/search", params={"q": "KeepVisibleToken"}).json()["results"]) == 1

        export_res = client.get("/api/vaults/export")
        assert export_res.status_code == 200
        with zipfile.ZipFile(io.BytesIO(export_res.content)) as zf:
            names = set(zf.namelist())
        assert not any(name.startswith("_gsdata_/") for name in names)
        assert not any(name.startswith("Archive/Old/") for name in names)
        assert "Archive/keep.md" in names

        # Clearing ignoredFolders restores visibility immediately
        cleared = client.put("/api/settings", json={"settings": {"ignoredFolders": []}})
        assert cleared.status_code == 200
        restored_notes = {n["path"] for n in client.get("/api/notes").json()["notes"]}
        assert "_gsdata_/sync-log.md" in restored_notes
        assert "Archive/Old/old-note.md" in restored_notes


def test_vault_nickname_setting_and_vaults_payload(make_client):
    with make_client() as client:
        # Non-string rejected
        bad = client.put("/api/settings", json={"settings": {"vaultNickname": 123}})
        assert bad.status_code == 400

        # Saved trimmed and capped at 48 chars
        long_nick = "  " + ("A" * 60) + "  "
        res = client.put("/api/settings", json={"settings": {"vaultNickname": long_nick}})
        assert res.status_code == 200
        expected = "A" * 48
        assert res.json()["settings"]["vaultNickname"] == expected

        # Returned on /api/vaults without changing canonical folder name
        vaults = client.get("/api/vaults").json()["vaults"]
        active = next(v for v in vaults if v["active"])
        assert active["nickname"] == expected
        assert active["name"] != expected

        # Clearing nickname falls back to empty string
        clear = client.put("/api/settings", json={"settings": {"vaultNickname": "   "}})
        assert clear.status_code == 200
        vaults_after = client.get("/api/vaults").json()["vaults"]
        active_after = next(v for v in vaults_after if v["active"])
        assert active_after["nickname"] == ""


def test_create_sample_vault_accepts_empty_json_body(make_client):
    with make_client() as client:
        res = client.post("/api/vaults/sample", json={})
        assert res.status_code == 200
        assert res.json()["active"] == "Sample"
        tree = client.get("/api/tree").json()["tree"]
        assert any(node["name"] == "Tour" for node in tree)


def test_rename_conflict_modes(make_client):
    with make_client() as client:
        assert client.post("/api/note", json={"path": "Keep.md", "content": "# Keep"}).status_code == 200
        assert client.post("/api/note", json={"path": "Mover.md", "content": "# Mover"}).status_code == 200

        # Default mode refuses to overwrite
        res = client.post("/api/rename", json={"old_path": "Mover.md", "new_path": "Keep.md"})
        assert res.status_code == 409

        # Keep both chooses a fresh name
        res = client.post(
            "/api/rename",
            json={"old_path": "Mover.md", "new_path": "Keep.md", "conflict": "keep-both"},
        )
        assert res.status_code == 200
        assert res.json()["new_path"] == "Keep 2.md"
        assert client.get("/api/note", params={"path": "Keep.md"}).status_code == 200
        assert client.get("/api/note", params={"path": "Keep 2.md"}).status_code == 200

        # Replace overwrites the target
        res = client.post(
            "/api/rename",
            json={"old_path": "Keep 2.md", "new_path": "Keep.md", "conflict": "replace"},
        )
        assert res.status_code == 200
        assert client.get("/api/note", params={"path": "Keep 2.md"}).status_code == 404
        assert "# Mover" in client.get("/api/note", params={"path": "Keep.md"}).json()["content"]


def test_rename_path_guardrails_and_move_updates_links(make_client):
    with make_client() as client:
        assert client.post("/api/folder", json={"path": "Projects"}).status_code == 200
        assert (
            client.post(
                "/api/note",
                json={"path": "Projects/Plan.md", "content": "# Plan\n\nBody.\n"},
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/api/note",
                json={"path": "Index.md", "content": "# Index\n\nSee [[Projects/Plan]] now.\n"},
            ).status_code
            == 200
        )

        # Paths that escape or touch hidden folders are rejected
        for bad_new in ("../escape.md", "Archive/../escape.md", ".trash/hidden.md", ".git/config.md"):
            res = client.post(
                "/api/rename",
                json={"old_path": "Projects/Plan.md", "new_path": bad_new},
            )
            assert res.status_code == 400, bad_new
        assert (
            client.post(
                "/api/rename",
                json={"old_path": "../outside.md", "new_path": "Safe.md"},
            ).status_code
            == 400
        )

        # Moving a note to another folder rewrites incoming wikilinks
        moved = client.post(
            "/api/rename",
            json={"old_path": "Projects/Plan.md", "new_path": "Archive/Plan.md"},
        )
        assert moved.status_code == 200
        assert moved.json()["new_path"] == "Archive/Plan.md"
        assert moved.json()["updated_links"] == 1
        assert client.get("/api/note", params={"path": "Projects/Plan.md"}).status_code == 404
        index = client.get("/api/note", params={"path": "Index.md"}).json()["content"]
        assert "[[Archive/Plan]]" in index
        assert "[[Projects/Plan]]" not in index

    with make_client(read_only=True) as ro_client:
        res = ro_client.post(
            "/api/rename",
            json={"old_path": "Welcome.md", "new_path": "Renamed.md"},
        )
        assert res.status_code == 403


def test_zip_import_overwrite_guardrails(make_client):
    import io
    import zipfile

    def build_zip(entries: list[tuple[str, bytes]]) -> bytes:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for name, data in entries:
                zf.writestr(name, data)
        return buf.getvalue()

    with make_client() as client:
        assert (
            client.post(
                "/api/note",
                json={"path": "Keep.md", "content": "# Keep\n"},
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/api/note",
                json={"path": "Target.md", "content": "# Old target\n"},
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/api/note",
                json={"path": "Nested/Old.md", "content": "# Old nested\n"},
            ).status_code
            == 200
        )

        archive = build_zip(
            [
                ("Target.md", b"# New target\n"),
                ("Nested/Old.md", b"# New nested\n"),
                ("../escape.md", b"# Escape\n"),
            ]
        )
        res = client.post(
            "/api/vaults/import",
            files={"file": ("overwrite.zip", archive, "application/zip")},
            data={"target": "active", "conflict": "overwrite", "strip_root": "true"},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["overwritten"] == 2
        assert body["imported"] == 0
        assert body["rejected"] == 1

        # Existing targets are replaced, unrelated notes are untouched
        assert client.get("/api/note", params={"path": "Target.md"}).json()["content"] == "# New target\n"
        assert (
            client.get("/api/note", params={"path": "Nested/Old.md"}).json()["content"]
            == "# New nested\n"
        )
        assert client.get("/api/note", params={"path": "Keep.md"}).json()["content"] == "# Keep\n"
        # The traversal entry was rejected and wrote nothing outside the vault
        assert client.get("/api/note", params={"path": "../escape.md"}).status_code in {400, 404}

        # Invalid conflict mode is rejected before any write
        bad = client.post(
            "/api/vaults/import",
            files={"file": ("bad.zip", build_zip([("Target.md", b"# Should not write\n")]), "application/zip")},
            data={"target": "active", "conflict": "replace-all"},
        )
        assert bad.status_code == 400
        assert (
            client.get("/api/note", params={"path": "Target.md"}).json()["content"]
            == "# New target\n"
        )

    # Overwrite import is blocked in READ_ONLY mode
    with make_client(read_only=True) as ro_client:
        ro = ro_client.post(
            "/api/vaults/import",
            files={"file": ("ro.zip", build_zip([("Welcome.md", b"# Nope\n")]), "application/zip")},
            data={"target": "active", "conflict": "overwrite"},
        )
        assert ro.status_code == 403


def test_single_vault_member_access_is_enforced(make_client) -> None:
    with make_client(
        auth_username="admin", auth_password="admin-password", multi_vault=False
    ) as client:
        # Admin creates a member
        assert client.post(
            "/api/auth/login",
            json={"username": "admin", "password": "admin-password"},
        ).status_code == 200
        assert client.post(
            "/api/auth/users",
            json={"username": "alice", "password": "alice-password", "role": "member"},
        ).status_code == 200

        # The single vault is listed in the permissions payload.
        perms = client.get("/api/auth/vault-permissions")
        assert perms.status_code == 200
        assert perms.json()["vaults"] == ["Alpha"]

        # Member with no rule has no read or write access.
        assert client.post(
            "/api/auth/login",
            json={"username": "alice", "password": "alice-password"},
        ).status_code == 200
        assert client.get("/api/notes").status_code == 403
        assert client.post("/api/note", json={"path": "Nope.md", "content": "x"}).status_code == 403

        # Read access allows reads but blocks writes.
        assert client.post(
            "/api/auth/login",
            json={"username": "admin", "password": "admin-password"},
        ).status_code == 200
        assert client.put(
            "/api/auth/vault-permissions/Alpha",
            json={"default": "none", "users": {"alice": "read"}},
        ).status_code == 200
        assert client.post(
            "/api/auth/login",
            json={"username": "alice", "password": "alice-password"},
        ).status_code == 200
        assert client.get("/api/notes").status_code == 200
        assert client.post("/api/note", json={"path": "Nope.md", "content": "x"}).status_code == 403

        # Write access allows writes.
        assert client.post(
            "/api/auth/login",
            json={"username": "admin", "password": "admin-password"},
        ).status_code == 200
        assert client.put(
            "/api/auth/vault-permissions/Alpha",
            json={"default": "none", "users": {"alice": "write"}},
        ).status_code == 200
        assert client.post(
            "/api/auth/login",
            json={"username": "alice", "password": "alice-password"},
        ).status_code == 200
        assert client.post("/api/note", json={"path": "Allowed.md", "content": "x"}).status_code == 200


def test_vault_creation_and_import_new_require_admin(make_client) -> None:
    import io
    import zipfile

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("Start.md", "# Start\n")
    zip_bytes = buf.getvalue()

    with make_client(
        auth_username="admin", auth_password="admin-password", multi_vault=True
    ) as client:
        assert client.post(
            "/api/auth/login",
            json={"username": "admin", "password": "admin-password"},
        ).status_code == 200
        assert client.post(
            "/api/auth/users",
            json={"username": "alice", "password": "alice-password", "role": "member"},
        ).status_code == 200
        assert client.put(
            "/api/auth/vault-permissions/Alpha",
            json={"default": "none", "users": {"alice": "write"}},
        ).status_code == 200

        # Member with write access to a vault still cannot create vaults.
        assert client.post(
            "/api/auth/login",
            json={"username": "alice", "password": "alice-password"},
        ).status_code == 200
        assert client.post("/api/vaults/sample").status_code == 403
        assert client.post(
            "/api/vaults/import",
            files={"file": ("vault.zip", zip_bytes, "application/zip")},
            data={"target": "new", "vault_name": "MemberImported"},
        ).status_code == 403

        # Admin can still create and import-as-new.
        assert client.post(
            "/api/auth/login",
            json={"username": "admin", "password": "admin-password"},
        ).status_code == 200
        assert client.post("/api/vaults/sample").status_code == 200
        assert client.post(
            "/api/vaults/import",
            files={"file": ("vault.zip", zip_bytes, "application/zip")},
            data={"target": "new", "vault_name": "AdminImported"},
        ).status_code == 200


def test_failed_zip_import_does_not_truncate_existing_file(
    make_client, tmp_path: Path
) -> None:
    import io
    import zipfile

    with make_client() as client:
        assert (
            client.post(
                "/api/note", json={"path": "Keep.md", "content": "original"}
            ).status_code
            == 200
        )

        # A zip entry over the 25 MB per-file limit fails during extraction.
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("Keep.md", b"0" * (25 * 1024 * 1024 + 1))
        res = client.post(
            "/api/vaults/import",
            files={"file": ("big.zip", buf.getvalue(), "application/zip")},
            data={"target": "active", "conflict": "overwrite"},
        )
        assert res.status_code == 413
        kept = client.get("/api/note", params={"path": "Keep.md"}).json()["content"]
        assert kept == "original"
        vault_root = tmp_path / "vaults" / "Alpha"
        assert not list(vault_root.glob(".rhyolite-import-*"))
