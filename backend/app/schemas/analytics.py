from pydantic import BaseModel


class CategoryCount(BaseModel):
    category: str
    count: int


class StatusCount(BaseModel):
    status: str
    count: int


class PriorityCount(BaseModel):
    priority: str
    count: int


class AnalyticsSummary(BaseModel):
    total_issues: int
    open_issues: int
    resolved_issues: int
    duplicate_issues: int
    avg_severity_score: float
    avg_resolution_hours: float | None
    by_status: list[StatusCount]
    by_category: list[CategoryCount]
    by_priority: list[PriorityCount]

