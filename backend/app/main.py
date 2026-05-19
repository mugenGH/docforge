"""
QuoteForge FastAPI application.

Routes
------
POST   /templates                  Upload .docx, run analyzer, store template
PATCH  /templates/{id}             Update field schema
GET    /templates                  List all templates
GET    /templates/{id}             Get single template
POST   /templates/{id}/generate    Fill template, produce output doc
POST   /templates/{id}/parse-notes Extract fields from freeform notes
GET    /documents                  List all generated documents
GET    /documents/{id}/download    Download output file (docx or pdf)
GET    /settings                   Read runtime LLM settings
PUT    /settings                   Update runtime LLM settings
POST   /settings/test-llm          Test the current Anthropic credentials
"""

import uuid
from pathlib import Path
from typing import Any

from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Depends, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db, create_tables
from .models import Template, GeneratedDoc
from .schemas import (
    TemplateResponse,
    TemplateUpdateRequest,
    GenerateRequest,
    GeneratedDocResponse,
    ParseNotesRequest,
    ParseNotesResponse,
    AppSettingsResponse,
    AppSettingsUpdateRequest,
)
from .llm.client import _resolve as _resolve_llm
from .storage import LocalStorage, get_storage
from .docx.fill_engine import fill
from .docx.pdf import docx_to_pdf
from .llm.parse_notes import parse as parse_notes
from .settings_store import load as load_runtime_settings, save as save_runtime_settings


