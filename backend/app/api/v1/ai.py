import base64
import io

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from PIL import Image, UnidentifiedImageError
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.duplicate import find_visual_spatial_duplicate
from app.ai.pipeline import analyze_image_stage, finalize_ai_analysis
from app.api.deps import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.models.enums import IssueCategory
from app.models.user import User
from app.schemas.ai import AIPreviewResponse
from app.services.geo_service import find_nearby_open_issues
from app.services.storage_service import ALLOWED_IMAGE_MIME_TYPES

router = APIRouter(prefix="/ai", tags=["AI Detection"])


@router.post("/analyze-preview", response_model=AIPreviewResponse)
async def analyze_preview(
    image: UploadFile = File(...),
    category: IssueCategory | None = Form(default=None),
    latitude: float | None = Form(default=None, ge=-90.0, le=90.0),
    longitude: float | None = Form(default=None, ge=-180.0, le=180.0),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
) -> AIPreviewResponse:
    """Analyze an image with YOLO + CV surface detection and return a live preview."""
    content_type = (image.content_type or "").lower()
    if content_type not in ALLOWED_IMAGE_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Allowed types: JPEG, PNG, WEBP.",
        )

    raw_bytes = await image.read()
    if not raw_bytes or len(raw_bytes) > settings.max_upload_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image must be non-empty and within upload size limits.",
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img.verify()
    except (UnidentifiedImageError, OSError, ModuleNotFoundError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is not a valid image.",
        ) from exc

    stage = analyze_image_stage(requested_category=category, raw_bytes=raw_bytes)

    nearby_open = []
    if latitude is not None and longitude is not None:
        nearby_open = await find_nearby_open_issues(
            db=db,
            latitude=latitude,
            longitude=longitude,
            radius_meters=settings.duplicate_radius_meters,
            category=stage.resolved_category,
        )

    analysis = finalize_ai_analysis(stage=stage, nearby_count=len(nearby_open))

    dup_match = None
    if latitude is not None and longitude is not None and nearby_open:
        dup_match = find_visual_spatial_duplicate(
            image_phash=analysis.image_phash,
            latitude=latitude,
            longitude=longitude,
            nearby_open_issues=nearby_open,
        )

    annotated_b64 = (
        base64.b64encode(analysis.annotated_png_bytes).decode("ascii")
        if analysis.annotated_png_bytes
        else None
    )

    return AIPreviewResponse(
        engine=str(analysis.detections.get("engine", "unknown")),
        model_loaded=bool(analysis.detections.get("model_loaded", False)),
        predicted_category=analysis.predicted_category,
        resolved_category=analysis.category,
        severity_score=analysis.severity_score,
        priority=analysis.priority,
        confidence=analysis.confidence,
        detections=analysis.detections,
        image_phash=analysis.image_phash,
        potential_duplicate_id=dup_match.duplicate_of_id if dup_match else None,
        nearby_open_count=len(nearby_open),
        annotated_image_base64=annotated_b64,
    )

