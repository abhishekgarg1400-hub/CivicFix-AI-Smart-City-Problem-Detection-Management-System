import asyncio
import io
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from sqlalchemy import func, select

from app.ai.pipeline import analyze_image_stage, finalize_ai_analysis
from app.core.config import settings
from app.core.database import Base, async_session_maker, engine
from app.core.security import hash_password
from app.models.assignment import Assignment
from app.models.engagement import IssueComment, IssueConfirmation
from app.models.enums import IssueCategory, IssueStatus, MediaType, UserRole
from app.models.issue import Issue
from app.models.issue_media import IssueMedia
from app.models.notification import Notification
from app.models.status_history import IssueStatusHistory
from app.models.types import make_point_wkt
from app.models.user import User

DEMO_USERS = [
    ("citizen@civicfix.dev", "Citizen123!", "Asha Citizen", UserRole.CITIZEN, "+91-9800000001"),
    ("admin@civicfix.dev", "Admin123!", "Command Admin", UserRole.ADMIN, "+91-9800000002"),
    (
        "worker1@civicfix.dev",
        "Worker123!",
        "Ravi Field Crew",
        UserRole.FIELD_WORKER,
        "+91-9800000003",
    ),
    (
        "worker2@civicfix.dev",
        "Worker123!",
        "Meera Field Crew",
        UserRole.FIELD_WORKER,
        "+91-9800000004",
    ),
]


def _render_sample_scene(kind: str) -> bytes:
    """Render a deterministic textured road/street scene PNG for seeded showcase issues."""
    rng = np.random.default_rng(abs(hash(kind)) % 10_000)
    base = rng.integers(120, 160, size=(280, 420, 3), dtype=np.uint8)
    img = Image.fromarray(base, mode="RGB")
    draw = ImageDraw.Draw(img)

    if kind == "pothole":
        draw.ellipse((120, 90, 295, 200), fill=(24, 24, 28), outline=(215, 215, 215), width=4)
        draw.ellipse((150, 115, 260, 175), fill=(14, 14, 16))
    elif kind == "water_leak":
        draw.rectangle((0, 0, 420, 95), fill=(88, 96, 108))
        draw.ellipse((85, 110, 335, 230), fill=(35, 92, 145), outline=(170, 220, 255), width=3)
    elif kind == "drainage":
        draw.rectangle((140, 95, 280, 195), fill=(32, 34, 38), outline=(190, 190, 190), width=3)
        for x in range(155, 275, 20):
            draw.line((x, 100, x, 190), fill=(115, 120, 128), width=4)
    elif kind == "streetlight":
        draw.rectangle((0, 0, 420, 280), fill=(26, 32, 48))
        draw.rectangle((196, 55, 214, 265), fill=(95, 102, 115))
        draw.ellipse((175, 36, 235, 72), fill=(52, 58, 70), outline=(180, 190, 205), width=2)
    else:
        draw.rectangle((80, 100, 330, 220), fill=(55, 72, 46), outline=(180, 165, 120), width=3)
        draw.ellipse((135, 125, 225, 195), fill=(165, 125, 65))

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _save_seed_file(issue_id: uuid.UUID, subfolder: str, filename: str, data: bytes) -> str:
    root = Path(settings.upload_dir)
    target_dir = root / subfolder
    target_dir.mkdir(parents=True, exist_ok=True)
    (target_dir / filename).write_bytes(data)
    return f"{subfolder}/{filename}".replace("\\", "/")


