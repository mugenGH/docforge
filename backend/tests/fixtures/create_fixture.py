"""
Create tests/fixtures/sample_quote.docx programmatically.

This script generates a pre-tokenized sample quotation document that can be
used as both a test fixture and a demo template on first startup.

Run from quoteforge/backend/:
    python tests/fixtures/create_fixture.py
"""

from pathlib import Path
from docx import Document
from docx.shared import Pt, RGBColor, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn


def create_sample_quote() -> None:
    doc = Document()

    # ── Page margins ──────────────────────────────────────────────────────────
    section = doc.sections[0]
    section.left_margin = Inches(1)
    section.right_margin = Inches(1)

    # ── Logo placeholder ──────────────────────────────────────────────────────
    logo_para = doc.add_paragraph("LOGO")
    logo_para.alignment = WD_ALIGN_PARAGRAPH.LEFT
    run = logo_para.runs[0]
    run.bold = True
    run.font.size = Pt(10)
    run.font.color.rgb = RGBColor(0x99, 0x99, 0x99)

    # ── Company name ──────────────────────────────────────────────────────────
    company_para = doc.add_paragraph("QuoteForge Inc.")
    company_para.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = company_para.runs[0]
    run.bold = True
    run.font.size = Pt(18)
    run.font.color.rgb = RGBColor(0x1A, 0x56, 0xDB)

    # ── Divider ───────────────────────────────────────────────────────────────
    doc.add_paragraph("─" * 60)

    # ── Heading ───────────────────────────────────────────────────────────────
    heading = doc.add_paragraph("QUOTATION")
    heading.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = heading.runs[0]
    run.bold = True
    run.font.size = Pt(16)

    # ── Scalar token fields ───────────────────────────────────────────────────
    # Each field is its own paragraph with the token already injected.
    # (The sample_quote.docx ships pre-tokenized for the demo seed.)
    fields_para = doc.add_paragraph()
    fields_para.add_run("Client Name: ").bold = True
    fields_para.add_run("{{client_name}}")

    date_para = doc.add_paragraph()
    date_para.add_run("Quote Date: ").bold = True
    date_para.add_run("{{quote_date}}")

    # ── Spacer ────────────────────────────────────────────────────────────────
    doc.add_paragraph()

    # ── Line items table ──────────────────────────────────────────────────────
    table = doc.add_table(rows=2, cols=4)
    table.style = "Table Grid"

    # Header row
    headers = ["Description", "Qty", "Rate", "Amount"]
    hdr_row = table.rows[0]
    for i, text in enumerate(headers):
        cell = hdr_row.cells[i]
        cell.text = text
        run = cell.paragraphs[0].runs[0]
        run.bold = True
        run.font.size = Pt(10)

    # Token data row (the marker row)
    tokens = ["{{li_description}}", "{{li_qty}}", "{{li_rate}}", "{{li_amount}}"]
    data_row = table.rows[1]
    for i, token in enumerate(tokens):
        cell = data_row.cells[i]
        cell.text = token

    # ── Spacer ────────────────────────────────────────────────────────────────
    doc.add_paragraph()

    # ── Grand total ───────────────────────────────────────────────────────────
    total_para = doc.add_paragraph()
    total_para.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    total_para.add_run("Grand Total: ").bold = True
    total_para.add_run("{{quote_total}}")

    # ── Footer ────────────────────────────────────────────────────────────────
    doc.add_paragraph("─" * 60)
    footer_para = doc.add_paragraph(
        "Payment is due within 30 days of the invoice date. "
        "Thank you for your business."
    )
    footer_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    footer_para.runs[0].font.size = Pt(8)
    footer_para.runs[0].font.color.rgb = RGBColor(0x66, 0x66, 0x66)

    # ── Save ──────────────────────────────────────────────────────────────────
    out_path = Path(__file__).parent / "sample_quote.docx"
    doc.save(str(out_path))
    print(f"Created fixture: {out_path}")


if __name__ == "__main__":
    create_sample_quote()
