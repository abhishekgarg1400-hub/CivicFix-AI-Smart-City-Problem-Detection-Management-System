import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import Notification


async def create_notification(
    db: AsyncSession,
    user_id: uuid.UUID,
    title: str,
    message: str,
    issue_id: uuid.UUID | None = None,
) -> Notification:
    """Create and stage a user notification in the current database session."""
    notification = Notification(
        user_id=user_id,
        issue_id=issue_id,
        title=title,
        message=message,
    )
    db.add(notification)
    return notification

