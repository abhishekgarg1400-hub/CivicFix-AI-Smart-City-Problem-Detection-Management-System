import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, DateTime, Enum, Float, ForeignKey, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.enums import IssueCategory, IssuePriority, IssueStatus
from app.models.types import PointGeography


class Issue(Base):
    """Reported smart-city infrastructure issue with geospatial & AI metadata."""

    __tablename__ = "issues"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    reporter_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    duplicate_of_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("issues.id", ondelete="SET NULL"), index=True, nullable=True
    )

    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)

    category: Mapped[IssueCategory] = mapped_column(
        Enum(IssueCategory, name="issue_category", values_callable=lambda x: [e.value for e in x]),
        default=IssueCategory.OTHER,
        index=True,
        nullable=False,
    )
    status: Mapped[IssueStatus] = mapped_column(
        Enum(IssueStatus, name="issue_status", values_callable=lambda x: [e.value for e in x]),
        default=IssueStatus.REPORTED,
        index=True,
        nullable=False,
    )
    priority: Mapped[IssuePriority] = mapped_column(
        Enum(IssuePriority, name="issue_priority", values_callable=lambda x: [e.value for e in x]),
        default=IssuePriority.MEDIUM,
        index=True,
        nullable=False,
    )

    severity_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    ai_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    ai_detections: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)

    latitude: Mapped[float] = mapped_column(Float, index=True, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, index=True, nullable=False)
    location: Mapped[str] = mapped_column(PointGeography, nullable=False)
    address: Mapped[str | None] = mapped_column(String(255), nullable=True)
    ward: Mapped[str | None] = mapped_column(String(80), index=True, nullable=True)
    image_phash: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), index=True, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
        nullable=False,
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    reporter = relationship("User", back_populates="reported_issues", foreign_keys=[reporter_id])
    duplicate_of = relationship("Issue", remote_side=[id], foreign_keys=[duplicate_of_id])
    media = relationship("IssueMedia", back_populates="issue", cascade="all, delete-orphan")
    assignments = relationship("Assignment", back_populates="issue", cascade="all, delete-orphan")
    status_history = relationship(
        "IssueStatusHistory",
        back_populates="issue",
        cascade="all, delete-orphan",
        order_by="IssueStatusHistory.created_at",
    )
    confirmations = relationship(
        "IssueConfirmation",
        back_populates="issue",
        cascade="all, delete-orphan",
    )
    comments = relationship(
        "IssueComment",
        back_populates="issue",
        cascade="all, delete-orphan",
        order_by="IssueComment.created_at",
    )

