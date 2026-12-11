import io
import uuid
from dataclasses import dataclass

import imagehash
from PIL import Image

from app.models.issue import Issue
from app.services.geo_service import haversine_meters


@dataclass(frozen=True)
class DuplicateMatchResult:
    is_duplicate: bool
    duplicate_of_id: uuid.UUID | None
    hash_distance: int | None
    spatial_distance_m: float | None


def compute_perceptual_hash(raw_bytes: bytes) -> str:
    """Compute a 64-bit perceptual hash (pHash) hex string for visual similarity checks."""
    with Image.open(io.BytesIO(raw_bytes)) as img:
        phash = imagehash.phash(img.convert("RGB"))
    return str(phash)


def hex_hamming_distance(hash_a: str | None, hash_b: str | None) -> int:
    """Compute Hamming distance between two hex perceptual hashes."""
    if not hash_a or not hash_b or len(hash_a) != len(hash_b):
        return 64
    return (int(hash_a, 16) ^ int(hash_b, 16)).bit_count()


def find_visual_spatial_duplicate(
    image_phash: str | None,
    latitude: float,
    longitude: float,
    nearby_open_issues: list[Issue],
    max_hamming_distance: int = 8,
) -> DuplicateMatchResult:
    """Match an incoming report against nearby open issues using pHash similarity."""
    if not image_phash or not nearby_open_issues:
        return DuplicateMatchResult(
            is_duplicate=False,
            duplicate_of_id=None,
            hash_distance=None,
            spatial_distance_m=None,
        )

    best_issue: Issue | None = None
    best_dist = 64
    for candidate in nearby_open_issues:
        dist = hex_hamming_distance(image_phash, candidate.image_phash)
        if dist < best_dist:
            best_dist = dist
            best_issue = candidate

    if best_issue is not None and best_dist <= max_hamming_distance:
        spatial_m = round(
            haversine_meters(latitude, longitude, best_issue.latitude, best_issue.longitude), 2
        )
        return DuplicateMatchResult(
            is_duplicate=True,
            duplicate_of_id=best_issue.id,
            hash_distance=best_dist,
            spatial_distance_m=spatial_m,
        )

    return DuplicateMatchResult(
        is_duplicate=False,
        duplicate_of_id=None,
        hash_distance=best_dist if nearby_open_issues else None,
        spatial_distance_m=None,
    )