app = FastAPI(title="QuoteForge", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    create_tables()
    _seed_sample_templates()


# ── Seeding helpers ────────────────────────────────────────────────────────────

def _seed_sample_templates() -> None:
    """Pre-load sample fixture templates on first startup."""
    from .db import SessionLocal

    fixtures_dir = Path(__file__).parent.parent / "tests" / "fixtures"
    sample_path = fixtures_dir / "sample_quote.docx"
    if not sample_path.exists():
        return

    db = SessionLocal()
    try:
        existing = db.query(Template).filter(Template.name == "Sample Document").first()
        if existing:
            return

        storage = LocalStorage(settings.STORAGE_DIR)
        # Save original
        orig_bytes = sample_path.read_bytes()
        orig_filename = f"orig_{uuid.uuid4().hex}.docx"
        orig_path = storage.save(orig_bytes, orig_filename)

        # Use sample as tokenized too (it already has tokens)
        tok_filename = f"tokenized_{uuid.uuid4().hex}.docx"
        tok_path = storage.save(orig_bytes, tok_filename)

        sample_schema = {
            "fields": [
                {"name": "client_name", "label": "Client Name", "type": "text"},
                {"name": "doc_date", "label": "Date", "type": "date"},
                {"name": "grand_total", "label": "Grand Total", "type": "number"},
            ],
            "line_items": {
                "token_row_marker": "{{li_description}}",
                "columns": [
                    {"name": "li_description", "label": "Description", "type": "text"},
                    {"name": "li_qty", "label": "Qty", "type": "number"},
                    {"name": "li_rate", "label": "Rate", "type": "number"},
                    {"name": "li_amount", "label": "Amount", "type": "number"},
                ],
            },
        }

        template = Template(
            id=str(uuid.uuid4()),
            name="Sample Document",
            original_docx_path=orig_path,
            tokenized_docx_path=tok_path,
            field_schema=sample_schema,
        )
        db.add(template)
        db.commit()
    finally:
        db.close()


# ── Template routes ────────────────────────────────────────────────────────────

@app.post("/templates", response_model=TemplateResponse, status_code=201)
async def create_template(
    file: UploadFile = File(...),
    name: str = Form(...),
    db: Session = Depends(get_db),
    storage: LocalStorage = Depends(get_storage),
) -> Any:
    """Upload a .docx quotation template; analyze it; store both files."""
    if not file.filename or not file.filename.endswith(".docx"):
        raise HTTPException(status_code=400, detail="Only .docx files are accepted")

    file_bytes = await file.read()
    orig_filename = f"orig_{uuid.uuid4().hex}.docx"
    orig_path = storage.save(file_bytes, orig_filename)

    try:
        from .docx.analyzer import analyze
        field_schema, structure_md, tokenized_path = analyze(orig_path, settings.STORAGE_DIR)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Analysis failed: {exc}")

    template = Template(
        id=str(uuid.uuid4()),
        name=name,
        original_docx_path=orig_path,
        tokenized_docx_path=tokenized_path,
        field_schema=field_schema,
        structure_md=structure_md,
    )
    db.add(template)
    db.commit()
    db.refresh(template)
    return template


@app.patch("/templates/{template_id}", response_model=TemplateResponse)
def update_template(
    template_id: str,
    body: TemplateUpdateRequest,
    db: Session = Depends(get_db),
) -> Any:
    """Update the field schema for a template."""
    template = db.get(Template, template_id)
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")
    template.field_schema = body.field_schema
    db.commit()
    db.refresh(template)
    return template


@app.get("/templates", response_model=list[TemplateResponse])
def list_templates(db: Session = Depends(get_db)) -> Any:
    """Return all templates."""
    return db.query(Template).order_by(Template.created_at.desc()).all()


@app.get("/templates/{template_id}", response_model=TemplateResponse)
def get_template(template_id: str, db: Session = Depends(get_db)) -> Any:
    """Return a single template."""
    template = db.get(Template, template_id)
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")
    return template


@app.post("/templates/{template_id}/generate", response_model=GeneratedDocResponse, status_code=201)
def generate_document(
    template_id: str,
    body: GenerateRequest,
    db: Session = Depends(get_db),
    storage: LocalStorage = Depends(get_storage),
) -> Any:
    """Fill a template with field values and line items; produce output files."""
    template = db.get(Template, template_id)
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")

    li_schema = template.field_schema.get("line_items") or {}
    token_row_marker = li_schema.get("token_row_marker", "{{li_description}}")

    try:
        output_bytes = fill(
            template.tokenized_docx_path,
            body.field_values,
            body.line_items,
            token_row_marker=token_row_marker,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Fill engine error: {exc}")

    out_filename = f"out_{uuid.uuid4().hex}.docx"
    out_path = storage.save(output_bytes, out_filename)

    # Attempt PDF conversion (optional; not fatal if LibreOffice missing)
    pdf_path: str | None = None
    try:
        pdf = docx_to_pdf(out_path, Path(out_path).parent)
        pdf_path = str(pdf)
    except RuntimeError:
        pass  # LibreOffice not available

    doc = GeneratedDoc(
        id=str(uuid.uuid4()),
        template_id=template_id,
        field_values=body.field_values,
        output_docx_path=out_path,
        output_pdf_path=pdf_path,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return doc


@app.post("/templates/{template_id}/generate-from-input", response_model=GeneratedDocResponse, status_code=201)
async def generate_from_input(
    template_id: str,
    content: str = Form(""),
    file: UploadFile | None = File(None),
    db: Session = Depends(get_db),
    storage: LocalStorage = Depends(get_storage),
) -> Any:
    """
    One-shot: give the AI any content (text + optional file) → get a filled document.

    The AI reads the template structure and the user's content, generates values
    for every field in the template, then the fill engine produces the document.
    No manual form filling required.
    """
    template = db.get(Template, template_id)
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")

    # Build combined input text
    combined = content.strip()
    if file and file.filename:
        from .docx.extract_text import extract_text
        try:
            file_bytes = await file.read()
            extracted = extract_text(file_bytes, file.filename)
            if extracted.strip():
                combined = (combined + "\n\n" + extracted).strip() if combined else extracted
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Could not read file: {exc}")

    if not combined:
        raise HTTPException(
            status_code=400,
            detail="Provide at least one of: 'content' text or a file upload.",
        )

    # AI generates complete field values
    try:
        result = parse_notes(combined, template.field_schema, template.structure_md or "")
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"AI generation failed: {exc}")

    field_values = result.get("field_values", {})
    line_items = result.get("line_items", [])

    # Fill the document
    li_schema = template.field_schema.get("line_items") or {}
    token_row_marker = li_schema.get("token_row_marker", "{{li_description}}")

    try:
        output_bytes = fill(
            template.tokenized_docx_path,
            field_values,
            line_items,
            token_row_marker=token_row_marker,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Fill engine error: {exc}")

    out_filename = f"out_{uuid.uuid4().hex}.docx"
    out_path = storage.save(output_bytes, out_filename)

    pdf_path: str | None = None
    try:
        pdf = docx_to_pdf(out_path, Path(out_path).parent)
        pdf_path = str(pdf)
    except RuntimeError:
        pass

    doc = GeneratedDoc(
        id=str(uuid.uuid4()),
        template_id=template_id,
        field_values=field_values,
        output_docx_path=out_path,
        output_pdf_path=pdf_path,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return doc


@app.post("/templates/{template_id}/parse-notes", response_model=ParseNotesResponse)
async def parse_notes_endpoint(
    template_id: str,
    notes: str = Form(""),
    file: UploadFile | None = File(None),
    db: Session = Depends(get_db),
) -> Any:
    """
    Generate field values from any user-supplied input.

    Accepts multipart/form-data with:
    - `notes` (text, optional) — pasted text, brief, or rough notes
    - `file`  (optional)       — .txt, .md, .docx, or .pdf source document

    If both are provided, they are combined. The LLM generates professional
    content for every template field, expanding sparse input as needed.
    """
    template = db.get(Template, template_id)
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")

    # Build combined input text
    combined = notes.strip()

    if file and file.filename:
        from .docx.extract_text import extract_text
        try:
            file_bytes = await file.read()
            extracted = extract_text(file_bytes, file.filename)
            if extracted.strip():
                combined = (combined + "\n\n" + extracted).strip() if combined else extracted
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Could not read file: {exc}")

    if not combined:
        raise HTTPException(
            status_code=400,
            detail="Provide at least one of: 'notes' text or a file upload.",
        )

    try:
        result = parse_notes(combined, template.field_schema, template.structure_md or "")
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Content generation failed: {exc}")

    return result


# ── Document list ──────────────────────────────────────────────────────────────

@app.get("/documents", response_model=list[GeneratedDocResponse])
def list_documents(db: Session = Depends(get_db)) -> Any:
    """Return all generated documents ordered by most recent first."""
    return db.query(GeneratedDoc).order_by(GeneratedDoc.created_at.desc()).limit(100).all()


# ── Document download ──────────────────────────────────────────────────────────

@app.get("/documents/{doc_id}/download")
def download_document(
    doc_id: str,
    format: str = Query("docx", regex="^(docx|pdf)$"),
    db: Session = Depends(get_db),
) -> FileResponse:
    """Download an output document as .docx or .pdf."""
    doc = db.get(GeneratedDoc, doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    if format == "pdf":
        if not doc.output_pdf_path or not Path(doc.output_pdf_path).exists():
            # Try to generate on demand
            try:
                pdf = docx_to_pdf(doc.output_docx_path, Path(doc.output_docx_path).parent)
                doc.output_pdf_path = str(pdf)
                db.commit()
            except RuntimeError as exc:
                raise HTTPException(
                    status_code=503,
                    detail=f"PDF conversion unavailable: {exc}",
                )
        file_path = doc.output_pdf_path
        media_type = "application/pdf"
        suffix = ".pdf"
    else:
        file_path = doc.output_docx_path
        media_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        suffix = ".docx"

    if not Path(file_path).exists():
        raise HTTPException(status_code=404, detail="File not found on disk")

    return FileResponse(
        path=file_path,
        media_type=media_type,
        filename=f"doc_{doc_id[:8]}{suffix}",
    )


# ── App settings ───────────────────────────────────────────────────────────────

VALID_PROVIDERS = {"anthropic", "openai", "custom"}


@app.get("/settings", response_model=AppSettingsResponse)
def get_app_settings() -> Any:
    """Return current LLM settings (never exposes the raw API key)."""
    cfg = _resolve_llm()
    return {
        "provider": cfg["provider"],
        "model": cfg["model"],
        "base_url": cfg["base_url"],
        "api_key_set": bool(cfg["api_key"]),
    }


@app.put("/settings", response_model=AppSettingsResponse)
def update_app_settings(body: AppSettingsUpdateRequest) -> Any:
    """Persist provider/model/key/base_url to runtime_settings.json."""
    updates: dict = {}
    if body.provider is not None:
        if body.provider not in VALID_PROVIDERS:
            raise HTTPException(status_code=400, detail=f"Unknown provider: {body.provider}")
        updates["provider"] = body.provider
    if body.model:
        updates["model"] = body.model
    if body.api_key:
        updates["api_key"] = body.api_key
    if body.base_url is not None:
        updates["base_url"] = body.base_url or None
    if updates:
        save_runtime_settings(updates)
    return get_app_settings()


@app.post("/settings/test-llm")
def test_llm_connection() -> dict:
    """Send a minimal request to verify the current credentials work."""
    from .llm.client import get_llm_client

    try:
        client = get_llm_client()
        result = client.complete(
            system="Reply with exactly: ok",
            user="ping",
        )
        return {"ok": True, "response": result.strip()}
    except Exception as exc:
        msg = str(exc)
        if "auth" in msg.lower() or "api key" in msg.lower() or "401" in msg:
            return {"ok": False, "error": "Invalid API key — check your credentials."}
        return {"ok": False, "error": msg}
