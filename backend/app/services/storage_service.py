import io
import uuid
from dataclasses import dataclass
from pathlib import Path

from fastapi import HTTPException, UploadFile, status
from PIL import Image, UnidentifiedImageError

from app.core.config import settings

ALLOWED_IMAGE_MIME_TYPES = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}


@dataclass(frozen=True)
class StoredImage:
    relative_path: str
    absolute_path: Path
    mime_type: str
    size_bytes: int
    raw_bytes: bytes


async def validate_and_save_image(
    upload: UploadFile,
    subfolder: str,
    upload_root: str | None = None,
) -> StoredImage:
    """Validate an uploaded image file and persist it under the configured upload directory."""
    content_type = (upload.content_type or "").lower()
    if content_type not in ALLOWED_IMAGE_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Allowed types: JPEG, PNG, WEBP.",
        )

    raw_bytes = await upload.read()
    size_bytes = len(raw_bytes)
    if size_bytes == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty.",
        )
    if size_bytes > settings.max_upload_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Image exceeds maximum allowed size of {settings.max_upload_size_mb} MB.",
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img.verify()
    except (UnidentifiedImageError, OSError, ModuleNotFoundError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is not a valid image.",
        ) from exc

    ext = ALLOWED_IMAGE_MIME_TYPES[content_type]
    root = Path(upload_root or settings.upload_dir)
    target_dir = root / subfolder
    target_dir.mkdir(parents=True, exist_ok=True)

    filename = f"{uuid.uuid4()}.{ext}"
    abs_path = target_dir / filename
    abs_path.write_bytes(raw_bytes)

    rel_path = f"{subfolder}/{filename}".replace("\\", "/")
    return StoredImage(
        relative_path=rel_path,
        absolute_path=abs_path,
        mime_type=content_type,
        size_bytes=size_bytes,
        raw_bytes=raw_bytes,
    )


def save_generated_png(
    png_bytes: bytes,
    subfolder: str,
    upload_root: str | None = None,
) -> StoredImage:
    """Persist server-generated PNG bytes (e.g. AI-annotated output) under the upload root."""
    root = Path(upload_root or settings.upload_dir)
    target_dir = root / subfolder
    target_dir.mkdir(parents=True, exist_ok=True)

    filename = f"{uuid.uuid4()}.png"
    abs_path = target_dir / filename
    abs_path.write_bytes(png_bytes)

    rel_path = f"{subfolder}/{filename}".replace("\\", "/")
    return StoredImage(
        relative_path=rel_path,
        absolute_path=abs_path,
        mime_type="image/png",
        size_bytes=len(png_bytes),
        raw_bytes=png_bytes,
    )

