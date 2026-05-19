"""SQLAlchemy ORM models."""

import uuid
from datetime import datetime, timezone
from sqlalchemy import String, JSON, Text, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .db import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _now() -> datetime:
    return datetime.now(timezone.utc)


class Template(Base):
    __tablename__ = "templates"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String, nullable=False)
    original_docx_path: Mapped[str] = mapped_column(String, nullable=False)
    tokenized_docx_path: Mapped[str] = mapped_column(String, nullable=False)
    field_schema: Mapped[dict] = mapped_column(JSON, nullable=False)
    structure_md: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    documents: Mapped[list["GeneratedDoc"]] = relationship(
        "GeneratedDoc", back_populates="template", cascade="all, delete-orphan"
    )


class GeneratedDoc(Base):
    __tablename__ = "generated_docs"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_uuid)
    template_id: Mapped[str] = mapped_column(String, ForeignKey("templates.id"), nullable=False)
    field_values: Mapped[dict] = mapped_column(JSON, nullable=False)
    output_docx_path: Mapped[str] = mapped_column(String, nullable=False)
    output_pdf_path: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    template: Mapped["Template"] = relationship("Template", back_populates="documents")
