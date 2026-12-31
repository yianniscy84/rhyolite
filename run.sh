#!/usr/bin/env bash
set -euo pipefail

# Persist a generated signing secret across restarts/rebuilds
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

# Ensure target vault directory exists
if [ -n "${VAULTS_DIR:-}" ]; then
    mkdir -p "${VAULTS_DIR}"
    echo "[INFO]  Starting Rhyolite in multi-vault mode (${VAULTS_DIR})" >&2
else
    export VAULT_DIR="${VAULT_DIR:-/data/vault}"
    mkdir -p "${VAULT_DIR}"
    echo "[INFO]  Starting Rhyolite in single-vault mode (${VAULT_DIR})" >&2
fi

export STATIC_DIR="${STATIC_DIR:-/app/static}"

exec uvicorn app.main:app --host 0.0.0.0 --port 8090
