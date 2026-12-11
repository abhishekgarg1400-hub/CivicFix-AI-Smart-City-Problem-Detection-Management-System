from enum import StrEnum


class UserRole(StrEnum):
    CITIZEN = "citizen"
    ADMIN = "admin"
    FIELD_WORKER = "field_worker"


class IssueCategory(StrEnum):
    POTHOLE = "pothole"
    GARBAGE_DUMP = "garbage_dump"
    BROKEN_STREETLIGHT = "broken_streetlight"
    WATER_LEAK = "water_leak"
    DAMAGED_SIGN = "damaged_sign"
    DRAINAGE_BLOCKAGE = "drainage_blockage"
    OTHER = "other"


class IssueStatus(StrEnum):
    REPORTED = "reported"
    TRIAGED = "triaged"
    DUPLICATE = "duplicate"
    ASSIGNED = "assigned"
    IN_PROGRESS = "in_progress"
    RESOLVED = "resolved"
    REJECTED = "rejected"


class IssuePriority(StrEnum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class MediaType(StrEnum):
    REPORT_ORIGINAL = "report_original"
    AI_ANNOTATED = "ai_annotated"
    RESOLUTION_PROOF = "resolution_proof"

