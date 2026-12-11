from dataclasses import dataclass

from app.ai.labels import CATEGORY_HAZARD_WEIGHTS
from app.models.enums import IssueCategory, IssuePriority


@dataclass(frozen=True)
class SeverityBreakdown:
    base_score: float
    confidence_boost: float
    area_boost: float
    cluster_boost: float
    total_score: float
    priority: IssuePriority


def score_to_priority(score: float) -> IssuePriority:
    """Map numeric severity score (0-100) to priority tier."""
    if score >= 85.0:
        return IssuePriority.CRITICAL
    if score >= 65.0:
        return IssuePriority.HIGH
    if score >= 35.0:
        return IssuePriority.MEDIUM
    return IssuePriority.LOW


def compute_severity(
    category: IssueCategory,
    max_confidence: float | None,
    total_area_ratio: float,
    nearby_count: int = 0,
) -> SeverityBreakdown:
    """Compute an explainable severity score (0-100) from category, confidence, and area."""
    base_score = CATEGORY_HAZARD_WEIGHTS.get(category, 30.0)
    confidence_boost = round(min(max(max_confidence or 0.0, 0.0), 1.0) * 12.0, 2)
    area_boost = round(min(max(total_area_ratio, 0.0), 0.5) / 0.5 * 15.0, 2)
    cluster_boost = round(min(max(nearby_count, 0) * 8.0, 20.0), 2)

    total = round(min(base_score + confidence_boost + area_boost + cluster_boost, 100.0), 2)
    return SeverityBreakdown(
        base_score=base_score,
        confidence_boost=confidence_boost,
        area_boost=area_boost,
        cluster_boost=cluster_boost,
        total_score=total,
        priority=score_to_priority(total),
    )

