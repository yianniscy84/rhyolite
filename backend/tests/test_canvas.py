"""Tests for JSON Canvas (.canvas) read, create, and atomic save endpoints."""

from __future__ import annotations

import importlib
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def canvas_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    vaults_dir = tmp_path / "vaults"
    alpha = vaults_dir / "Alpha"
    alpha.mkdir(parents=True)
    auth_file = tmp_path / "auth.json"
    monkeypatch.setenv("VAULTS_DIR", str(vaults_dir))
    monkeypatch.delenv("VAULT_DIR", raising=False)
    monkeypatch.setenv("AUTH_FILE", str(auth_file))
    monkeypatch.setenv("AUTH_SECRET", "test-secret-canvas")
    monkeypatch.setenv("READ_ONLY", "0")
    auth_file.write_text('{"enabled": false, "users": {}}', encoding="utf-8")
    if "app.main" in sys.modules:
        importlib.reload(sys.modules["app.main"])
    app_main = importlib.import_module("app.main")
    with TestClient(app_main.app) as client:
        yield client, alpha


def test_canvas_create_read_save_and_guardrails(canvas_client) -> None:
    client, vault = canvas_client

    # Create
    created = client.post("/api/canvas", json={"path": "Boards/Ideas"})
    assert created.status_code == 200
    body = created.json()
    assert body["path"] == "Boards/Ideas.canvas"
    assert body["nodes"] == []
    assert body["edges"] == []
    assert (vault / "Boards/Ideas.canvas").is_file()

    # Duplicate -> 409
    dup = client.post("/api/canvas", json={"path": "Boards/Ideas.canvas"})
    assert dup.status_code == 409

    # Save
    sample_nodes = [
        {"id": "n1", "type": "text", "x": 10, "y": 20, "width": 240, "height": 120, "text": "Hello"}
    ]
    sample_edges = [
        {"id": "e1", "fromNode": "n1", "toNode": "n1", "fromSide": "right", "toSide": "left"}
    ]
    saved = client.put(
        "/api/canvas",
        json={"path": "Boards/Ideas.canvas", "nodes": sample_nodes, "edges": sample_edges},
    )
    assert saved.status_code == 200

    # Read back
    read = client.get("/api/canvas", params={"path": "Boards/Ideas.canvas"})
    assert read.status_code == 200
    rbody = read.json()
    assert len(rbody["nodes"]) == 1
    assert rbody["nodes"][0]["text"] == "Hello"
    assert len(rbody["edges"]) == 1

    # Path traversal blocked
    bad = client.get("/api/canvas", params={"path": "../secret.canvas"})
    assert bad.status_code == 400
