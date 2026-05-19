"""
Fill engine: replace {{tokens}} in a tokenized .docx template.

This module is the core of QuoteForge.  It performs two kinds of replacement:

1. Scalar tokens  — {{client_name}}, {{quote_date}}, etc. — replaced in every
   paragraph in the document body and inside every table cell.

2. Line-item rows — a single marker row (identified by {{li_description}})
   is deep-copied once per line item, each copy has its tokens replaced with
   that item's values, and the original marker row is removed.

Design notes
------------
Word stores paragraph text split across multiple runs due to formatting
boundaries.  A single token like ``{{client_name}}`` may be spread across
three runs:  ``{{``, ``client_na``, ``me}}``.

The replacement loop handles this with *run consolidation*: if the joined text
of all runs in a paragraph contains a token but no individual run does, the
entire paragraph text is placed into the first run and the remaining runs are
cleared (preserving the first run's character formatting).
"""

import copy
import io
import re
from pathlib import Path

from docx import Document
from docx.oxml.ns import qn


TOKEN_RE = re.compile(r"\{\{(\w+)\}\}")

WNS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


# ── Run-safe token replacement ────────────────────────────────────────────────

def _replace_tokens_in_paragraph(paragraph, values: dict) -> None:
    """
    Replace all {{token}} occurrences in *paragraph* using *values*.

    Handles the run-splitting problem: if the joined text of all runs
    contains a token but no individual run contains a complete token,
    the paragraph is consolidated into a single run first.
    """
    runs = paragraph.runs
    if not runs:
        return

    full_text = "".join(r.text for r in runs)
    if not TOKEN_RE.search(full_text):
        return  # nothing to do

    # Detect split tokens: token exists in joined text but not in any single run
    any_run_has_token = any(TOKEN_RE.search(r.text) for r in runs)
    if not any_run_has_token:
        # Consolidate: put full text in run[0], clear rest
        runs[0].text = full_text
        for r in runs[1:]:
            r.text = ""

    # Now replace in each run individually
    for run in paragraph.runs:
        if TOKEN_RE.search(run.text):
            run.text = TOKEN_RE.sub(
                lambda m: str(values.get(m.group(1), m.group(0))), run.text
            )


def _replace_tokens_in_all_paragraphs(doc: Document, values: dict) -> None:
    """Replace scalar tokens in all body paragraphs and table cells."""
    # Body paragraphs
    for para in doc.paragraphs:
        _replace_tokens_in_paragraph(para, values)

    # Table cells (nested tables supported via recursive walk)
    for table in doc.tables:
        _replace_tokens_in_table(table, values)


def _replace_tokens_in_table(table, values: dict) -> None:
    for row in table.rows:
        for cell in row.cells:
            for para in cell.paragraphs:
                _replace_tokens_in_paragraph(para, values)
            # Recurse into nested tables
            for nested in cell.tables:
                _replace_tokens_in_table(nested, values)


# ── Line-item row cloning ─────────────────────────────────────────────────────

def _get_row_text(row) -> str:
    """Return all text in a table row concatenated."""
    texts = []
    for tc in row._tr.findall(f".//{{{WNS}}}tc"):
        for t in tc.findall(f".//{{{WNS}}}t"):
            if t.text:
                texts.append(t.text)
    return "".join(texts)


def _clone_row(row, values: dict):
    """Deep-copy a row's XML and replace tokens with *values*."""
    new_tr = copy.deepcopy(row._tr)
    for t in new_tr.findall(f".//{{{WNS}}}t"):
        if t.text:
            t.text = TOKEN_RE.sub(
                lambda m: str(values.get(m.group(1), "")), t.text
            )
    return new_tr


def _process_line_items(doc: Document, line_items: list[dict], token_row_marker: str) -> None:
    """
    Find the marker row, clone it per line item, then delete the original.

    The marker row is the first row whose concatenated text contains
    *token_row_marker* (e.g. ``{{li_description}}``).
    """
    for table in doc.tables:
        marker_row = None
        marker_idx = None
        for idx, row in enumerate(table.rows):
            if token_row_marker in _get_row_text(row):
                marker_row = row
                marker_idx = idx
                break

        if marker_row is None:
            continue  # not this table

        tbl_element = table._tbl
        marker_tr = marker_row._tr

        # Insert cloned rows BEFORE the marker row
        for item in line_items:
            new_tr = _clone_row(marker_row, item)
            tbl_element.insert(list(tbl_element).index(marker_tr), new_tr)

        # Remove the original marker row
        tbl_element.remove(marker_tr)
        break  # processed


# ── Public API ────────────────────────────────────────────────────────────────

def fill(
    template_path: str | Path,
    field_values: dict,
    line_items: list[dict],
    token_row_marker: str = "{{li_description}}",
) -> bytes:
    """
    Fill *template_path* with *field_values* and *line_items*.

    Returns the resulting .docx file as raw bytes.

    Parameters
    ----------
    template_path:
        Path to the tokenized .docx template.
    field_values:
        Mapping of token name → replacement value for scalar fields.
    line_items:
        List of dicts, one per table row.  Each dict maps column token
        names (without braces) to values.
    token_row_marker:
        The token used to identify the repeating line-item table row.
    """
    doc = Document(str(template_path))

    # Step 1: process line items (clone rows, remove marker row)
    if line_items:
        _process_line_items(doc, line_items, token_row_marker)

    # Step 2: replace scalar tokens everywhere
    _replace_tokens_in_all_paragraphs(doc, field_values)

    # Step 3: return as bytes
    buf = io.BytesIO()
    doc.save(buf)
    buf.seek(0)
    return buf.read()
