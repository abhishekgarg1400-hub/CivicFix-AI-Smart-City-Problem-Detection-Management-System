from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_roles
from app.core.database import get_db
from app.models.enums import IssueStatus, UserRole
from app.models.issue import Issue
from app.models.user import User
from app.schemas.analytics import AnalyticsSummary, CategoryCount, PriorityCount, StatusCount

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/summary", response_model=AnalyticsSummary)
async def get_analytics_summary(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> AnalyticsSummary:
    """Aggregate city-wide civic issue KPIs for the admin dashboard."""
    total_res = await db.execute(select(func.count(Issue.id)))
    total_issues = int(total_res.scalar_one() or 0)

    open_statuses = [
        IssueStatus.REPORTED,
        IssueStatus.TRIAGED,
        IssueStatus.ASSIGNED,
        IssueStatus.IN_PROGRESS,
    ]
    open_res = await db.execute(
        select(func.count(Issue.id)).where(Issue.status.in_(open_statuses))
    )
    open_issues = int(open_res.scalar_one() or 0)

    resolved_res = await db.execute(
        select(func.count(Issue.id)).where(Issue.status == IssueStatus.RESOLVED)
    )
    resolved_issues = int(resolved_res.scalar_one() or 0)

    dup_res = await db.execute(
        select(func.count(Issue.id)).where(Issue.status == IssueStatus.DUPLICATE)
    )
    duplicate_issues = int(dup_res.scalar_one() or 0)

    avg_sev_res = await db.execute(select(func.avg(Issue.severity_score)))
    avg_severity_score = round(float(avg_sev_res.scalar_one() or 0.0), 2)

    resolved_rows = await db.execute(
        select(Issue.created_at, Issue.resolved_at).where(
            Issue.status == IssueStatus.RESOLVED, Issue.resolved_at.is_not(None)
        )
    )
    durations_hours = [
        (resolved_at - created_at).total_seconds() / 3600.0
        for created_at, resolved_at in resolved_rows.all()
        if resolved_at is not None and created_at is not None
    ]
    avg_resolution_hours = (
        round(sum(durations_hours) / len(durations_hours), 2) if durations_hours else None
    )

    status_rows = await db.execute(
        select(Issue.status, func.count(Issue.id)).group_by(Issue.status)
    )
    cat_rows = await db.execute(
        select(Issue.category, func.count(Issue.id)).group_by(Issue.category)
    )
    prio_rows = await db.execute(
        select(Issue.priority, func.count(Issue.id)).group_by(Issue.priority)
    )

    return AnalyticsSummary(
        total_issues=total_issues,
        open_issues=open_issues,
        resolved_issues=resolved_issues,
        duplicate_issues=duplicate_issues,
        avg_severity_score=avg_severity_score,
        avg_resolution_hours=avg_resolution_hours,
        by_status=[StatusCount(status=s.value, count=int(c)) for s, c in status_rows.all()],
        by_category=[CategoryCount(category=cat.value, count=int(c)) for cat, c in cat_rows.all()],
        by_priority=[PriorityCount(priority=p.value, count=int(c)) for p, c in prio_rows.all()],
    )

