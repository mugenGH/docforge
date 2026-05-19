"""
Tests for the fill engine (app/docx/fill_engine.py).

Run from quoteforge/backend/:
    python -m pytest tests/test_fill_engine.py -v
"""

import io
import sys
from pathlib import Path

import pytest
from docx import Document

# Ensure app package is importable
sys.path.insert(0, str(Path(__file__).parent.parent))

from app.docx.fill_engine import fill

FIXTURE = Path(__file__).parent / "fixtures" / "sample_quote.docx"


def _open_from_bytes(data: bytes) -> Document:
    """Open a Document from raw bytes."""
    return Document(io.BytesIO(data))


def test_fixture_exists():
    assert FIXTURE.exists(), "sample_quote.docx fixture must exist"


def test_scalar_token_replacement():
    """Scalar tokens are replaced with provided values."""
    field_values = {
        "client_name": "Sharma Traders",
        "quote_date": "2025-01-15",
        "quote_total": "5000.00",
    }
    line_items = [
        {
            "li_description": "Consulting Service",
            "li_qty": "10",
            "li_rate": "500.00",
            "li_amount": "5000.00",
        }
    ]
    result = fill(FIXTURE, field_values, line_items)
    doc = _open_from_bytes(result)

    # Collect all text in the document
    all_text = []
    for para in doc.paragraphs:
        all_text.append(para.text)
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                for para in cell.paragraphs:
                    all_text.append(para.text)
    full = " ".join(all_text)

    assert "Sharma Traders" in full, "client_name not replaced"
    assert "2025-01-15" in full, "quote_date not replaced"
    assert "5000.00" in full, "quote_total not replaced"
    # Ensure no tokens remain
    assert "{{client_name}}" not in full, "Unreplaced client_name token found"
    assert "{{quote_date}}" not in full, "Unreplaced quote_date token found"
    assert "{{quote_total}}" not in full, "Unreplaced quote_total token found"


def test_line_items_five_rows():
    """Five line items produce exactly five data rows (no marker row)."""
    field_values = {"client_name": "ACME", "quote_date": "2025-01-01", "quote_total": "100"}
    line_items = [
        {"li_description": f"Item {i}", "li_qty": "1", "li_rate": "10", "li_amount": "10"}
        for i in range(5)
    ]
    result = fill(FIXTURE, field_values, line_items)
    doc = _open_from_bytes(result)

    table = doc.tables[0]
    # Row 0 is the header; rows 1..5 should be data rows
    data_rows = table.rows[1:]  # skip header
    assert len(data_rows) == 5, f"Expected 5 data rows, got {len(data_rows)}"


def test_line_items_one_row():
    """One line item produces exactly one data row."""
    field_values = {"client_name": "Solo", "quote_date": "2025-06-01", "quote_total": "99"}
    line_items = [
        {"li_description": "Single Widget", "li_qty": "1", "li_rate": "99", "li_amount": "99"}
    ]
    result = fill(FIXTURE, field_values, line_items)
    doc = _open_from_bytes(result)

    table = doc.tables[0]
    data_rows = table.rows[1:]
    assert len(data_rows) == 1, f"Expected 1 data row, got {len(data_rows)}"
    # Check value is present
    cell_texts = [c.text for c in data_rows[0].cells]
    assert "Single Widget" in cell_texts[0]


def test_output_is_valid_docx():
    """The output bytes can be opened as a valid .docx without error."""
    field_values = {"client_name": "Valid Co", "quote_date": "2025-03-01", "quote_total": "0"}
    line_items = [
        {"li_description": "Test Item", "li_qty": "0", "li_rate": "0", "li_amount": "0"}
    ]
    result = fill(FIXTURE, field_values, line_items)
    assert isinstance(result, bytes), "fill() must return bytes"
    assert len(result) > 0, "Output bytes must be non-empty"
    # Should not raise
    doc = _open_from_bytes(result)
    assert doc is not None


def test_marker_row_removed():
    """The original {{li_description}} marker row must not be in the output."""
    field_values = {"client_name": "Test", "quote_date": "2025-01-01", "quote_total": "0"}
    line_items = [
        {"li_description": "Real Item", "li_qty": "2", "li_rate": "5", "li_amount": "10"}
    ]
    result = fill(FIXTURE, field_values, line_items)
    doc = _open_from_bytes(result)

    all_text = []
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                all_text.append(cell.text)
    full = " ".join(all_text)

    assert "{{li_description}}" not in full, "Marker row token must be removed"
    assert "{{li_qty}}" not in full
    assert "{{li_rate}}" not in full
    assert "{{li_amount}}" not in full


def test_no_line_items_preserves_header():
    """Even with no line items, the table header row is preserved."""
    field_values = {"client_name": "Empty", "quote_date": "2025-01-01", "quote_total": "0"}
    line_items: list = []
    result = fill(FIXTURE, field_values, line_items)
    doc = _open_from_bytes(result)

    table = doc.tables[0]
    header_texts = [c.text for c in table.rows[0].cells]
    assert "Description" in header_texts, "Header row must be preserved"
