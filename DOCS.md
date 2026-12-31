# Home Assistant Add-on: Rhyolite

Lightweight, self-hosted, browser-based Markdown knowledge base designed as a plain-file sibling to Obsidian.

## Setup

1. Install and start the **Rhyolite** add-on.
2. Click **Open Web UI** (routes directly to `http://<HA-HOST>:8090/`, no Ingress).
3. On first launch, create your admin account directly in the web UI.
4. By default, vaults live inside `/share/rhyolite` (accessible via Samba, Syncthing, or SSH on Home Assistant OS). If the folder is empty on first boot, Rhyolite automatically seeds a `Sample` vault.

### Using Existing Obsidian Vaults

Place each vault as a subfolder inside `/share/rhyolite` (for example `/share/rhyolite/Personal` and `/share/rhyolite/Work`). Rhyolite discovers them automatically in the sidebar vault switcher.

## Configuration

| Option | Default | Description |
| :--- | :--- | :--- |
| `vaults_dir` | `/share/rhyolite` | Parent directory for vault discovery |
| `auth_cookie_secure` | `false` | Set `true` when behind HTTPS |

## Security Note

Accounts are managed inside the app (stored as `scrypt`-hashed credentials in `/data/auth.json`), not in the add-on configuration.

If you expose Rhyolite outside your trusted LAN (via Nginx Proxy Manager, Cloudflare Tunnel, etc.):
1. Ensure sign-in is enabled in **Settings > Security**.
2. Keep **Allow new user registration** disabled after creating the accounts you need.
3. Set `auth_cookie_secure: true` for HTTPS.
