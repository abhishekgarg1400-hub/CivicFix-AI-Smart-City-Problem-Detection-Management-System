from dataclasses import dataclass
from typing import Any

from app.ai.detector import DetectionOutput, get_civic_detector
from app.ai.duplicate import compute_perceptual_hash
from app.ai.severity import SeverityBreakdown, compute_severity
from app.models.enums import IssueCategory, IssuePriority


@dataclass(frozen=True)
class ImageStageResult:
    resolved_category: IssueCategory
    predicted_category: IssueCategory | None
    detection_out: DetectionOutput | None
    image_phash: str | None


@dataclass(frozen=True)
class FullAIAnalysis:
    category: IssueCategory
    predicted_category: IssueCategory | None
    severity_score: float
    priority: IssuePriority
    confidence: float | None
    detections: dict[str, Any]
    image_phash: str | None
    annotated_png_bytes: bytes | None
    severity_breakdown: SeverityBreakdown


def analyze_image_stage(
    requested_category: IssueCategory | None,
    raw_bytes: bytes | None,
) -> ImageStageResult:
    """Run image hashing and YOLO/CV detection to resolve the issue category first."""
    detection_out: DetectionOutput | None = None
    image_phash: str | None = None

    if raw_bytes:
        image_phash = compute_perceptual_hash(raw_bytes)
        detection_out = get_civic_detector().analyze(raw_bytes)

    predicted_category = detection_out.predicted_category if detection_out else None
    resolved_category = (
        requested_category
        if requested_category and requested_category != IssueCategory.OTHER
        else (predicted_category or requested_category or IssueCategory.OTHER)
    )

    return ImageStageResult(
        resolved_category=resolved_category,
        predicted_category=predicted_category,
        detection_out=detection_out,
        image_phash=image_phash,
    )


def finalize_ai_analysis(
    stage: ImageStageResult,
    nearby_count: int = 0,
) -> FullAIAnalysis:
    """Compute severity breakdown and assemble the final AI payload using nearby cluster count."""
    detection_out = stage.detection_out
    severity = compute_severity(
        category=stage.resolved_category,
        max_confidence=detection_out.confidence if detection_out else None,
        total_area_ratio=detection_out.total_area_ratio if detection_out else 0.0,
        nearby_count=nearby_count,
    )

    detections_payload: dict[str, Any] = {
        "engine": detection_out.engine if detection_out else "metadata-only",
        "model_loaded": detection_out.model_loaded if detection_out else False,
        "model_error": detection_out.model_error if detection_out else None,
        "predicted_category": (
            stage.predicted_category.value if stage.predicted_category else None
        ),
        "objects": [r.to_dict() for r in detection_out.regions] if detection_out else [],
        "severity_breakdown": {
            "base_score": severity.base_score,
            "confidence_boost": severity.confidence_boost,
            "area_boost": severity.area_boost,
            "cluster_boost": severity.cluster_boost,
            "total_score": severity.total_score,
        },
    }

    return FullAIAnalysis(
        category=stage.resolved_category,
        predicted_category=stage.predicted_category,
        severity_score=severity.total_score,
        priority=severity.priority,
        confidence=detection_out.confidence if detection_out else None,
        detections=detections_payload,
        image_phash=stage.image_phash,
        annotated_png_bytes=detection_out.annotated_png_bytes if detection_out else None,
        severity_breakdown=severity,
    )


def run_ai_pipeline(
    requested_category: IssueCategory | None,
    raw_bytes: bytes | None,
    nearby_count: int = 0,
) -> FullAIAnalysis:
    """Run YOLO + CV detection, perceptual hashing, and severity scoring."""
    stage = analyze_image_stage(requested_category=requested_category, raw_bytes=raw_bytes)
    return finalize_ai_analysis(stage=stage, nearby_count=nearby_count)
