#!/usr/bin/env bash
set -euo pipefail

# ============================================================================
# Rhyolite Entry Script (Home Assistant OS add-on + standalone Docker)
# ============================================================================

log_info() {
    echo "[INFO]  $*" >&2
}

CONFIG_PATH="/data/options.json"

if [ -f "${CONFIG_PATH}" ]; then
    log_info "Loading Home Assistant options from ${CONFIG_PATH}"
    eval "$(python3 - "${CONFIG_PATH}" << 'EOF'
import json, shlex, sys

with open(sys.argv[1], encoding="utf-8") as f:
    opts = json.load(f)

mapping = {
    "vaults_dir": "VAULTS_DIR",
    "auth_cookie_secure": "AUTH_COOKIE_SECURE",
}

for key, env_name in mapping.items():
    val = opts.get(key)
    if val is None or val == "":
        continue
    if isinstance(val, bool):
        val = str(val).lower()
    print(f"export {env_name}={shlex.quote(str(val))}")
EOF
    )"
fi

# Persist a generated signing secret across restarts/rebuilds (HAOS + Docker)
if [ -z "${AUTH_SECRET:-}" ]; then
    SECRET_FILE="${AUTH_SECRET_FILE:-/data/auth_secret}"
    mkdir -p "$(dirname "${SECRET_FILE}")"
    if [ -f "${SECRET_FILE}" ]; then
        AUTH_SECRET="$(cat "${SECRET_FILE}")"
        export AUTH_SECRET
    else
        AUTH_SECRET="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
        printf '%s' "${AUTH_SECRET}" > "${SECRET_FILE}"
        chmod 600 "${SECRET_FILE}"
        export AUTH_SECRET
    fi
fi

# Ensure target vault directory exists and seed sample vault on first boot
if [ -n "${VAULTS_DIR:-}" ]; then
    mkdir -p "${VAULTS_DIR}"
    if [ -z "$(find "${VAULTS_DIR}" -mindepth 1 -maxdepth 1 -type d ! -name '.*' 2>/dev/null)" ]; then
        if [ -d "/app/sample_vault" ]; then
            cp -r /app/sample_vault "${VAULTS_DIR}/Sample"
            log_info "Seeded sample vault at ${VAULTS_DIR}/Sample"
        else
            mkdir -p "${VAULTS_DIR}/Default"
            if [ ! -f "${VAULTS_DIR}/Default/Welcome.md" ]; then
                cat > "${VAULTS_DIR}/Default/Welcome.md" << 'EOF'
# Welcome to Rhyolite

Your self-hosted Markdown vault is ready.

- Create notes with **Ctrl+K** or the sidebar toolbar.
- Use `[[wikilinks]]`, `#tags`, and `- [ ]` tasks.
- Switch or create additional vaults from the dropdown at the bottom of the sidebar.
EOF
            fi
        fi
    fi
    log_info "Starting Rhyolite in multi-vault mode (${VAULTS_DIR})"
else
    export VAULT_DIR="${VAULT_DIR:-/data/vault}"
    mkdir -p "${VAULT_DIR}"
    log_info "Starting Rhyolite in single-vault mode (${VAULT_DIR})"
fi

export STATIC_DIR="${STATIC_DIR:-/app/static}"

exec uvicorn app.main:app --host 0.0.0.0 --port 8090
