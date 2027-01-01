"""Tests ensuring per-user vault_dir isolation in multi-vault mode."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def make_isolated_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[TestClient, Path, Path, Path]:
    import importlib
    import sys

    vaults_dir = tmp_path / "vaults"
    alpha = vaults_dir / "Alpha"
    team = vaults_dir / "team"
    alpha.mkdir(parents=True)
    team.mkdir(parents=True)

    (alpha / "Welcome.md").write_text("# Alpha Welcome\n", encoding="utf-8")
    (team / "TeamOnly.md").write_text("# Team Only\n", encoding="utf-8")

    auth_file = tmp_path / "auth.json"

    monkeypatch.setenv("VAULTS_DIR", str(vaults_dir))
    monkeypatch.delenv("VAULT_DIR", raising=False)
    monkeypatch.setenv("AUTH_FILE", str(auth_file))
    monkeypatch.setenv("AUTH_SECRET", "test-secret-fixed")

    auth_file.write_text(
        json.dumps(
            {
                "enabled": True,
                "users": [
                    {
                        "username": "admin",
                        "password_hash": "__placeholder__",
                        "role": "admin",
                        "vault_dir": "",
                    },
                    {
                        "username": "bob",
                        "password_hash": "__placeholder__",
                        "role": "member",
                        "vault_dir": "team",
                    },
                ],
            }
        ),
        encoding="utf-8",
    )

    # We rely on the app to verify credentials, so we must store real password hashes.
    from app.auth import hash_password

    data = json.loads(auth_file.read_text(encoding="utf-8"))
    for u in data["users"]:
        if u["username"] == "admin":
            u["password_hash"] = hash_password("admin-pass")
        elif u["username"] == "bob":
            u["password_hash"] = hash_password("bob-pass")
    auth_file.write_text(json.dumps(data), encoding="utf-8")

    if "app.main" in sys.modules:
        mod = importlib.reload(sys.modules["app.main"])
    else:
        mod = importlib.import_module("app.main")

    client = TestClient(mod.app)
    return client, vaults_dir, alpha, team


def login(client: TestClient, username: str, password: str) -> None:
    res = client.post(
        "/api/auth/login",
        json={"username": username, "password": password, "remember": True},
    )
    assert res.status_code == 200


def test_non_admin_scoped_to_vault_dir(make_isolated_client):
    client, _vaults_dir, alpha, team = make_isolated_client

    login(client, "bob", "bob-pass")

    # Bob is scoped to vault_dir=team, so Alpha notes should not be accessible.
    notes = client.get("/api/notes").json()["notes"]
    note_paths = {n["path"] for n in notes}

    assert "Welcome.md" not in note_paths
    assert "TeamOnly.md" in note_paths


def test_admin_can_access_unscoped_root(make_isolated_client):
    client, _vaults_dir, alpha, team = make_isolated_client

    login(client, "admin", "admin-pass")

    notes = client.get("/api/notes").json()["notes"]
    note_paths = {n["path"] for n in notes}

    assert "Welcome.md" in note_paths


def test_scoped_user_list_shows_only_assigned_vault(make_isolated_client):
    client, _vaults_dir, alpha, team = make_isolated_client

    login(client, "bob", "bob-pass")

    payload = client.get("/api/vaults").json()

    assert payload["active"] == "team"
    assert [v["name"] for v in payload["vaults"]] == ["team"]
    assert payload["active_access"] == "write"
    assert payload["hidden_vaults"] == []


def test_scoped_user_cannot_select_other_vault(make_isolated_client):
    client, _vaults_dir, alpha, team = make_isolated_client

    login(client, "bob", "bob-pass")

    res = client.post("/api/vaults/select", json={"name": "Alpha"})

    assert res.status_code == 404
    assert client.get("/api/vaults").json()["active"] == "team"


def test_scoped_user_cannot_manage_vaults(make_isolated_client):
    client, _vaults_dir, alpha, team = make_isolated_client

    login(client, "bob", "bob-pass")

    assert client.post("/api/vaults", json={"name": "Other"}).status_code == 403
    assert client.post("/api/vaults/sample").status_code == 403
    assert client.delete("/api/vaults/Alpha").status_code == 403
    assert alpha.is_dir()


def test_scoped_user_can_write_in_assigned_vault(make_isolated_client):
    client, _vaults_dir, alpha, team = make_isolated_client

    login(client, "bob", "bob-pass")

    res = client.post("/api/note", json={"path": "New.md", "content": "# New\n"})

    assert res.status_code == 200
    assert (team / "New.md").is_file()
    assert not (alpha / "New.md").exists()


def test_scoped_vault_containment_blocks_escape(make_isolated_client, tmp_path):
    import sys

    client, _vaults_dir, _alpha, _team = make_isolated_client
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "Secret.md").write_text("# Secret\n", encoding="utf-8")

    login(client, "bob", "bob-pass")

    main_mod = sys.modules["app.main"]
    original = main_mod.auth.get_vault_dir
    main_mod.auth.get_vault_dir = lambda _username: "../outside"
    try:
        res = client.get("/api/notes")
    finally:
        main_mod.auth.get_vault_dir = original

    assert res.status_code == 403
    assert "Secret.md" not in res.text
