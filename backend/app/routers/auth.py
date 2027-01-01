"""Authentication, session, and multi-user management routes."""

from __future__ import annotations

import os
from typing import Any

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel

from app.auth import COOKIE_NAME

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginRequest(BaseModel):
    username: str
    password: str
    remember: bool = False


class RegisterRequest(BaseModel):
    username: str
    password: str
    remember: bool = True


class AuthSettingsRequest(BaseModel):
    enabled: bool | None = None
    allow_registration: bool | None = None
    current_password: str | None = None
    new_username: str | None = None
    new_password: str | None = None


class UserCreateRequest(BaseModel):
    username: str
    password: str
    role: str = "member"
    vault_dir: str | None = None


class UserUpdateRequest(BaseModel):
    role: str | None = None
    vault_dir: str | None = None
    new_password: str | None = None


class VaultAccessRuleRequest(BaseModel):
    default: str = "none"
    users: dict[str, str] = {}


def _require_admin(request: Request) -> None:
    from app import main as state

    if state.auth.enabled:
        user = state.auth.current_user(request)
        if not user or state.auth.get_role(user) != "admin":
            raise HTTPException(status_code=403, detail="Admin privileges required")


def _get_client_ip(request: Request) -> str:
    if os.environ.get("TRUST_CF_CONNECTING_IP", "").lower() in {"1", "true", "yes"}:
        cf_ip = request.headers.get("cf-connecting-ip", "").strip()
        if cf_ip:
            return cf_ip
    return request.client.host if request.client else "unknown"


@router.get("/status")
def auth_status(request: Request) -> dict[str, Any]:
    from app import main as state

    return state.auth.status_dict(request, read_only=state.READ_ONLY)


@router.post("/register")
def auth_register(body: RegisterRequest, request: Request, response: Response) -> dict[str, Any]:
    from app import main as state

    if state.READ_ONLY:
        raise HTTPException(status_code=403, detail="Vault is in read-only mode")
    if state.auth.needs_setup:
        try:
            user = state.auth.register_first_admin(body.username, body.password)
        except FileExistsError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    elif state.auth.allow_registration:
        client_ip = _get_client_ip(request)
        limited, retry_after = state.auth.limiter.is_limited(client_ip)
        if limited:
            raise HTTPException(
                status_code=429,
                detail="Too many attempts. Try again later.",
                headers={"Retry-After": str(retry_after)},
            )
        try:
            user = state.auth.register_member(body.username, body.password)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except FileExistsError as exc:
            state.auth.limiter.record_failure(client_ip)
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    else:
        raise HTTPException(status_code=403, detail="New user registration is disabled")
    state.auth.set_session_cookie(response, user["username"], remember=body.remember)
    return {"authenticated": True, "username": user["username"], "role": user["role"]}


@router.post("/login")
def auth_login(body: LoginRequest, request: Request, response: Response) -> dict[str, Any]:
    from app import main as state

    if state.auth.needs_setup:
        raise HTTPException(status_code=400, detail="Create an account first")
    if not state.auth.enabled:
        return {"authenticated": True, "username": None, "role": "admin"}
    client_ip = _get_client_ip(request)
    limited, retry_after = state.auth.limiter.is_limited(client_ip)
    if limited:
        raise HTTPException(
            status_code=429,
            detail="Too many failed login attempts. Try again later.",
            headers={"Retry-After": str(retry_after)},
        )
    if not state.auth.verify_credentials(body.username, body.password):
        state.auth.limiter.record_failure(client_ip)
        raise HTTPException(status_code=401, detail="Invalid username or password")
    state.auth.limiter.reset(client_ip)
    found = state.auth._find_user(body.username.strip())
    actual_user = found["username"] if found else body.username.strip()
    state.auth.set_session_cookie(response, actual_user, remember=body.remember)
    return {
        "authenticated": True,
        "username": actual_user,
        "role": state.auth.get_role(actual_user),
    }


@router.post("/logout")
def auth_logout(request: Request, response: Response) -> dict[str, Any]:
    from app import main as state

    state.auth.revoke_token(request.cookies.get(COOKIE_NAME))
    state.auth.clear_session_cookie(response)
    return {"authenticated": False}


