import base64
import io

import numpy as np
import pytest
from httpx import AsyncClient
from PIL import Image, ImageDraw

from app.ai.severity import compute_severity
from app.models.enums import IssueCategory, IssuePriority
from app.models.user import User


def make_realistic_pothole_png(width: int = 320, height: int = 240) -> bytes:
    """Create a textured asphalt image with a dark high-contrast pothole region."""
    rng = np.random.default_rng(42)
    # Textured gray asphalt road
    asphalt = rng.integers(125, 165, size=(height, width, 3), dtype=np.uint8)
    img = Image.fromarray(asphalt, mode="RGB")
    draw = ImageDraw.Draw(img)
    # Irregular dark pothole depression with bright/rough rim contrast
    draw.ellipse((95, 75, 225, 165), fill=(25, 25, 28), outline=(210, 210, 210), width=3)
    draw.ellipse((115, 95, 200, 145), fill=(15, 15, 18))

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_severity_scoring_breakdown_and_priority_tiers() -> None:
    low_case = compute_severity(
        category=IssueCategory.OTHER,
        max_confidence=0.1,
        total_area_ratio=0.01,
        nearby_count=0,
    )
    assert low_case.priority == IssuePriority.LOW
    assert 30.0 <= low_case.total_score < 35.0

    critical_case = compute_severity(
        category=IssueCategory.WATER_LEAK,
        max_confidence=0.95,
        total_area_ratio=0.4,
        nearby_count=3,
    )
    assert critical_case.priority == IssuePriority.CRITICAL
    assert critical_case.total_score >= 85.0


@pytest.mark.asyncio
async def test_ai_analyze_preview_and_auto_classification_workflow(
    client: AsyncClient, seed_users: dict[str, tuple[User, dict[str, str]]]
) -> None:
    _, citizen_headers = seed_users["citizen"]
    pothole_bytes = make_realistic_pothole_png()

    # 1. Stateless AI preview detects surface defect and returns annotated PNG
    preview_resp = await client.post(
        "/api/v1/ai/analyze-preview",
        data={"latitude": "12.9716", "longitude": "77.5946"},
        files={"image": ("road_pothole.png", pothole_bytes, "image/png")},
        headers=citizen_headers,
    )
    assert preview_resp.status_code == 200
    preview = preview_resp.json()
    assert preview["predicted_category"] == "pothole"
    assert preview["resolved_category"] == "pothole"
    assert preview["severity_score"] >= 58.0
    assert preview["confidence"] is not None and preview["confidence"] > 0.3
    assert preview["annotated_image_base64"]
    decoded_annotated = base64.b64decode(preview["annotated_image_base64"])
    assert decoded_annotated.startswith(b"\x89PNG")

    # 2. Submitting with category="other" auto-classifies as pothole and stores AI_ANNOTATED media
    create_resp = await client.post(
        "/api/v1/issues",
        data={
            "title": "Road crater near junction",
            "description": "Auto-classified pothole report",
            "category": "other",
            "latitude": "12.9716",
            "longitude": "77.5946",
        },
        files={"image": ("road_pothole.png", pothole_bytes, "image/png")},
        headers=citizen_headers,
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["category"] == "pothole"
    assert created["ai_confidence"] is not None
    media_types = {m["media_type"] for m in created["media"]}
    assert media_types == {"report_original", "ai_annotated"}

    # 3. Previewing the same image nearby flags potential_duplicate_id
    dup_preview = await client.post(
        "/api/v1/ai/analyze-preview",
        data={"latitude": "12.97165", "longitude": "77.59465", "category": "pothole"},
        files={"image": ("road_pothole_dup.png", pothole_bytes, "image/png")},
        headers=citizen_headers,
    )
    assert dup_preview.status_code == 200
    assert dup_preview.json()["potential_duplicate_id"] == created["id"]

