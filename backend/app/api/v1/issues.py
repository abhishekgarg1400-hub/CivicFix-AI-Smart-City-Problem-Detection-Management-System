import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.ai.duplicate import find_visual_spatial_duplicate
from app.ai.pipeline import analyze_image_stage, finalize_ai_analysis
from app.ai.severity import score_to_priority
from app.api.deps import get_current_user, require_roles
from app.core.config import settings
from app.core.database import get_db
from app.models.engagement import IssueComment, IssueConfirmation
from app.models.enums import IssueCategory, IssuePriority, IssueStatus, MediaType, UserRole
from app.models.issue import Issue
from app.models.issue_media import IssueMedia
from app.models.status_history import IssueStatusHistory
from app.models.types import make_point_wkt
from app.models.user import User
from app.schemas.issue import (
    IssueCommentCreate,
    IssueCommentRead,
    IssueConfirmationResponse,
    IssueListResponse,
    IssueMediaRead,
    IssueRead,
    IssueTriageUpdate,
    StatusHistoryRead,
)
from app.services.geo_service import apply_radius_filter, find_nearby_open_issues, haversine_meters
from app.services.notification_service import create_notification
from app.services.storage_service import save_generated_png, validate_and_save_image

router = APIRouter(prefix="/issues", tags=["Issues"])


def _issue_load_options() -> tuple[object, ...]:
    return (
        selectinload(Issue.media),
        selectinload(Issue.status_history),
        selectinload(Issue.confirmations),
        selectinload(Issue.comments).selectinload(IssueComment.author),
    )


def _serialize_issue(issue: Issue, viewer_id: uuid.UUID) -> IssueRead:
    confirmations = list(issue.confirmations or [])
    comments = list(issue.comments or [])
    return IssueRead(
        id=issue.id,
        reporter_id=issue.reporter_id,
        duplicate_of_id=issue.duplicate_of_id,
        title=issue.title,
        description=issue.description,
        category=issue.category,
        status=issue.status,
        priority=issue.priority,
        severity_score=issue.severity_score,
        ai_confidence=issue.ai_confidence,
        ai_detections=issue.ai_detections,
        latitude=issue.latitude,
        longitude=issue.longitude,
        address=issue.address,
        ward=issue.ward,
        created_at=issue.created_at,
        updated_at=issue.updated_at,
        resolved_at=issue.resolved_at,
        confirmations_count=len(confirmations),
        confirmed_by_me=any(c.user_id == viewer_id for c in confirmations),
        media=[IssueMediaRead.model_validate(m) for m in issue.media],
        status_history=[StatusHistoryRead.model_validate(h) for h in issue.status_history],
        comments=[
            IssueCommentRead(
                id=c.id,
                issue_id=c.issue_id,
                author_id=c.author_id,
                author_name=c.author.full_name if c.author else "User",
                author_role=c.author.role if c.author else UserRole.CITIZEN,
                body=c.body,
                created_at=c.created_at,
            )
            for c in comments
        ],
    )


async def _load_issue_with_relations(db: AsyncSession, issue_id: uuid.UUID) -> Issue:
    result = await db.execute(
        select(Issue)
        .options(*_issue_load_options())
        .where(Issue.id == issue_id)
        .execution_options(populate_existing=True)
    )
    issue = result.scalar_one_or_none()
    if issue is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Issue not found")
    return issue


