from datetime import date, datetime, timezone
from typing import Any, Optional

from core.database import Base
from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column


class ResumeDrafts(Base):
    __tablename__ = 'resume_drafts'
    __table_args__ = {"extend_existing": True}

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True, nullable=False, autoincrement=True)
    access_token_hash: Mapped[str] = mapped_column(String, nullable=False)
    notes: Mapped[str] = mapped_column(Text, nullable=False)
    answers_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    resume_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    contact_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    selected_layout: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    available_layouts: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    detected_language: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    pending_questions_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    paid: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    paid_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
