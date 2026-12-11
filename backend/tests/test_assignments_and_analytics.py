import pytest
from httpx import AsyncClient

from app.models.user import User
from tests.conftest import make_test_png_bytes


@pytest.mark.asyncio
async def test_end_to_end_assignment_resolution_notifications_and_analytics(
    client: AsyncClient, seed_users: dict[str, tuple[User, dict[str, str]]]
) -> None:
    _, citizen_headers = seed_users["citizen"]
    _, admin_headers = seed_users["admin"]
    worker1, worker1_headers = seed_users["worker1"]
    _, worker2_headers = seed_users["worker2"]

    # 1. Citizen reports a pothole
    issue_resp = await client.post(
        "/api/v1/issues",
        data={
            "title": "Water leak near school gate",
            "description": "Main pipe leaking onto road",
            "category": "water_leak",
            "latitude": "12.9352",
            "longitude": "77.6245",
        },
        files={"image": ("leak.png", make_test_png_bytes((20, 120, 220)), "image/png")},
        headers=citizen_headers,
    )
    assert issue_resp.status_code == 201
    issue_id = issue_resp.json()["id"]

    # 2. Admin assigns worker1
    assign_resp = await client.post(
        "/api/v1/assignments",
        json={"issue_id": issue_id, "worker_id": str(worker1.id), "notes": "Urgent shutoff needed"},
        headers=admin_headers,
    )
    assert assign_resp.status_code == 201
    assignment_id = assign_resp.json()["id"]

    # Worker1 sees it in /assignments/mine with nested issue details
    mine_resp = await client.get("/api/v1/assignments/mine", headers=worker1_headers)
    assert mine_resp.status_code == 200
    assert len(mine_resp.json()) == 1
    assert mine_resp.json()[0]["id"] == assignment_id
    assert mine_resp.json()[0]["issue"]["title"] == "Water leak near school gate"

    # Worker2 cannot update Worker1's assignment
    forbidden_update = await client.patch(
        f"/api/v1/assignments/{assignment_id}/status",
        data={"status": "in_progress"},
        headers=worker2_headers,
    )
    assert forbidden_update.status_code == 403

    # 3. Worker1 marks in_progress
    prog_resp = await client.patch(
        f"/api/v1/assignments/{assignment_id}/status",
        data={"status": "in_progress", "resolution_notes": "Crew arrived on site"},
        headers=worker1_headers,
    )
    assert prog_resp.status_code == 200
    assert prog_resp.json()["started_at"] is not None

    # 4. Worker1 resolves with proof image
    res_resp = await client.patch(
        f"/api/v1/assignments/{assignment_id}/status",
        data={"status": "resolved", "resolution_notes": "Replaced broken valve and sealed road"},
        files={"proof_image": ("fixed.png", make_test_png_bytes((30, 180, 90)), "image/png")},
        headers=worker1_headers,
    )
    assert res_resp.status_code == 200
    assert res_resp.json()["completed_at"] is not None
    assert res_resp.json()["is_active"] is False

    # Inactive assignment cannot be updated again
    reupdate_resp = await client.patch(
        f"/api/v1/assignments/{assignment_id}/status",
        data={"status": "in_progress"},
        headers=worker1_headers,
    )
    assert reupdate_resp.status_code == 400

    # Resolved issue cannot be assigned again
    reassign_resolved = await client.post(
        "/api/v1/assignments",
        json={"issue_id": issue_id, "worker_id": str(worker1.id)},
        headers=admin_headers,
    )
    assert reassign_resolved.status_code == 400

    # Verify issue is resolved with both original & resolution proof media
    final_issue = await client.get(f"/api/v1/issues/{issue_id}", headers=citizen_headers)
    assert final_issue.status_code == 200
    issue_data = final_issue.json()
    assert issue_data["status"] == "resolved"
    assert issue_data["resolved_at"] is not None
    media_types = {m["media_type"] for m in issue_data["media"]}
    assert media_types == {"report_original", "resolution_proof"}

    # 5. Citizen received notifications (report received, assigned, in_progress, resolved)
    notif_resp = await client.get("/api/v1/notifications", headers=citizen_headers)
    assert notif_resp.status_code == 200
    notif_body = notif_resp.json()
    assert notif_body["unread_count"] == 4
    titles = [n["title"] for n in notif_body["items"]]
    assert "Issue Resolved" in titles

    first_notif_id = notif_body["items"][0]["id"]
    mark_one = await client.patch(
        f"/api/v1/notifications/{first_notif_id}/read", headers=citizen_headers
    )
    assert mark_one.status_code == 200
    assert mark_one.json()["is_read"] is True

    mark_all = await client.post("/api/v1/notifications/read-all", headers=citizen_headers)
    assert mark_all.status_code == 200
    assert mark_all.json()["marked_read"] == 3

    # 6. Analytics summary (forbidden for citizen, available to admin)
    forbidden_analytics = await client.get("/api/v1/analytics/summary", headers=citizen_headers)
    assert forbidden_analytics.status_code == 403
    analytics = await client.get("/api/v1/analytics/summary", headers=admin_headers)
    assert analytics.status_code == 200
    summary = analytics.json()
    assert summary["total_issues"] == 1
    assert summary["resolved_issues"] == 1
    assert summary["open_issues"] == 0
    assert summary["avg_resolution_hours"] is not None

