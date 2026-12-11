import io
from dataclasses import dataclass
from threading import Lock
from typing import Any

import cv2
import numpy as np
from PIL import Image

from app.ai.labels import map_label_to_category
from app.core.config import settings
from app.models.enums import IssueCategory


@dataclass(frozen=True)
class DetectedRegion:
    raw_label: str
    mapped_category: IssueCategory | None
    confidence: float
    bbox_xyxy: list[int]
    area_ratio: float
    source: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "raw_label": self.raw_label,
            "mapped_category": self.mapped_category.value if self.mapped_category else None,
            "confidence": round(self.confidence, 4),
            "bbox_xyxy": self.bbox_xyxy,
            "area_ratio": round(self.area_ratio, 4),
            "source": self.source,
        }


@dataclass(frozen=True)
class DetectionOutput:
    engine: str
    model_loaded: bool
    model_error: str | None
    predicted_category: IssueCategory | None
    confidence: float | None
    total_area_ratio: float
    regions: list[DetectedRegion]
    annotated_png_bytes: bytes | None


class CivicDetector:
    """Runs Ultralytics YOLO inference paired with OpenCV surface-anomaly detection."""

    def __init__(self, model_path: str | None = None) -> None:
        self.model_path = model_path or settings.yolo_model_path
        self._model: Any = None
        self._load_error: str | None = None
        self._lock = Lock()

    def _get_model(self) -> Any:
        if self._model is not None or self._load_error is not None:
            return self._model
        with self._lock:
            if self._model is not None or self._load_error is not None:
                return self._model
            try:
                from ultralytics import YOLO

                self._model = YOLO(self.model_path)
            except Exception as exc:
                self._load_error = str(exc)
        return self._model

    def _detect_surface_anomalies(self, img_bgr: np.ndarray) -> list[DetectedRegion]:
        """Detect dark high-contrast surface depressions/anomalies (e.g. potholes) via OpenCV."""
        height, width = img_bgr.shape[:2]
        if height < 80 or width < 80:
            return []

        gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
        if float(np.std(gray)) < 12.0:
            return []

        blurred = cv2.GaussianBlur(gray, (7, 7), 0)
        mean_val = float(np.mean(blurred))
        dark_thresh = max(15, int(mean_val * 0.62))
        _, dark_mask = cv2.threshold(blurred, dark_thresh, 255, cv2.THRESH_BINARY_INV)

        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
        cleaned = cv2.morphologyEx(dark_mask, cv2.MORPH_CLOSE, kernel)
        cleaned = cv2.morphologyEx(cleaned, cv2.MORPH_OPEN, kernel)

        contours, _ = cv2.findContours(cleaned, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        img_area = float(height * width)
        edges = cv2.Canny(blurred, 50, 150)

        regions: list[DetectedRegion] = []
        for cnt in contours:
            area = cv2.contourArea(cnt)
            area_ratio = area / img_area
            if area_ratio < 0.015 or area_ratio > 0.65:
                continue
            x, y, w, h = cv2.boundingRect(cnt)
            roi_edges = edges[y : y + h, x : x + w]
            edge_density = float(np.mean(roi_edges > 0))
            if edge_density < 0.02:
                continue

            roi_mean = float(np.mean(gray[y : y + h, x : x + w]))
            contrast = max(0.0, (mean_val - roi_mean) / max(mean_val, 1.0))
            conf = min(0.88, max(0.35, 0.35 + contrast * 0.5 + min(edge_density * 2.0, 0.25)))
            regions.append(
                DetectedRegion(
                    raw_label="surface_anomaly",
                    mapped_category=IssueCategory.POTHOLE,
                    confidence=round(conf, 4),
                    bbox_xyxy=[int(x), int(y), int(x + w), int(y + h)],
                    area_ratio=round(area_ratio, 4),
                    source="cv_surface",
                )
            )

        regions.sort(key=lambda r: r.confidence * r.area_ratio, reverse=True)
        return regions[:3]

    def _render_annotated_png(
        self, img_bgr: np.ndarray, regions: list[DetectedRegion]
    ) -> bytes | None:
        if not regions:
            return None
        canvas = img_bgr.copy()
        for region in regions:
            x1, y1, x2, y2 = region.bbox_xyxy
            is_civic = region.mapped_category is not None
            color = (34, 211, 238) if region.source == "yolo" else (59, 130, 246)
            if not is_civic:
                color = (148, 163, 184)
            cv2.rectangle(canvas, (x1, y1), (x2, y2), color, 2)
            label = f"{region.raw_label} {int(region.confidence * 100)}%"
            cv2.putText(
                canvas,
                label,
                (x1, max(18, y1 - 6)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.55,
                color,
                2,
                cv2.LINE_AA,
            )

        ok, encoded = cv2.imencode(".png", canvas)
        return encoded.tobytes() if ok else None

    def analyze(self, raw_bytes: bytes) -> DetectionOutput:
        """Run YOLO + CV surface analysis on raw image bytes."""
        with Image.open(io.BytesIO(raw_bytes)) as pil_img:
            rgb = np.array(pil_img.convert("RGB"))
        img_bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
        height, width = img_bgr.shape[:2]
        img_area = float(max(height * width, 1))

        regions: list[DetectedRegion] = []
        model = self._get_model()
        model_loaded = model is not None

        if model is not None:
            results = model.predict(source=rgb, conf=0.25, verbose=False)
            for res in results:
                names = res.names or {}
                if res.boxes is None:
                    continue
                for box in res.boxes:
                    cls_idx = int(box.cls.item())
                    raw_label = str(names.get(cls_idx, cls_idx))
                    conf = float(box.conf.item())
                    x1, y1, x2, y2 = [int(round(v)) for v in box.xyxy[0].tolist()]
                    box_area = max(0, x2 - x1) * max(0, y2 - y1)
                    regions.append(
                        DetectedRegion(
                            raw_label=raw_label,
                            mapped_category=map_label_to_category(raw_label),
                            confidence=conf,
                            bbox_xyxy=[x1, y1, x2, y2],
                            area_ratio=round(box_area / img_area, 4),
                            source="yolo",
                        )
                    )

        civic_yolo_hits = [r for r in regions if r.mapped_category is not None]
        if not civic_yolo_hits:
            regions.extend(self._detect_surface_anomalies(img_bgr))

        civic_hits = [r for r in regions if r.mapped_category is not None]
        predicted_category: IssueCategory | None = None
        top_confidence: float | None = None
        total_area_ratio = 0.0

        if civic_hits:
            best_hit = max(civic_hits, key=lambda r: r.confidence)
            predicted_category = best_hit.mapped_category
            top_confidence = round(best_hit.confidence, 4)
            total_area_ratio = round(min(sum(r.area_ratio for r in civic_hits), 1.0), 4)
        elif regions:
            top_confidence = round(max(r.confidence for r in regions), 4)

        annotated = self._render_annotated_png(img_bgr, regions)
        engine_name = "yolov8+cv-surface" if model_loaded else "cv-surface-fallback"

        return DetectionOutput(
            engine=engine_name,
            model_loaded=model_loaded,
            model_error=self._load_error,
            predicted_category=predicted_category,
            confidence=top_confidence,
            total_area_ratio=total_area_ratio,
            regions=regions,
            annotated_png_bytes=annotated,
        )


_detector_instance: CivicDetector | None = None


def get_civic_detector() -> CivicDetector:
    """Return a shared CivicDetector instance."""
    global _detector_instance
    if _detector_instance is None:
        _detector_instance = CivicDetector()
    return _detector_instance