@router.put("/settings")
def update_auth_settings(
    body: AuthSettingsRequest,
    request: Request,
    response: Response,
) -> dict[str, Any]:
    from app import main as state

    if state.auth.needs_setup:
        raise HTTPException(status_code=400, detail="Create an account first")

    current_user = state.auth.current_user(request)
    client_ip = _get_client_ip(request)

    def _verify_current_password() -> None:
        assert current_user is not None
        limited, retry_after = state.auth.limiter.is_limited(client_ip)
        if limited:
            raise HTTPException(
                status_code=429,
                detail="Too many failed attempts. Try again later.",
                headers={"Retry-After": str(retry_after)},
            )
        if not body.current_password or not state.auth.verify_credentials(
            current_user, body.current_password
        ):
            state.auth.limiter.record_failure(client_ip)
            raise HTTPException(status_code=401, detail="Current password is incorrect")
        state.auth.limiter.reset(client_ip)

    if body.new_username is not None or body.new_password is not None:
        if not state.auth.enabled or not current_user:
            raise HTTPException(
                status_code=400,
                detail="Sign in while authentication is enabled to change credentials",
            )
        _verify_current_password()
        try:
            updated = state.auth.update_user_credentials(
                current_user,
                new_username=body.new_username,
                new_password=body.new_password,
            )
        except FileExistsError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        state.auth.set_session_cookie(response, updated["username"], remember=True)
        current_user = updated["username"]

    if body.allow_registration is not None:
        _require_admin(request)
        state.auth.set_allow_registration(body.allow_registration)

    if body.enabled is not None:
        if state.auth.enabled:
            _require_admin(request)
            if not body.enabled:
                _verify_current_password()
        try:
            state.auth.set_enabled(body.enabled)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if not body.enabled:
            state.auth.revoke_token(request.cookies.get(COOKIE_NAME))
            state.auth.clear_session_cookie(response)

    status = state.auth.status_dict(request, read_only=state.READ_ONLY)
    if state.auth.enabled and current_user and body.enabled is not False:
        status["authenticated"] = True
        status["username"] = current_user
        status["role"] = state.auth.get_role(current_user)
    return status


@router.get("/users")
def list_auth_users(request: Request) -> dict[str, Any]:
    from app import main as state

    _require_admin(request)
    return {"users": state.auth.list_users()}


@router.post("/users")
def create_auth_user(body: UserCreateRequest, request: Request) -> dict[str, Any]:
    from app import main as state

    _require_admin(request)
    try:
        user = state.auth.add_user(
            body.username, body.password, role=body.role, vault_dir=body.vault_dir
        )
    except FileExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"user": user, "users": state.auth.list_users()}


@router.put("/users/{username}")
def update_auth_user(username: str, body: UserUpdateRequest, request: Request) -> dict[str, Any]:
    from app import main as state

    _require_admin(request)
    try:
        user = state.auth.admin_update_user(
            username,
            role=body.role,
            vault_dir=body.vault_dir,
            new_password=body.new_password,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"user": user, "users": state.auth.list_users()}


@router.delete("/users/{username}")
def delete_auth_user(username: str, request: Request) -> dict[str, Any]:
    from app import main as state

    _require_admin(request)
    try:
        state.auth.delete_user(username)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"users": state.auth.list_users()}


def _vault_permissions_payload(state: Any) -> dict[str, Any]:
    scope_dir = state.VAULTS_DIR
    vault_names = (
        [d.name for d in state._discover_vaults(scope_dir, include_hidden=True)]
        if scope_dir is not None
        else [state.VAULT_DIR.name]
    )
    existing_rules = state.auth.list_vault_access_rules()
    rules = {
        name: existing_rules.get(name, {"default": "none", "users": {}})
        for name in vault_names
    }
    members = [
        {"username": u["username"], "role": u["role"]}
        for u in state.auth.list_users()
        if u["role"] != "admin"
    ]
    return {
        "multi_vault": scope_dir is not None,
        "vaults": vault_names,
        "users": members,
        "rules": rules,
    }


@router.get("/vault-permissions")
def get_vault_permissions(request: Request) -> dict[str, Any]:
    from app import main as state

    _require_admin(request)
    return _vault_permissions_payload(state)


@router.put("/vault-permissions/{vault_name}")
def update_vault_permissions(
    vault_name: str,
    body: VaultAccessRuleRequest,
    request: Request,
) -> dict[str, Any]:
    from app import main as state

    _require_admin(request)
    if state.VAULTS_DIR is None:
        if vault_name != state.VAULT_DIR.name:
            raise HTTPException(status_code=404, detail="Vault not found")
    else:
        all_dirs = state._discover_vaults(state.VAULTS_DIR, include_hidden=True)
        if not any(d.name == vault_name for d in all_dirs):
            raise HTTPException(status_code=404, detail="Vault not found")
    try:
        state.auth.set_vault_access_rule(
            vault_name, default=body.default, users=body.users
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return _vault_permissions_payload(state)
