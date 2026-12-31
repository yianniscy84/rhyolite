"""Unit tests for Rhyolite VaultIndex and AuthManager."""

from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path

from app.auth import AuthManager, LoginRateLimiter, hash_password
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
        for bad in (
            "../outside.md",
            "Projects/../../etc/passwd",
            "",
            ".",
            "./",
            "Projects/..",
            ".rhyolite/settings.json",
            ".git/config",
            ".obsidian/app.json",
        ):
            with self.assertRaises(ValueError, msg=f"Should reject {bad!r}"):
                self.index.safe_path(bad)

    def test_find_attachment_rejects_escaping_symlink(self) -> None:
        outside = tempfile.NamedTemporaryFile(suffix=".txt", delete=False)
        try:
            outside.write(b"secret")
            outside.close()
            link_path = self.vault / "escape.txt"
            try:
                os.symlink(outside.name, link_path)
            except (OSError, NotImplementedError):
                self.skipTest("Symlinks not permitted in this environment")
            self.assertIsNone(self.index.find_attachment("escape.txt"))
        finally:
            if os.path.exists(outside.name):
                os.unlink(outside.name)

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

    def test_token_revocation(self) -> None:
        token, _ = self.auth.create_token("admin", remember=False)
        self.assertEqual(self.auth.verify_token(token), "admin")
        self.auth.revoke_token(token)
        self.assertIsNone(self.auth.verify_token(token))

    def test_scrypt_password_hash(self) -> None:
        encoded = hash_password("my-strong-pass")
        old_hash = os.environ.get("AUTH_PASSWORD_HASH")
        old_pass = os.environ.pop("AUTH_PASSWORD", None)
        os.environ["AUTH_PASSWORD_HASH"] = encoded
        try:
            hashed_auth = AuthManager()
            self.assertTrue(hashed_auth.enabled)
            self.assertTrue(hashed_auth.verify_credentials("admin", "my-strong-pass"))
            self.assertFalse(hashed_auth.verify_credentials("admin", "wrong"))
        finally:
            if old_hash is None:
                os.environ.pop("AUTH_PASSWORD_HASH", None)
            else:
                os.environ["AUTH_PASSWORD_HASH"] = old_hash
            if old_pass is not None:
                os.environ["AUTH_PASSWORD"] = old_pass

    def test_login_rate_limiter(self) -> None:
        limiter = LoginRateLimiter(max_attempts=3, window_seconds=60)
        for _ in range(3):
            limited, _ = limiter.is_limited("1.2.3.4")
            self.assertFalse(limited)
            limiter.record_failure("1.2.3.4")
        limited, retry_after = limiter.is_limited("1.2.3.4")
        self.assertTrue(limited)
        self.assertGreater(retry_after, 0)
        # Other IP unaffected
        other_limited, _ = limiter.is_limited("5.6.7.8")
        self.assertFalse(other_limited)
        limiter.reset("1.2.3.4")
        self.assertFalse(limiter.is_limited("1.2.3.4")[0])


if __name__ == "__main__":
    unittest.main()
