---
tags:
  - tour
  - security
  - settings
---

# Multi-User & Security

Rhyolite is built to be simple on a trusted home network and safe when exposed over HTTPS (for example via Cloudflare Tunnel).

## Open Settings > Security (`Ctrl+,`)

- **Require sign-in:** Turn login on or off anytime (turning it off asks for your current password).
- **Allow new user registration:** Blocked by default so strangers cannot sign up. Turn it on briefly when inviting household members or teammates.
- **Users & vault folders:** Create **Admin** or **Member** accounts. Each member automatically gets an isolated subfolder inside your vaults directory so they only see their own notes.
- **Update my account:** Change your username or password anytime.

> [!IMPORTANT] Exposing Over HTTPS
> When running Rhyolite behind HTTPS or a reverse proxy, set `AUTH_COOKIE_SECURE=true` so session cookies are only sent over encrypted connections.

## Read-Only Mode

Set `READ_ONLY=true` to lock down editing, uploads, deletions, vault switching, and reindexing while keeping browsing and search available.

Back to [[Welcome]] or check [[Keyboard Shortcuts]].