@router.post("", response_model=IssueRead, status_code=status.HTTP_201_CREATED)
async def create_issue(
    title: str = Form(..., min_length=3, max_length=160),
    description: str = Form(default="", max_length=4000),
    category: IssueCategory = Form(default=IssueCategory.OTHER),
    latitude: float = Form(..., ge=-90.0, le=90.0),
    longitude: float = Form(..., ge=-180.0, le=180.0),
    address: str | None = Form(default=None, max_length=255),
    ward: str | None = Form(default=None, max_length=80),
    image: UploadFile | None = File(default=None),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> IssueRead:
    """Submit a new civic problem report with location and optional image upload."""
    issue_id = uuid.uuid4()
    stored_image = None
    if image is not None and image.filename:
        stored_image = await validate_and_save_image(image, subfolder=f"issues/{issue_id}")

    stage = analyze_image_stage(
        requested_category=category,
        raw_bytes=stored_image.raw_bytes if stored_image else None,
    )

    nearby_open = await find_nearby_open_issues(
        db=db,
        latitude=latitude,
        longitude=longitude,
        radius_meters=settings.duplicate_radius_meters,
        category=stage.resolved_category,
    )

    analysis = finalize_ai_analysis(stage=stage, nearby_count=len(nearby_open))

    dup_match = find_visual_spatial_duplicate(
        image_phash=analysis.image_phash,
        latitude=latitude,
        longitude=longitude,
        nearby_open_issues=nearby_open,
    )
    duplicate_of_id = dup_match.duplicate_of_id
    initial_status = IssueStatus.DUPLICATE if dup_match.is_duplicate else IssueStatus.REPORTED

    issue = Issue(
        id=issue_id,
        reporter_id=current_user.id,
        duplicate_of_id=duplicate_of_id,
        title=title.strip(),
        description=description.strip(),
        category=analysis.category,
        status=initial_status,
        priority=analysis.priority,
        severity_score=analysis.severity_score,
        ai_confidence=analysis.confidence,
        ai_detections=analysis.detections,
        latitude=latitude,
        longitude=longitude,
        location=make_point_wkt(longitude, latitude),
        address=address.strip() if address else None,
        ward=ward.strip() if ward else None,
        image_phash=analysis.image_phash,
    )
    db.add(issue)

    if stored_image is not None:
        db.add(
            IssueMedia(
                issue_id=issue.id,
                media_type=MediaType.REPORT_ORIGINAL,
                file_path=stored_image.relative_path,
                mime_type=stored_image.mime_type,
                file_size_bytes=stored_image.size_bytes,
            )
        )

    if analysis.annotated_png_bytes is not None:
        annotated_saved = save_generated_png(
            analysis.annotated_png_bytes, subfolder=f"issues/{issue.id}/annotated"
        )
        db.add(
            IssueMedia(
                issue_id=issue.id,
                media_type=MediaType.AI_ANNOTATED,
                file_path=annotated_saved.relative_path,
                mime_type=annotated_saved.mime_type,
                file_size_bytes=annotated_saved.size_bytes,
            )
        )

    history_comment = (
        f"Flagged as potential duplicate of {duplicate_of_id}"
        if duplicate_of_id
        else "Initial citizen report submitted"
    )
    db.add(
        IssueStatusHistory(
            issue_id=issue.id,
            changed_by_id=current_user.id,
            from_status=None,
            to_status=initial_status,
            comment=history_comment,
        )
    )

    await create_notification(
        db=db,
        user_id=current_user.id,
        issue_id=issue.id,
        title="Issue Report Received",
        message=(
            f"Your report '{issue.title}' was logged with priority {issue.priority.value.upper()}."
        ),
    )

    await db.commit()
    loaded = await _load_issue_with_relations(db, issue.id)
    return _serialize_issue(loaded, current_user.id)


@router.get("", response_model=IssueListResponse)
async def list_issues(
    status_filter: IssueStatus | None = Query(default=None, alias="status"),
    category: IssueCategory | None = Query(default=None),
    priority: IssuePriority | None = Query(default=None),
    ward: str | None = Query(default=None),
    q: str | None = Query(default=None, max_length=120),
    mine: bool = Query(default=False),
    lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    lon: float | None = Query(default=None, ge=-180.0, le=180.0),
    radius_m: float = Query(default=500.0, gt=0.0, le=100_000.0),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> IssueListResponse:
    """List civic issues with filtering, pagination, and geospatial radius search."""
    if (lat is None) != (lon is None):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Both 'lat' and 'lon' must be provided together for radius queries.",
        )

    stmt = select(Issue).options(*_issue_load_options())
    if status_filter is not None:
        stmt = stmt.where(Issue.status == status_filter)
    if category is not None:
        stmt = stmt.where(Issue.category == category)
    if priority is not None:
        stmt = stmt.where(Issue.priority == priority)
    if ward is not None:
        stmt = stmt.where(Issue.ward == ward)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Issue.title.ilike(pattern),
                Issue.description.ilike(pattern),
                Issue.address.ilike(pattern),
                Issue.ward.ilike(pattern),
            )
        )
    if mine:
        stmt = stmt.where(Issue.reporter_id == current_user.id)

    dialect_name = db.bind.dialect.name if db.bind is not None else "sqlite"
    if lat is not None and lon is not None:
        stmt = apply_radius_filter(stmt, dialect_name, lat, lon, radius_m)

    if lat is not None and lon is not None and dialect_name != "postgresql":
        all_rows = list((await db.execute(stmt.order_by(Issue.created_at.desc()))).scalars().all())
        filtered = [
            item
            for item in all_rows
            if haversine_meters(lat, lon, item.latitude, item.longitude) <= radius_m
        ]
        total = len(filtered)
        page_items = filtered[offset : offset + limit]
    else:
        count_stmt = select(func.count()).select_from(stmt.subquery())
        total = int((await db.execute(count_stmt)).scalar_one() or 0)
        page_result = await db.execute(
            stmt.order_by(Issue.created_at.desc()).offset(offset).limit(limit)
        )
        page_items = list(page_result.scalars().all())

    return IssueListResponse(
        items=[_serialize_issue(item, current_user.id) for item in page_items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/{issue_id}", response_model=IssueRead)
async def get_issue(
    issue_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> IssueRead:
    """Fetch a single issue with its media, confirmations, comments, and status audit history."""
    issue = await _load_issue_with_relations(db, issue_id)
    return _serialize_issue(issue, current_user.id)


@router.post("/{issue_id}/confirm", response_model=IssueConfirmationResponse)
async def toggle_issue_confirmation(
    issue_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> IssueConfirmationResponse:
    """Toggle citizen confirmation/upvote on an issue and adjust priority if escalated."""
    issue = await _load_issue_with_relations(db, issue_id)
    existing_res = await db.execute(
        select(IssueConfirmation).where(
            IssueConfirmation.issue_id == issue_id,
            IssueConfirmation.user_id == current_user.id,
        )
    )
    existing = existing_res.scalar_one_or_none()
    if existing is not None:
        await db.delete(existing)
        issue.severity_score = round(max(0.0, issue.severity_score - 2.0), 2)
        confirmed = False
    else:
        db.add(IssueConfirmation(issue_id=issue_id, user_id=current_user.id))
        issue.severity_score = round(min(100.0, issue.severity_score + 2.0), 2)
        confirmed = True

    issue.priority = score_to_priority(issue.severity_score)
    await db.commit()

    count_res = await db.execute(
        select(func.count(IssueConfirmation.id)).where(IssueConfirmation.issue_id == issue_id)
    )
    count = int(count_res.scalar_one() or 0)
    return IssueConfirmationResponse(
        issue_id=issue.id,
        confirmations_count=count,
        confirmed_by_me=confirmed,
        severity_score=issue.severity_score,
        priority=issue.priority,
    )


@router.post(
    "/{issue_id}/comments",
    response_model=IssueCommentRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_issue_comment(
    issue_id: uuid.UUID,
    payload: IssueCommentCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> IssueCommentRead:
    """Add a discussion or status comment on an issue."""
    issue = await _load_issue_with_relations(db, issue_id)
    comment = IssueComment(
        issue_id=issue.id,
        author_id=current_user.id,
        body=payload.body.strip(),
    )
    db.add(comment)
    if issue.reporter_id != current_user.id:
        await create_notification(
            db=db,
            user_id=issue.reporter_id,
            issue_id=issue.id,
            title="New Comment on Your Report",
            message=f"{current_user.full_name}: {comment.body[:120]}",
        )
    await db.commit()
    await db.refresh(comment)
    return IssueCommentRead(
        id=comment.id,
        issue_id=comment.issue_id,
        author_id=current_user.id,
        author_name=current_user.full_name,
        author_role=current_user.role,
        body=comment.body,
        created_at=comment.created_at,
    )


@router.patch("/{issue_id}/triage", response_model=IssueRead)
async def triage_issue(
    issue_id: uuid.UUID,
    payload: IssueTriageUpdate,
    db: AsyncSession = Depends(get_db),
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
) -> IssueRead:
    """Admin triage endpoint to update category, priority, status, or duplicate link."""
    issue = await _load_issue_with_relations(db, issue_id)
    previous_status = issue.status

    if payload.category is not None:
        issue.category = payload.category
    if payload.priority is not None:
        issue.priority = payload.priority
    if payload.duplicate_of_id is not None:
        if payload.duplicate_of_id == issue.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="An issue cannot be a duplicate of itself.",
            )
        target_res = await db.execute(select(Issue.id).where(Issue.id == payload.duplicate_of_id))
        if target_res.scalar_one_or_none() is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Target duplicate issue not found.",
            )
        issue.duplicate_of_id = payload.duplicate_of_id

    if payload.status is not None and payload.status != previous_status:
        issue.status = payload.status
        if payload.status == IssueStatus.RESOLVED and issue.resolved_at is None:
            issue.resolved_at = datetime.now(UTC)

        db.add(
            IssueStatusHistory(
                issue_id=issue.id,
                changed_by_id=admin_user.id,
                from_status=previous_status,
                to_status=payload.status,
                comment=payload.comment or f"Triaged by admin ({admin_user.full_name})",
            )
        )
        await create_notification(
            db=db,
            user_id=issue.reporter_id,
            issue_id=issue.id,
            title="Issue Status Updated",
            message=f"Your report '{issue.title}' is now {payload.status.value.replace('_', ' ')}.",
        )

    await db.commit()
    reloaded = await _load_issue_with_relations(db, issue.id)
    return _serialize_issue(reloaded, admin_user.id)
