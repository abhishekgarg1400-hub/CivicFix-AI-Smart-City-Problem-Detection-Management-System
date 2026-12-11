import uuid
from typing import Any

from pydantic import BaseModel

from app.models.enums import IssueCategory, IssuePriority


class AIPreviewResponse(BaseModel):
    engine: str
    model_loaded: bool
    predicted_category: IssueCategory | None
    resolved_category: IssueCategory
    severity_score: float
    priority: IssuePriority
    confidence: float | None
    detections: dict[str, Any]
    image_phash: str | None
    potential_duplicate_id: uuid.UUID | None = None
    nearby_open_count: int = 0
    annotated_image_base64: str | None = None

