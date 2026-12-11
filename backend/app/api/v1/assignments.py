import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import require_roles
from app.core.database import get_db
from app.models.assignment import Assignment
from app.models.enums import IssueStatus, MediaType, UserRole
from app.models.issue import Issue
from app.models.issue_media import IssueMedia
from app.models.status_history import IssueStatusHistory
from app.models.user import User
from app.schemas.assignment import AssignmentCreate, AssignmentRead
from app.services.notification_service import create_notification
from app.services.storage_service import validate_and_save_image

router = APIRouter(prefix="/assignments", tags=["Assignments"])


@router.post("", response_model=AssignmentRead, status_code=status.HTTP_201_CREATED)
async def assign_worker(
    payload: AssignmentCreate,
    db: AsyncSession = Depends(get_db),
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
) -> AssignmentRead:
    """Assign an active field worker to an issue and notify both worker and reporter."""
    issue_res = await db.execute(select(Issue).where(Issue.id == payload.issue_id))
    issue = issue_res.scalar_one_or_none()
    if issue is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Issue not found")
    if issue.status in (IssueStatus.RESOLVED, IssueStatus.REJECTED):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot assign a worker to a {issue.status.value} issue.",
        )

    worker_res = await db.execute(select(User).where(User.id == payload.worker_id))
    worker = worker_res.scalar_one_or_none()
    if worker is None or not worker.is_active or worker.role != UserRole.FIELD_WORKER:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assigned user must be an active field worker.",
        )

    await db.execute(
        update(Assignment)
        .where(Assignment.issue_id == issue.id, Assignment.is_active.is_(True))
        .values(is_active=False)
    )

    assignment = Assignment(
        issue_id=issue.id,
        worker_id=worker.id,
        assigned_by_id=admin_user.id,
        notes=payload.notes,
        is_active=True,
    )
    db.add(assignment)

    previous_status = issue.status
    issue.status = IssueStatus.ASSIGNED
    db.add(
        IssueStatusHistory(
            issue_id=issue.id,
            changed_by_id=admin_user.id,
            from_status=previous_status,
            to_status=IssueStatus.ASSIGNED,
            comment=payload.notes or f"Assigned to field worker {worker.full_name}",
        )
    )

    await create_notification(
        db=db,
        user_id=worker.id,
        issue_id=issue.id,
        title="New Field Assignment",
        message=f"You have been assigned to '{issue.title}' ({issue.priority.value.upper()}).",
    )
    await create_notification(
        db=db,
        user_id=issue.reporter_id,
        issue_id=issue.id,
        title="Field Worker Assigned",
        message=f"Your report '{issue.title}' has been assigned to {worker.full_name}.",
    )

    await db.commit()
    reloaded_res = await db.execute(
        select(Assignment)
        .options(selectinload(Assignment.issue).selectinload(Issue.media))
        .where(Assignment.id == assignment.id)
        .execution_options(populate_existing=True)
    )
    return AssignmentRead.model_validate(reloaded_res.scalar_one())


@router.get("/mine", response_model=list[AssignmentRead])
async def list_my_assignments(
    active_only: bool = Query(default=True),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.FIELD_WORKER, UserRole.ADMIN)),
) -> list[AssignmentRead]:
    """List assignments for the authenticated field worker (or all assignments for admins)."""
    stmt = select(Assignment).options(selectinload(Assignment.issue).selectinload(Issue.media))
    if current_user.role == UserRole.FIELD_WORKER:
        stmt = stmt.where(Assignment.worker_id == current_user.id)
    if active_only:
        stmt = stmt.where(Assignment.is_active.is_(True))
    stmt = stmt.order_by(Assignment.assigned_at.desc())

    result = await db.execute(stmt)
    return [AssignmentRead.model_validate(a) for a in result.scalars().all()]


@router.patch("/{assignment_id}/status", response_model=AssignmentRead)
async def update_assignment_status(
    assignment_id: uuid.UUID,
    status_value: IssueStatus = Form(..., alias="status"),
    resolution_notes: str | None = Form(default=None, max_length=1000),
    proof_image: UploadFile | None = File(default=None),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.FIELD_WORKER, UserRole.ADMIN)),
) -> AssignmentRead:
    """Transition an assigned issue to in_progress or resolved (with optional proof photo)."""
    if status_value not in (IssueStatus.IN_PROGRESS, IssueStatus.RESOLVED):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assignment status can only be updated to 'in_progress' or 'resolved'.",
        )

    res = await db.execute(select(Assignment).where(Assignment.id == assignment_id))
    assignment = res.scalar_one_or_none()
    if assignment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found")
    if not assignment.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assignment is no longer active.",
        )

    if current_user.role == UserRole.FIELD_WORKER and assignment.worker_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only update your own assignments.",
        )

    issue_res = await db.execute(select(Issue).where(Issue.id == assignment.issue_id))
    issue = issue_res.scalar_one()
    previous_status = issue.status
    now = datetime.now(UTC)

    if proof_image is not None and proof_image.filename:
        stored = await validate_and_save_image(
            proof_image, subfolder=f"issues/{issue.id}/resolution"
        )
        db.add(
            IssueMedia(
                issue_id=issue.id,
                media_type=MediaType.RESOLUTION_PROOF,
                file_path=stored.relative_path,
                mime_type=stored.mime_type,
                file_size_bytes=stored.size_bytes,
            )
        )

    if status_value == IssueStatus.IN_PROGRESS:
        assignment.started_at = assignment.started_at or now
        issue.status = IssueStatus.IN_PROGRESS
        notif_title = "Work Started on Your Report"
        notif_msg = f"Field crew has started work on '{issue.title}'."
    else:
        assignment.started_at = assignment.started_at or now
        assignment.completed_at = now
        assignment.is_active = False
        if resolution_notes:
            assignment.resolution_notes = resolution_notes.strip()
        issue.status = IssueStatus.RESOLVED
        issue.resolved_at = now
        notif_title = "Issue Resolved"
        notif_msg = f"Your report '{issue.title}' has been resolved."

    db.add(
        IssueStatusHistory(
            issue_id=issue.id,
            changed_by_id=current_user.id,
            from_status=previous_status,
            to_status=status_value,
            comment=resolution_notes.strip() if resolution_notes else None,
        )
    )
    await create_notification(
        db=db,
        user_id=issue.reporter_id,
        issue_id=issue.id,
        title=notif_title,
        message=notif_msg,
    )

    await db.commit()
    reloaded_res = await db.execute(
        select(Assignment)
        .options(selectinload(Assignment.issue).selectinload(Issue.media))
        .where(Assignment.id == assignment.id)
        .execution_options(populate_existing=True)
    )
    return AssignmentRead.model_validate(reloaded_res.scalar_one())

