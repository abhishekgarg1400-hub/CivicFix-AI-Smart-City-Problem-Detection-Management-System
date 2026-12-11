import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import IssueCategory, IssuePriority, IssueStatus, MediaType, UserRole


class IssueMediaRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    media_type: MediaType
    file_path: str
    mime_type: str
    file_size_bytes: int
    created_at: datetime


class StatusHistoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    changed_by_id: uuid.UUID
    from_status: IssueStatus | None
    to_status: IssueStatus
    comment: str | None
    created_at: datetime


class IssueCommentCreate(BaseModel):
    body: str = Field(min_length=2, max_length=2000)


class IssueCommentRead(BaseModel):
    id: uuid.UUID
    issue_id: uuid.UUID
    author_id: uuid.UUID
    author_name: str
    author_role: UserRole
    body: str
    created_at: datetime


class IssueConfirmationResponse(BaseModel):
    issue_id: uuid.UUID
    confirmations_count: int
    confirmed_by_me: bool
    severity_score: float
    priority: IssuePriority


class IssueRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    reporter_id: uuid.UUID
    duplicate_of_id: uuid.UUID | None
    title: str
    description: str
    category: IssueCategory
    status: IssueStatus
    priority: IssuePriority
    severity_score: float
    ai_confidence: float | None
    ai_detections: dict[str, Any] | None
    latitude: float
    longitude: float
    address: str | None
    ward: str | None
    created_at: datetime
    updated_at: datetime
    resolved_at: datetime | None
    confirmations_count: int = 0
    confirmed_by_me: bool = False
    media: list[IssueMediaRead] = Field(default_factory=list)
    status_history: list[StatusHistoryRead] = Field(default_factory=list)
    comments: list[IssueCommentRead] = Field(default_factory=list)


class IssueListResponse(BaseModel):
    items: list[IssueRead]
    total: int
    limit: int
    offset: int


class IssueTriageUpdate(BaseModel):
    category: IssueCategory | None = None
    priority: IssuePriority | None = None
    status: IssueStatus | None = None
    duplicate_of_id: uuid.UUID | None = None
    comment: str | None = Field(default=None, max_length=500)
