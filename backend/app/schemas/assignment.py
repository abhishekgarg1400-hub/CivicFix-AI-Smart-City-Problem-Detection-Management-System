import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import IssueCategory, IssuePriority, IssueStatus
from app.schemas.issue import IssueMediaRead


class IssueBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    description: str
    category: IssueCategory
    status: IssueStatus
    priority: IssuePriority
    severity_score: float
    latitude: float
    longitude: float
    address: str | None
    ward: str | None
    created_at: datetime
    media: list[IssueMediaRead] = Field(default_factory=list)


class AssignmentCreate(BaseModel):
    issue_id: uuid.UUID
    worker_id: uuid.UUID
    notes: str | None = Field(default=None, max_length=1000)


class AssignmentStatusUpdate(BaseModel):
    status: IssueStatus
    resolution_notes: str | None = Field(default=None, max_length=1000)


class AssignmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    issue_id: uuid.UUID
    worker_id: uuid.UUID
    assigned_by_id: uuid.UUID
    notes: str | None
    resolution_notes: str | None
    is_active: bool
    assigned_at: datetime
    started_at: datetime | None
    completed_at: datetime | None
    issue: IssueBrief | None = None
