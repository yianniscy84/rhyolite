"""Unit tests for Rhyolite VaultIndex and AuthManager."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

# Allow running tests directly from repo root or backend/
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.auth import AuthManager
from app.indexer import VaultIndex


class VaultIndexTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.vault = Path(self._tmp.name)
        (self.vault / "Projects").mkdir()
        (self.vault / "Daily").mkdir()
        (self.vault / "Templates").mkdir()

        (self.vault / "Welcome.md").write_text(
            "---\ntags: [home, pkm]\n---\n# Welcome\n\nSee [[Projects/Alpha|Alpha Project]] and #intro.\n"
            "Ignored `#notatag` and `[[NotALink]]`.\n"
            "```\n#codeblocktag\n[[CodeLink]]\n```\n",
            encoding="utf-8",
        )
        (self.vault / "Projects" / "Alpha.md").write_text(
            "# Alpha\n\nBack to [[Welcome]].\n",
            encoding="utf-8",
        )
        (self.vault / "Templates" / "Note.md").write_text(
            "# {{title}}\nCreated {{date}}\n",
            encoding="utf-8",
        )
        self.index = VaultIndex(self.vault)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_safe_path_rejects_traversal(self) -> None:
        with self.assertRaises(ValueError):
            self.index.safe_path("../outside.md")
        with self.assertRaises(ValueError):
            self.index.safe_path("Projects/../../etc/passwd")
        with self.assertRaises(ValueError):
            self.index.safe_path("")

    def test_tags_and_links_ignore_code(self) -> None:
        welcome = self.index.get_note("Welcome.md")
        self.assertIsNotNone(welcome)
        assert welcome is not None
        self.assertEqual(welcome["tags"], ["home", "pkm", "intro"])
        outgoing_targets = [o["target"] for o in welcome["outgoing"]]
        self.assertEqual(outgoing_targets, ["Projects/Alpha"])

    def test_backlinks_and_graph(self) -> None:
        alpha = self.index.get_note("Projects/Alpha.md")
        self.assertIsNotNone(alpha)
        assert alpha is not None
        self.assertEqual(len(alpha["backlinks"]), 1)
        self.assertEqual(alpha["backlinks"][0]["source"], "Welcome.md")

        local = self.index.graph(center="Projects/Alpha.md", depth=1)
        node_ids = {n["id"] for n in local["nodes"]}
        self.assertEqual(node_ids, {"Projects/Alpha.md", "Welcome.md"})

    def test_templates_listing(self) -> None:
        tpls = self.index.list_templates()
        self.assertEqual(len(tpls), 1)
        self.assertEqual(tpls[0]["title"], "Note")

    def test_rewrite_wikilinks_preserves_alias_and_code(self) -> None:
        (self.vault / "Beta.md").write_text("# Beta\n", encoding="utf-8")
        (self.vault / "Ref.md").write_text(
            "Link [[Beta|My Beta]] and [[Beta#Section]]. Keep `[[Beta]]`.\n",
            encoding="utf-8",
        )
        self.index.reindex()

        (self.vault / "Beta.md").rename(self.vault / "Gamma.md")
        updated = self.index.rewrite_wikilinks("Beta.md", "Gamma.md")
        self.assertEqual(updated, 1)

        content = (self.vault / "Ref.md").read_text(encoding="utf-8")
        self.assertIn("[[Gamma|My Beta]]", content)
        self.assertIn("[[Gamma#Section]]", content)
        self.assertIn("`[[Beta]]`", content)

    def test_incremental_upsert_and_remove(self) -> None:
        new_file = self.vault / "Daily" / "2026-12-31.md"
        new_file.write_text("# Today\nLinks to [[Welcome]] #journal\n", encoding="utf-8")
        self.index.upsert_note("Daily/2026-12-31.md")

        self.assertIn("Daily/2026-12-31.md", self.index.notes)
        self.assertIn("journal", self.index.tags)
        welcome = self.index.get_note("Welcome.md")
        assert welcome is not None
        self.assertTrue(any(b["source"] == "Daily/2026-12-31.md" for b in welcome["backlinks"]))

        new_file.unlink()
        self.index.remove_note("Daily/2026-12-31.md")
        self.assertNotIn("Daily/2026-12-31.md", self.index.notes)
        self.assertNotIn("journal", self.index.tags)

    def test_search_ranks_title_above_body(self) -> None:
        results = self.index.search("alpha")
        self.assertGreaterEqual(len(results), 2)
        self.assertEqual(results[0]["path"], "Projects/Alpha.md")


class AuthManagerTests(unittest.TestCase):
    def setUp(self) -> None:
        self._old_env = {
            k: os.environ.get(k)
            for k in ("AUTH_USERNAME", "AUTH_PASSWORD", "AUTH_SECRET")
        }
        os.environ["AUTH_USERNAME"] = "admin"
        os.environ["AUTH_PASSWORD"] = "s3cr3t!"
        os.environ["AUTH_SECRET"] = "test-secret-key"
        self.auth = AuthManager()

    def tearDown(self) -> None:
        for k, v in self._old_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    def test_credentials_verification(self) -> None:
        self.assertTrue(self.auth.enabled)
        self.assertTrue(self.auth.verify_credentials("admin", "s3cr3t!"))
        self.assertFalse(self.auth.verify_credentials("admin", "wrong"))
        self.assertFalse(self.auth.verify_credentials("other", "s3cr3t!"))

    def test_token_roundtrip_and_tamper_rejection(self) -> None:
        token, ttl = self.auth.create_token("admin", remember=False)
        self.assertGreater(ttl, 0)
        self.assertEqual(self.auth.verify_token(token), "admin")
        self.assertIsNone(self.auth.verify_token(token + "x"))
        self.assertIsNone(self.auth.verify_token("invalid.token"))
        self.assertIsNone(self.auth.verify_token(None))


if __name__ == "__main__":
    unittest.main()
