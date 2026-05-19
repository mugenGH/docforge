"""Extract readable text from various file types for use as LLM input."""

from pathlib import Path


def extract_text(file_bytes: bytes, filename: str) -> str:
    """
    Return plain text extracted from *file_bytes*.

    Supported formats: .txt, .md, .docx, .pdf
    Falls back to UTF-8 decode for unknown types.
    """
    suffix = Path(filename).suffix.lower()

    if suffix in (".txt", ".md", ".csv"):
        return _decode(file_bytes)

    if suffix == ".docx":
        return _from_docx(file_bytes)

    if suffix == ".pdf":
        return _from_pdf(file_bytes)

    # Best-effort: try to decode as text
    return _decode(file_bytes)


def _decode(data: bytes) -> str:
    for enc in ("utf-8", "latin-1"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace")


def _from_docx(data: bytes) -> str:
    import io
    from docx import Document

    doc = Document(io.BytesIO(data))
    parts: list[str] = []

    for para in doc.paragraphs:
        text = para.text.strip()
        if text:
            parts.append(text)

    for table in doc.tables:
        for row in table.rows:
            row_cells = [
                " ".join(c.text.split()) for c in row.cells if c.text.strip()
            ]
            if row_cells:
                parts.append(" | ".join(row_cells))

    return "\n".join(parts)


def _from_pdf(data: bytes) -> str:
    import io

    # Try pdfplumber first (richer extraction)
    try:
        import pdfplumber
        with pdfplumber.open(io.BytesIO(data)) as pdf:
            pages = [p.extract_text() or "" for p in pdf.pages]
        return "\n".join(pages).strip()
    except ImportError:
        pass

    # Fallback: PyMuPDF
    try:
        import fitz  # PyMuPDF
        doc = fitz.open(stream=data, filetype="pdf")
        pages = [page.get_text() for page in doc]
        return "\n".join(pages).strip()
    except ImportError:
        pass

    raise RuntimeError(
        "PDF extraction requires pdfplumber or PyMuPDF. "
        "Install with: pip install pdfplumber"
    )
