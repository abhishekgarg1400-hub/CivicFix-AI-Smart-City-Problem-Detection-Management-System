import io
from dataclasses import dataclass
from typing import Any

from PIL import Image

from app.models.enums import IssueCategory, IssuePriority

CATEGORY_BASE_SEVERITY: dict[IssueCategory, float] = {
    IssueCategory.WATER_LEAK: 70.0,
    IssueCategory.DRAINAGE_BLOCKAGE: 65.0,
    IssueCategory.POTHOLE: 60.0,
    IssueCategory.BROKEN_STREETLIGHT: 55.0,
    IssueCategory.DAMAGED_SIGN: 45.0,
    IssueCategory.GARBAGE_DUMP: 40.0,
    IssueCategory.OTHER: 30.0,
}


@dataclass(frozen=True)
class BaselineAnalysisResult:
    category: IssueCategory
    severity_score: float
    priority: IssuePriority
    confidence: float | None
    detections: dict[str, Any]
    image_phash: str | None


def compute_dhash(raw_bytes: bytes, hash_size: int = 8) -> str:
    """Compute a 64-bit difference hash (dHash) hex string from image bytes."""
    with Image.open(io.BytesIO(raw_bytes)) as img:
        gray = img.convert("L").resize((hash_size + 1, hash_size), Image.Resampling.LANCZOS)
        pixels = list(gray.tobytes())
    bits = []
    width = hash_size + 1
    for row in range(hash_size):
        row_start = row * width
        for col in range(hash_size):
            bits.append("1" if pixels[row_start + col] > pixels[row_start + col + 1] else "0")
    return f"{int(''.join(bits), 2):016x}"


def score_to_priority(score: float) -> IssuePriority:
    """Map numeric severity score (0-100) to priority tier."""
    if score >= 85.0:
        return IssuePriority.CRITICAL
    if score >= 65.0:
        return IssuePriority.HIGH
    if score >= 35.0:
        return IssuePriority.MEDIUM
    return IssuePriority.LOW


def analyze_issue_baseline(
    category: IssueCategory,
    raw_bytes: bytes | None = None,
    nearby_count: int = 0,
) -> BaselineAnalysisResult:
    """Baseline deterministic severity and image hash computation (upgraded with YOLO in Step 4)."""
    base = CATEGORY_BASE_SEVERITY.get(category, 30.0)
    cluster_boost = min(nearby_count * 10.0, 25.0)
    severity = min(round(base + cluster_boost, 2), 100.0)
    phash = compute_dhash(raw_bytes) if raw_bytes else None

    return BaselineAnalysisResult(
        category=category,
        severity_score=severity,
        priority=score_to_priority(severity),
        confidence=None,
        detections={"engine": "baseline-v1", "objects": []},
        image_phash=phash,
    )

