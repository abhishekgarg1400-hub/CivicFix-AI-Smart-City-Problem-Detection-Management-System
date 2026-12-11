import pytest
from httpx import AsyncClient

from app.models.user import User
from tests.conftest import make_test_png_bytes


@pytest.mark.asyncio
async def test_create_issue_spatial_search_and_duplicate_detection(
    client: AsyncClient, seed_users: dict[str, tuple[User, dict[str, str]]]
) -> None:
    _, citizen_headers = seed_users["citizen"]
    _, admin_headers = seed_users["admin"]

    png_bytes = make_test_png_bytes(color=(180, 40, 40))

    # Corrupt upload is rejected with 400
    bad_upload = await client.post(
        "/api/v1/issues",
        data={
            "title": "Deep pothole on MG Road",
            "description": "Large pothole near intersection",
            "category": "pothole",
            "latitude": "12.9716",
            "longitude": "77.5946",
        },
        files={"image": ("broken.png", b"not-an-image", "image/png")},
        headers=citizen_headers,
    )
    assert bad_upload.status_code == 400

    # Valid report creation
    create_resp = await client.post(
        "/api/v1/issues",
        data={
            "title": "Deep pothole on MG Road",
            "description": "Large pothole near Metro gate",
            "category": "pothole",
            "latitude": "12.9716",
            "longitude": "77.5946",
            "address": "MG Road, Bengaluru",
            "ward": "Ward 110",
        },
        files={"image": ("pothole.png", png_bytes, "image/png")},
        headers=citizen_headers,
    )
    assert create_resp.status_code == 201
    issue1 = create_resp.json()
    assert issue1["status"] == "reported"
    assert issue1["category"] == "pothole"
    assert issue1["severity_score"] >= 60.0
    assert len(issue1["media"]) == 1
    assert len(issue1["status_history"]) == 1

    # Distant issue (~15 km away)
    far_resp = await client.post(
        "/api/v1/issues",
        data={
            "title": "Garbage dump in Whitefield",
            "category": "garbage_dump",
            "latitude": "12.9698",
            "longitude": "77.7500",
        },
        headers=citizen_headers,
    )
    assert far_resp.status_code == 201

    # Geospatial radius search returns only the nearby issue
    near_list = await client.get(
        "/api/v1/issues?lat=12.9717&lon=77.5947&radius_m=200",
        headers=citizen_headers,
    )
    assert near_list.status_code == 200
    assert near_list.json()["total"] == 1
    assert near_list.json()["items"][0]["id"] == issue1["id"]

    # Near-identical image within 50m triggers automatic duplicate linkage
    dup_resp = await client.post(
        "/api/v1/issues",
        data={
            "title": "Another report of same pothole",
            "category": "pothole",
            "latitude": "12.97165",
            "longitude": "77.59465",
        },
        files={"image": ("pothole_dup.png", png_bytes, "image/png")},
        headers=citizen_headers,
    )
    assert dup_resp.status_code == 201
    dup_issue = dup_resp.json()
    assert dup_issue["status"] == "duplicate"
    assert dup_issue["duplicate_of_id"] == issue1["id"]

    # Admin triage updates priority & status
    triage_resp = await client.patch(
        f"/api/v1/issues/{issue1['id']}/triage",
        json={"priority": "critical", "status": "triaged", "comment": "Verified high-traffic zone"},
        headers=admin_headers,
    )
    assert triage_resp.status_code == 200
    assert triage_resp.json()["priority"] == "critical"
    assert triage_resp.json()["status"] == "triaged"
    assert len(triage_resp.json()["status_history"]) == 2

    # Citizen confirmation/upvote & comment
    confirm_resp = await client.post(
        f"/api/v1/issues/{issue1['id']}/confirm",
        headers=citizen_headers,
    )
    assert confirm_resp.status_code == 200
    assert confirm_resp.json()["confirmations_count"] == 1
    assert confirm_resp.json()["confirmed_by_me"] is True

    comment_resp = await client.post(
        f"/api/v1/issues/{issue1['id']}/comments",
        json={"body": "Cars are swerving into the opposite lane here."},
        headers=citizen_headers,
    )
    assert comment_resp.status_code == 201
    assert comment_resp.json()["author_name"] == "Citizen One"

    detail_resp = await client.get(f"/api/v1/issues/{issue1['id']}", headers=citizen_headers)
    assert detail_resp.status_code == 200
    assert detail_resp.json()["confirmations_count"] == 1
    assert len(detail_resp.json()["comments"]) == 1

    # Keyword search matches address/title/ward
    q_resp = await client.get("/api/v1/issues?q=Whitefield", headers=citizen_headers)
    assert q_resp.status_code == 200
    assert q_resp.json()["total"] == 1
    assert q_resp.json()["items"][0]["title"] == "Garbage dump in Whitefield"