async def seed_demo_users(include_sample_issues: bool = True) -> None:
    """Create tables if needed (for local SQLite dev) and seed idempotent demo users & issues."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with async_session_maker() as session:
        users_by_email: dict[str, User] = {}
        for email, password, full_name, role, phone in DEMO_USERS:
            existing = await session.execute(select(User).where(User.email == email))
            user = existing.scalar_one_or_none()
            if user is None:
                user = User(
                    email=email,
                    password_hash=hash_password(password),
                    full_name=full_name,
                    role=role,
                    phone=phone,
                )
                session.add(user)
                await session.flush()
            users_by_email[email] = user

        await session.commit()

        if not include_sample_issues:
            return

        issue_count = int(
            (await session.execute(select(func.count(Issue.id)))).scalar_one() or 0
        )
        if issue_count >= 4:
            return

        citizen = users_by_email["citizen@civicfix.dev"]
        admin = users_by_email["admin@civicfix.dev"]
        worker1 = users_by_email["worker1@civicfix.dev"]
        worker2 = users_by_email["worker2@civicfix.dev"]

        now = datetime.now(UTC)
        samples = [
            {
                "title": "Deep pothole on 60 Feet Road, Kalani Nagar",
                "description": (
                    "Large asphalt depression near Kalani Nagar turn causing two-wheeler swerving."
                ),
                "category": IssueCategory.POTHOLE,
                "scene": "pothole",
                "lat": 22.723959,
                "lon": 75.824350,
                "address": "60 Feet Road, Kalani Nagar, Indore",
                "ward": "Kalani Nagar",
                "status": IssueStatus.REPORTED,
                "hours_ago": 3,
                "assign_to": None,
            },
            {
                "title": "Main water pipeline leak near Palasia BRTS",
                "description": "Continuous clean water leakage flooding pedestrian footpath.",
                "category": IssueCategory.WATER_LEAK,
                "scene": "water_leak",
                "lat": 22.724748,
                "lon": 75.887205,
                "address": "Palasia, BRTS Road, Indore",
                "ward": "Palasia",
                "status": IssueStatus.TRIAGED,
                "hours_ago": 6,
                "assign_to": None,
            },
            {
                "title": "Blocked storm-water drain near Rajwada Chowk",
                "description": "Silt and plastic debris blocking runoff along Sarafa Street.",
                "category": IssueCategory.DRAINAGE_BLOCKAGE,
                "scene": "drainage",
                "lat": 22.718016,
                "lon": 75.854763,
                "address": "Rajwada Palace, Sarafa Street, Indore",
                "ward": "Rajwada",
                "status": IssueStatus.ASSIGNED,
                "hours_ago": 10,
                "assign_to": worker1,
            },
            {
                "title": "Non-functional LED streetlight by Kalani Nagar Station",
                "description": (
                    "Dark stretch on Airport Road near Kalani Nagar Metro Station after 7 PM."
                ),
                "category": IssueCategory.BROKEN_STREETLIGHT,
                "scene": "streetlight",
                "lat": 22.724912,
                "lon": 75.823633,
                "address": "Airport Road, Kalani Nagar, Indore",
                "ward": "Kalani Nagar",
                "status": IssueStatus.IN_PROGRESS,
                "hours_ago": 18,
                "assign_to": worker1,
            },
            {
                "title": "Overflowing garbage dump near Vijay Nagar Park",
                "description": "Cleared and sanitized by Indore municipal crew.",
                "category": IssueCategory.GARBAGE_DUMP,
                "scene": "garbage",
                "lat": 22.694838,
                "lon": 75.853995,
                "address": "Vijay Nagar Udhyaan, Indore",
                "ward": "Vijay Nagar",
                "status": IssueStatus.RESOLVED,
                "hours_ago": 30,
                "assign_to": worker2,
            },
        ]

        for item in samples:
            issue_id = uuid.uuid4()
            raw_png = _render_sample_scene(str(item["scene"]))
            stage = analyze_image_stage(item["category"], raw_png)
            analysis = finalize_ai_analysis(stage, nearby_count=1)
            created_at = now - timedelta(hours=int(item["hours_ago"]))
            resolved_at = (
                created_at + timedelta(hours=8)
                if item["status"] == IssueStatus.RESOLVED
                else None
            )

            issue = Issue(
                id=issue_id,
                reporter_id=citizen.id,
                title=str(item["title"]),
                description=str(item["description"]),
                category=analysis.category,
                status=item["status"],
                priority=analysis.priority,
                severity_score=analysis.severity_score,
                ai_confidence=analysis.confidence,
                ai_detections=analysis.detections,
                latitude=float(item["lat"]),
                longitude=float(item["lon"]),
                location=make_point_wkt(float(item["lon"]), float(item["lat"])),
                address=str(item["address"]),
                ward=str(item["ward"]),
                image_phash=analysis.image_phash,
                created_at=created_at,
                updated_at=now,
                resolved_at=resolved_at,
            )
            session.add(issue)

            orig_rel = _save_seed_file(issue_id, f"issues/{issue_id}", "report.png", raw_png)
            session.add(
                IssueMedia(
                    issue_id=issue_id,
                    media_type=MediaType.REPORT_ORIGINAL,
                    file_path=orig_rel,
                    mime_type="image/png",
                    file_size_bytes=len(raw_png),
                )
            )
            if analysis.annotated_png_bytes:
                ann_rel = _save_seed_file(
                    issue_id,
                    f"issues/{issue_id}/annotated",
                    "annotated.png",
                    analysis.annotated_png_bytes,
                )
                session.add(
                    IssueMedia(
                        issue_id=issue_id,
                        media_type=MediaType.AI_ANNOTATED,
                        file_path=ann_rel,
                        mime_type="image/png",
                        file_size_bytes=len(analysis.annotated_png_bytes),
                    )
                )

            session.add(
                IssueStatusHistory(
                    issue_id=issue_id,
                    changed_by_id=citizen.id,
                    from_status=None,
                    to_status=IssueStatus.REPORTED,
                    comment="Initial citizen report submitted",
                    created_at=created_at,
                )
            )

            worker: User | None = item["assign_to"]
            if worker is not None:
                is_resolved = item["status"] == IssueStatus.RESOLVED
                session.add(
                    Assignment(
                        issue_id=issue_id,
                        worker_id=worker.id,
                        assigned_by_id=admin.id,
                        notes="Dispatched via CivicFix Command Center",
                        resolution_notes=(
                            "Cleared debris and restored site." if is_resolved else None
                        ),
                        is_active=not is_resolved,
                        assigned_at=created_at + timedelta(hours=1),
                        started_at=(
                            created_at + timedelta(hours=2)
                            if item["status"] in (IssueStatus.IN_PROGRESS, IssueStatus.RESOLVED)
                            else None
                        ),
                        completed_at=resolved_at,
                    )
                )
                session.add(
                    IssueStatusHistory(
                        issue_id=issue_id,
                        changed_by_id=admin.id,
                        from_status=IssueStatus.REPORTED,
                        to_status=IssueStatus.ASSIGNED,
                        comment=f"Assigned to {worker.full_name}",
                        created_at=created_at + timedelta(hours=1),
                    )
                )
                if is_resolved:
                    proof_rel = _save_seed_file(
                        issue_id, f"issues/{issue_id}/resolution", "proof.png", raw_png
                    )
                    session.add(
                        IssueMedia(
                            issue_id=issue_id,
                            media_type=MediaType.RESOLUTION_PROOF,
                            file_path=proof_rel,
                            mime_type="image/png",
                            file_size_bytes=len(raw_png),
                        )
                    )
                    session.add(
                        IssueStatusHistory(
                            issue_id=issue_id,
                            changed_by_id=worker.id,
                            from_status=IssueStatus.ASSIGNED,
                            to_status=IssueStatus.RESOLVED,
                            comment="Cleared debris and restored site.",
                            created_at=resolved_at or now,
                        )
                    )
                    session.add(
                        Notification(
                            user_id=citizen.id,
                            issue_id=issue_id,
                            title="Issue Resolved",
                            message=f"Your report '{issue.title}' has been resolved.",
                        )
                    )

            session.add(IssueConfirmation(issue_id=issue_id, user_id=admin.id))
            session.add(
                IssueComment(
                    issue_id=issue_id,
                    author_id=admin.id,
                    body="Logged in city operations queue for verification.",
                    created_at=created_at + timedelta(minutes=30),
                )
            )

        await session.commit()


if __name__ == "__main__":
    asyncio.run(seed_demo_users())
    print("Seeded CivicFix AI demo users and showcase issues.")
