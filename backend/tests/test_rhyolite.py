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

    def test_signature_changes_on_external_disk_changes(self) -> None:
        before = self.index.signature()
        self.assertEqual(before, self.index.signature())

        # Note created on disk outside the app, then picked up by a reindex.
        (self.vault / "Projects" / "External.md").write_text(
            "# External\n\nCreated outside Rhyolite.\n", encoding="utf-8"
        )
        self.index.reindex()
        after_create = self.index.signature()
        self.assertNotEqual(before, after_create)
        self.assertEqual(after_create[0], before[0] + 1)

        # Note moved on disk: path changes must also move the signature.
        (self.vault / "Projects" / "External.md").rename(self.vault / "Daily" / "External.md")
        self.index.reindex()
        after_move = self.index.signature()
        self.assertNotEqual(after_create, after_move)
        self.assertEqual(after_move[0], after_create[0])
        self.assertTrue(any(n["path"] == "Daily/External.md" for n in self.index.list_notes()))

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

    def test_aliases_resolve_links_and_are_listed(self) -> None:
        (self.vault / "Projects" / "AliasNote.md").write_text(
            "---\naliases:\n- Alias One\n- Second Name\n---\n# Alias Note\n",
            encoding="utf-8",
        )
        (self.vault / "RefAlias.md").write_text(
            "See [[Alias One]] and [[Second Name|Second]].\n", encoding="utf-8"
        )
        self.index.reindex()

        summaries = {n["path"]: n for n in self.index.list_notes()}
        self.assertEqual(
            summaries["Projects/AliasNote.md"]["aliases"], ["Alias One", "Second Name"]
        )
        detail = self.index.get_note("Projects/AliasNote.md")
        self.assertIsNotNone(detail)
        assert detail is not None
        self.assertEqual(detail["aliases"], ["Alias One", "Second Name"])
        self.assertEqual(self.index.resolve_link("Alias One"), "Projects/AliasNote.md")
        self.assertEqual(self.index.resolve_link("Second Name"), "Projects/AliasNote.md")
        self.assertEqual(len(detail["backlinks"]), 1)
        self.assertEqual(detail["backlinks"][0]["source"], "RefAlias.md")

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

    def test_move_path_and_external_changes_without_full_reindex(self) -> None:
        (self.vault / "Folder").mkdir()
        (self.vault / "Folder" / "Inner.md").write_text("# Inner\n", encoding="utf-8")
        (self.vault / "Ref.md").write_text("Link [[Inner]]\n", encoding="utf-8")
        self.index.reindex()

        (self.vault / "Folder").rename(self.vault / "Moved")
        self.index.move_path("Folder", "Moved")
        self.assertIn("Moved/Inner.md", self.index.notes)
        self.assertNotIn("Folder/Inner.md", self.index.notes)
        self.assertEqual(self.index.notes["Moved/Inner.md"].folder, "Moved")

        (self.vault / "Note.md").write_text("# Note\n", encoding="utf-8")
        self.index.upsert_note("Note.md")
        (self.vault / "Note.md").rename(self.vault / "Moved" / "Note2.md")
        self.index.move_path("Note.md", "Moved/Note2.md")
        self.assertNotIn("Note.md", self.index.notes)
        self.assertEqual(self.index.notes["Moved/Note2.md"].title, "Note2")
        self.assertEqual(self.index.notes["Moved/Note2.md"].folder, "Moved")

        (self.vault / "New.md").write_text("# New\n", encoding="utf-8")
        self.index.apply_external_changes({"New.md"}, set())
        self.assertIn("New.md", self.index.notes)
        (self.vault / "New.md").unlink()
        self.index.apply_external_changes(set(), {"New.md"})
        self.assertNotIn("New.md", self.index.notes)

    def test_folder_move_rewrites_folder_wikilinks_and_tree_without_reindex(self) -> None:
        old_dir = self.vault / "OldFolder"
        old_dir.mkdir()
        (old_dir / "Inner.md").write_text("# Inner\nSee [[OldFolder/Other|Other]].\n", encoding="utf-8")
        (old_dir / "Other.md").write_text("# Other\n", encoding="utf-8")
        (self.vault / "Ref.md").write_text(
            "# Ref\n[[OldFolder/Inner#Head|Alias]] and `[[OldFolder/Inner]]`\n",
            encoding="utf-8",
        )
        self.index.reindex()

        updated = self.index.rewrite_wikilinks_for_folder("OldFolder", "NewFolder")
        old_dir.rename(self.vault / "NewFolder")
        self.index.move_path("OldFolder", "NewFolder")

        self.assertEqual(updated, 2)
        ref = (self.vault / "Ref.md").read_text(encoding="utf-8")
        self.assertIn("[[NewFolder/Inner#Head|Alias]]", ref)
        self.assertIn("`[[OldFolder/Inner]]`", ref)
        inner = (self.vault / "NewFolder" / "Inner.md").read_text(encoding="utf-8")
        self.assertIn("[[NewFolder/Other|Other]]", inner)
        self.assertIn("NewFolder/Inner.md", self.index.notes)

        self.index.add_folder("Fresh/Nested")
        tree = self.index.build_tree()
        fresh = next(n for n in tree if n["path"] == "Fresh")
        self.assertEqual(fresh["children"][0]["path"], "Fresh/Nested")

        self.index.remove_path("NewFolder")
        self.assertFalse(any(p.startswith("NewFolder/") for p in self.index.notes))
        self.assertNotIn("NewFolder", self.index.by_path_no_ext)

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

    def test_search_inline_filters(self) -> None:
        by_tag = self.index.search("tag:#intro")
        self.assertEqual([r["path"] for r in by_tag], ["Welcome.md"])

        by_path = self.index.search("path:Projects/")
        self.assertEqual([r["path"] for r in by_path], ["Projects/Alpha.md"])

        (self.vault / "Todo.md").write_text("# Todo\n\n- [ ] Do thing\n", encoding="utf-8")
        self.index.upsert_note("Todo.md")
        by_task = self.index.search("has:task")
        self.assertEqual([r["path"] for r in by_task], ["Todo.md"])


class AuthManagerTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.auth_file = Path(self._tmp.name) / "auth.json"
        self._old_secret = os.environ.get("AUTH_SECRET")
        os.environ["AUTH_SECRET"] = "test-secret-key"
        self.auth = AuthManager(auth_file=self.auth_file)

    def tearDown(self) -> None:
        if self._old_secret is None:
            os.environ.pop("AUTH_SECRET", None)
        else:
            os.environ["AUTH_SECRET"] = self._old_secret
        self._tmp.cleanup()

    def test_register_and_verify_credentials(self) -> None:
        self.assertTrue(self.auth.needs_setup)
        self.assertFalse(self.auth.enabled)
        self.auth.register_first_admin("admin", "s3cr3t!")
        self.assertFalse(self.auth.needs_setup)
        self.assertTrue(self.auth.enabled)
        self.assertTrue(self.auth.verify_credentials("admin", "s3cr3t!"))
        self.assertFalse(self.auth.verify_credentials("admin", "wrong"))
        self.assertFalse(self.auth.verify_credentials("other", "s3cr3t!"))
        self.assertEqual(self.auth.get_role("admin"), "admin")
        self.assertEqual(self.auth.get_vault_dir("admin"), "")

    def test_token_roundtrip_and_tamper_rejection(self) -> None:
        self.auth.register_first_admin("admin", "s3cr3t!")
        token, ttl = self.auth.create_token("admin", remember=False)
        self.assertGreater(ttl, 0)
        self.assertEqual(self.auth.verify_token(token), "admin")
        self.assertIsNone(self.auth.verify_token(token + "x"))
        self.assertIsNone(self.auth.verify_token("invalid.token"))
        self.assertIsNone(self.auth.verify_token(None))

    def test_token_revocation(self) -> None:
        self.auth.register_first_admin("admin", "s3cr3t!")
        token, _ = self.auth.create_token("admin", remember=False)
        self.assertEqual(self.auth.verify_token(token), "admin")
        self.auth.revoke_token(token)
        self.assertIsNone(self.auth.verify_token(token))

    def test_multi_user_and_vault_dirs(self) -> None:
        self.auth.register_first_admin("alice", "alice-pass")
        bob = self.auth.add_user("bob", "bob-pass", role="member")
        self.assertEqual(bob["vault_dir"], "")
        self.assertEqual(self.auth.get_vault_dir("bob"), "")
        self.assertEqual(self.auth.get_role("bob"), "member")
        self.assertTrue(self.auth.verify_credentials("bob", "bob-pass"))
        # Cannot delete last admin
        with self.assertRaises(ValueError):
            self.auth.delete_user("alice")
        self.auth.delete_user("bob")
        self.assertEqual(len(self.auth.list_users()), 1)

    def test_disable_and_reenable_auth(self) -> None:
        self.auth.register_first_admin("admin", "s3cr3t!")
        self.auth.set_enabled(False)
        self.assertFalse(self.auth.enabled)
        self.assertFalse(self.auth.needs_setup)
        self.auth.set_enabled(True)
        self.assertTrue(self.auth.enabled)

    def test_scrypt_password_hash(self) -> None:
        encoded = hash_password("my-strong-pass")
        self.assertTrue(encoded.startswith("scrypt$"))
        self.auth.register_first_admin("admin", "my-strong-pass")
        self.assertTrue(self.auth.verify_credentials("admin", "my-strong-pass"))
        self.assertFalse(self.auth.verify_credentials("admin", "wrong"))

    def test_corrupt_store_fails_closed_and_backs_up(self) -> None:
        self.auth_file.write_text("{ broken", encoding="utf-8")
        auth = AuthManager(auth_file=self.auth_file)

        self.assertTrue(auth.store_corrupt)
        self.assertTrue(auth.enabled)
        self.assertFalse(auth.needs_setup)
        self.assertFalse(auth.has_account)
        backups = list(self.auth_file.parent.glob("auth.json.corrupt-*"))
        self.assertEqual(len(backups), 1)
        self.assertEqual(backups[0].read_text(encoding="utf-8"), "{ broken")
        with self.assertRaises(PermissionError):
            auth.register_first_admin("admin", "s3cr3t!")
        self.assertEqual(self.auth_file.read_text(encoding="utf-8"), "{ broken")

    def test_password_change_revokes_other_sessions(self) -> None:
        self.auth.register_first_admin("admin", "old-admin-pass")
        self.auth.add_user("bob", "old-bob-pass", role="member")
        admin_token, _ = self.auth.create_token("admin")
        bob_token_a, _ = self.auth.create_token("bob")
        bob_token_b, _ = self.auth.create_token("bob")
        self.assertEqual(self.auth.verify_token(bob_token_a), "bob")

        # Admin resets bob's password: all of bob's old tokens stop working.
        self.auth.admin_update_user("bob", new_password="new-bob-pass")
        self.assertIsNone(self.auth.verify_token(bob_token_a))
        self.assertIsNone(self.auth.verify_token(bob_token_b))
        self.assertEqual(self.auth.verify_token(admin_token), "admin")
        new_bob_token, _ = self.auth.create_token("bob")
        self.assertEqual(self.auth.verify_token(new_bob_token), "bob")

        # Credential version is persisted across a reload.
        reloaded = AuthManager(auth_file=self.auth_file)
        self.assertIsNone(reloaded.verify_token(bob_token_b))
        self.assertEqual(reloaded.verify_token(new_bob_token), "bob")

        # Changing your own password also revokes your older tokens.
        self.auth.update_user_credentials("admin", new_password="new-admin-pass")
        self.assertIsNone(self.auth.verify_token(admin_token))
        fresh_admin_token, _ = self.auth.create_token("admin")
        self.assertEqual(self.auth.verify_token(fresh_admin_token), "admin")

    def test_login_rate_limiter(self) -> None:
        limiter = LoginRateLimiter(max_attempts=3, window_seconds=60)
        for _ in range(3):
            limited, _ = limiter.is_limited("1.2.3.4")
            self.assertFalse(limited)
            limiter.record_failure("1.2.3.4")
        limited, retry_after = limiter.is_limited("1.2.3.4")
        self.assertTrue(limited)
        self.assertGreater(retry_after, 0)
        other_limited, _ = limiter.is_limited("5.6.7.8")
        self.assertFalse(other_limited)
        limiter.reset("1.2.3.4")
        self.assertFalse(limiter.is_limited("1.2.3.4")[0])


if __name__ == "__main__":
    unittest.main()
