from app.models.enums import IssueCategory

# Maps custom civic-defect labels and relevant COCO classes to CivicFix categories.
CIVIC_LABEL_MAP: dict[str, IssueCategory] = {
    # Custom civic model labels
    "pothole": IssueCategory.POTHOLE,
    "road_crack": IssueCategory.POTHOLE,
    "crack": IssueCategory.POTHOLE,
    "garbage": IssueCategory.GARBAGE_DUMP,
    "garbage_dump": IssueCategory.GARBAGE_DUMP,
    "trash": IssueCategory.GARBAGE_DUMP,
    "litter": IssueCategory.GARBAGE_DUMP,
    "streetlight": IssueCategory.BROKEN_STREETLIGHT,
    "broken_streetlight": IssueCategory.BROKEN_STREETLIGHT,
    "water_leak": IssueCategory.WATER_LEAK,
    "puddle": IssueCategory.WATER_LEAK,
    "damaged_sign": IssueCategory.DAMAGED_SIGN,
    "road_sign": IssueCategory.DAMAGED_SIGN,
    "drainage": IssueCategory.DRAINAGE_BLOCKAGE,
    "drainage_blockage": IssueCategory.DRAINAGE_BLOCKAGE,
    "manhole": IssueCategory.DRAINAGE_BLOCKAGE,
    # Standard COCO labels (used when running stock yolov8n.pt weights)
    "stop sign": IssueCategory.DAMAGED_SIGN,
    "traffic light": IssueCategory.BROKEN_STREETLIGHT,
    "fire hydrant": IssueCategory.WATER_LEAK,
    "bottle": IssueCategory.GARBAGE_DUMP,
    "cup": IssueCategory.GARBAGE_DUMP,
    "wine glass": IssueCategory.GARBAGE_DUMP,
    "backpack": IssueCategory.GARBAGE_DUMP,
    "suitcase": IssueCategory.GARBAGE_DUMP,
}

CATEGORY_HAZARD_WEIGHTS: dict[IssueCategory, float] = {
    IssueCategory.WATER_LEAK: 66.0,
    IssueCategory.DRAINAGE_BLOCKAGE: 62.0,
    IssueCategory.POTHOLE: 60.0,
    IssueCategory.BROKEN_STREETLIGHT: 52.0,
    IssueCategory.DAMAGED_SIGN: 44.0,
    IssueCategory.GARBAGE_DUMP: 40.0,
    IssueCategory.OTHER: 30.0,
}


def map_label_to_category(raw_label: str) -> IssueCategory | None:
    """Map a raw YOLO or CV label to a CivicFix IssueCategory if relevant."""
    return CIVIC_LABEL_MAP.get(raw_label.strip().lower())

