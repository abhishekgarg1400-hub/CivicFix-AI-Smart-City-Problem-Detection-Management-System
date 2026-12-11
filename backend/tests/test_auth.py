import pytest
from httpx import AsyncClient

from app.models.user import User


@pytest.mark.asyncio
async def test_health_check(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["database"]["connected"] is True


@pytest.mark.asyncio
async def test_register_login_refresh_and_me(client: AsyncClient) -> None:
    reg_resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "newcitizen@example.com",
            "password": "Password123!",
            "full_name": "Asha Verma",
        },
    )
    assert reg_resp.status_code == 201
    tokens = reg_resp.json()
    assert tokens["user"]["role"] == "citizen"
    assert tokens["access_token"]
    assert tokens["refresh_token"]

    # Duplicate email returns 409
    dup_resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "newcitizen@example.com",
            "password": "Password123!",
            "full_name": "Asha Verma",
        },
    )
    assert dup_resp.status_code == 409

    # Self-registration as admin is forbidden
    esc_resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "hacker@example.com",
            "password": "Password123!",
            "full_name": "Bad Actor",
            "role": "admin",
        },
    )
    assert esc_resp.status_code == 403

    # Wrong password returns 401
    bad_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "newcitizen@example.com", "password": "wrong"},
    )
    assert bad_login.status_code == 401

    # Valid login + /auth/me + refresh
    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "newcitizen@example.com", "password": "Password123!"},
    )
    assert login_resp.status_code == 200
    access = login_resp.json()["access_token"]
    refresh = login_resp.json()["refresh_token"]

    me_resp = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {access}"})
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "newcitizen@example.com"

    ref_resp = await client.post("/api/v1/auth/refresh", json={"refresh_token": refresh})
    assert ref_resp.status_code == 200
    assert ref_resp.json()["access_token"]


@pytest.mark.asyncio
async def test_admin_user_provisioning_and_rbac(
    client: AsyncClient, seed_users: dict[str, tuple[User, dict[str, str]]]
) -> None:
    _, citizen_headers = seed_users["citizen"]
    _, admin_headers = seed_users["admin"]

    # Citizen cannot provision elevated users or list workers
    resp_forbidden = await client.post(
        "/api/v1/auth/users",
        json={
            "email": "fw@example.com",
            "password": "Password123!",
            "full_name": "Field Crew",
            "role": "field_worker",
        },
        headers=citizen_headers,
    )
    assert resp_forbidden.status_code == 403

    # Admin can provision a field worker and list workers
    resp_create = await client.post(
        "/api/v1/auth/users",
        json={
            "email": "fw@example.com",
            "password": "Password123!",
            "full_name": "Field Crew",
            "role": "field_worker",
        },
        headers=admin_headers,
    )
    assert resp_create.status_code == 201
    assert resp_create.json()["role"] == "field_worker"

    workers_resp = await client.get("/api/v1/auth/workers", headers=admin_headers)
    assert workers_resp.status_code == 200
    assert len(workers_resp.json()) >= 3

