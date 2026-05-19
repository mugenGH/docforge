"""
Analyzer: extract document structure, call LLM, inject {{token}} placeholders.

Pipeline
--------
1. Extract FULL text representation of the .docx via introspect.py (no truncation).
2. Call the LLM with ANALYSIS_SYSTEM prompt. It returns a single JSON with:
   - field_schema: every variable field across the entire document, each with an
     `original_value` — the exact text currently in the document for that slot.
   - structure_md: a plain-language description of the document for later LLM calls.
3. Validate. Retry once on failure.
4. Inject {{token}} placeholders into a copy of the document by finding the exact
   original_value text and replacing it with the token. This is precise and reliable
   because the LLM told us exactly what text to find.
5. Save the tokenized copy and return (field_schema, structure_md, path).
"""

import copy
import io
import json
import re
import uuid
from pathlib import Path

from docx import Document

from .introspect import extract_text_repr
from ..llm.client import get_llm_client
from ..llm.prompts import ANALYSIS_SYSTEM


WNS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


# ── JSON parsing helpers ───────────────────────────────────────────────────────

def _parse_llm_json(text: str) -> dict:
    text = re.sub(r"^```(?:json)?\s*", "", text.strip(), flags=re.MULTILINE)
    text = re.sub(r"```\s*$", "", text.strip(), flags=re.MULTILINE)
    return json.loads(text.strip())


def _validate_schema(schema: dict) -> None:
    if "fields" not in schema or not isinstance(schema["fields"], list):
        raise ValueError("Schema missing 'fields' list")
    for f in schema["fields"]:
        for key in ("name", "label", "type"):
            if key not in f:
                raise ValueError(f"Field missing '{key}': {f}")
    li = schema.get("line_items")
    if li is not None:
        if "token_row_marker" not in li or "columns" not in li:
            raise ValueError("line_items missing 'token_row_marker' or 'columns'")


def _validate_response(payload: dict) -> tuple[dict, str]:
    if "field_schema" in payload and "structure_md" in payload:
        field_schema = payload["field_schema"]
        structure_md = str(payload["structure_md"]).strip()
    else:
        field_schema = payload
        structure_md = ""

    _validate_schema(field_schema)

    if not structure_md:
        raise ValueError("structure_md is missing or empty")

    return field_schema, structure_md


# ── Exact-text token injection ─────────────────────────────────────────────────

def _paragraph_full_text(paragraph) -> str:
    return "".join(r.text for r in paragraph.runs)


def _inject_exact_in_paragraph(paragraph, original_value: str, token: str) -> bool:
    """
    Replace *original_value* with *token* in *paragraph*.

    Handles run-splitting: if the value is spread across multiple runs, we
    consolidate into run[0] (preserving its formatting) then replace.
    Returns True if replacement was made.
    """
    runs = paragraph.runs
    if not runs:
        return False

    full = _paragraph_full_text(paragraph)
    if original_value not in full:
        return False

    new_text = full.replace(original_value, token, 1)
    runs[0].text = new_text
    for r in runs[1:]:
        r.text = ""
    return True


def _inject_token_everywhere(doc: Document, original_value: str, token: str) -> bool:
    """
    Search every paragraph and table cell for *original_value* and replace with *token*.
    Returns True if at least one replacement was made.
    """
    if not original_value or not original_value.strip():
        return False

    replaced = False

    for para in doc.paragraphs:
        if _inject_exact_in_paragraph(para, original_value, token):
            replaced = True
            break  # only replace first occurrence for scalar fields

    if not replaced:
        for table in doc.tables:
            for row in table.rows:
                for cell in row.cells:
                    for para in cell.paragraphs:
                        if _inject_exact_in_paragraph(para, original_value, token):
                            replaced = True
                            break
                    if replaced:
                        break
                if replaced:
                    break
            if replaced:
                break

    return replaced


def _inject_line_item_tokens(doc: Document, schema: dict) -> None:
    """
    Find the data row in the line-items table and inject column tokens.

    Uses the original_value from each column to locate the exact cell content,
    falling back to column-position injection if values are not found.
    """
    li = schema.get("line_items")
    if not li:
        return

    columns = li.get("columns", [])
    if not columns:
        return

    column_labels = [c["label"].lower() for c in columns]

    for table in doc.tables:
        if len(table.rows) < 2:
            continue

        # Find the data row — skip rows that look like headers
        data_row = None
        for row in table.rows:
            cell_texts = [
                "".join(
                    t.text or ""
                    for t in cell._tc.findall(f".//{{{WNS}}}t")
                ).strip().lower()
                for cell in row.cells
            ]
            matched_headers = sum(
                1 for ct in cell_texts if any(lbl in ct for lbl in column_labels)
            )
            if matched_headers >= max(1, len(column_labels) - 1):
                continue  # looks like a header row
            data_row = row
            break

        if data_row is None:
            continue

        cells = data_row.cells
        for i, col in enumerate(columns):
            if i >= len(cells):
                break
            cell = cells[i]
            token = f"{{{{{col['name']}}}}}"
            original = col.get("original_value", "").strip()

            replaced = False
            if original:
                for para in cell.paragraphs:
                    if _inject_exact_in_paragraph(para, original, token):
                        replaced = True
                        break

            if not replaced:
                # Position fallback: replace whatever is in the cell
                for para in cell.paragraphs:
                    runs = para.runs
                    if runs:
                        runs[0].text = token
                        for r in runs[1:]:
                            r.text = ""
                        replaced = True
                        break

        return  # processed first matching table


# ── Main entry point ───────────────────────────────────────────────────────────

def analyze(docx_path: str | Path, storage_dir: str | Path = "./storage") -> tuple[dict, str, str]:
    """
    Analyze a quotation .docx, call LLM to get field schema + structure_md, inject tokens.

    Returns
    -------
    (field_schema, structure_md, tokenized_docx_path)
    """
    docx_path = Path(docx_path)
    storage_dir = Path(storage_dir)
    storage_dir.mkdir(parents=True, exist_ok=True)

    text_repr = extract_text_repr(docx_path)

    client = get_llm_client()
    user_msg = (
        "Analyze this document — scan EVERY paragraph and table cell across ALL pages. "
        "Return the JSON with field_schema (including original_value for every field) and structure_md.\n\n"
        f"{text_repr}"
    )

    def _attempt(extra: str = "") -> tuple[dict, str]:
        raw = client.complete(system=ANALYSIS_SYSTEM, user=user_msg + extra)
        payload = _parse_llm_json(raw)
        return _validate_response(payload)

    try:
        field_schema, structure_md = _attempt()
    except (json.JSONDecodeError, ValueError) as exc:
        try:
            field_schema, structure_md = _attempt(
                f"\n\nPrevious attempt failed: {exc}. "
                "Return ONLY valid JSON with keys 'field_schema' and 'structure_md'. "
                "Every field MUST have original_value set to the exact text in the document."
            )
        except (json.JSONDecodeError, ValueError) as exc2:
            raise RuntimeError(f"LLM returned invalid response after retry: {exc2}") from exc2

    # Inject tokens using exact original_value matching
    doc = Document(str(docx_path))

    for field in field_schema.get("fields", []):
        original = field.get("original_value", "").strip()
        token = f"{{{{{field['name']}}}}}"
        if original:
            _inject_token_everywhere(doc, original, token)

    _inject_line_item_tokens(doc, field_schema)

    token_filename = f"tokenized_{uuid.uuid4().hex}.docx"
    token_path = storage_dir / token_filename
    doc.save(str(token_path))

    return field_schema, structure_md, str(token_path)
