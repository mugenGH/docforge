"""Pydantic request/response schemas."""

from datetime import datetime
from typing import Any
from pydantic import BaseModel


# ── Field schema shapes ────────────────────────────────────────────────────────

class FieldDef(BaseModel):
    name: str
    label: str
    type: str  # "text" | "date" | "number"


class LineItemsSchema(BaseModel):
    token_row_marker: str
    columns: list[FieldDef]


class FieldSchema(BaseModel):
    fields: list[FieldDef]
    line_items: LineItemsSchema | None = None


# ── Template schemas ───────────────────────────────────────────────────────────

class TemplateResponse(BaseModel):
    id: str
    name: str
    original_docx_path: str
    tokenized_docx_path: str
    field_schema: dict[str, Any]
    structure_md: str | None = None
    created_at: datetime

    class Config:
        from_attributes = True


class TemplateUpdateRequest(BaseModel):
    field_schema: dict[str, Any]


# ── Generate schemas ───────────────────────────────────────────────────────────

class GenerateRequest(BaseModel):
    field_values: dict[str, Any]
    line_items: list[dict[str, Any]] = []


class GeneratedDocResponse(BaseModel):
    id: str
    template_id: str
    field_values: dict[str, Any] = {}
    output_docx_path: str
    output_pdf_path: str | None = None
    created_at: datetime

    class Config:
        from_attributes = True


# ── App settings ──────────────────────────────────────────────────────────────

class AppSettingsResponse(BaseModel):
    provider: str
    model: str
    base_url: str | None = None
    api_key_set: bool


class AppSettingsUpdateRequest(BaseModel):
    provider: str | None = None
    model: str | None = None
    api_key: str | None = None
    base_url: str | None = None


# ── Notes parsing ──────────────────────────────────────────────────────────────

class ParseNotesRequest(BaseModel):
    notes: str = ""


class ParseNotesResponse(BaseModel):
    field_values: dict[str, Any]
    line_items: list[dict[str, Any]]
