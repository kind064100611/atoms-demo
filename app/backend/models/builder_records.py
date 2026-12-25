from datetime import date, datetime, timezone
from typing import Any, Optional

import sqlalchemy as _sqlalchemy
from core.database import Base
from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, JSON, String, Text
from sqlalchemy import Index
from sqlalchemy.orm import Mapped, mapped_column


class BuilderRecords(Base):
    __tablename__ = 'builder_records'
    __table_args__ = (Index('ix_builder_records_project_key_2a5a0cd64d', 'project_key', unique=False), Index('ix_builder_records_user_id', 'user_id', unique=False), {'extend_existing': True})

    project_key: Mapped[str] = mapped_column(String, nullable=False)
    record_key: Mapped[str] = mapped_column(String, nullable=False, unique=True)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    id: Mapped[int] = mapped_column(_sqlalchemy.Integer, primary_key=True, nullable=False, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
