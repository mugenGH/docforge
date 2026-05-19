"""Convert .docx to PDF using headless LibreOffice."""

import subprocess
import shutil
import tempfile
from pathlib import Path


def docx_to_pdf(docx_path: str | Path, output_dir: str | Path | None = None) -> Path:
    """
    Convert *docx_path* to PDF using headless LibreOffice.

    Returns the path to the generated PDF file.

    Raises
    ------
    RuntimeError
        If LibreOffice is not found or conversion fails.
    """
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if soffice is None:
        raise RuntimeError(
            "LibreOffice (soffice) not found in PATH. "
            "Install LibreOffice to enable PDF export."
        )

    docx_path = Path(docx_path).resolve()
    if output_dir is None:
        output_dir = docx_path.parent
    output_dir = Path(output_dir).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    result = subprocess.run(
        [
            soffice,
            "--headless",
            "--convert-to",
            "pdf",
            "--outdir",
            str(output_dir),
            str(docx_path),
        ],
        capture_output=True,
        text=True,
        timeout=60,
    )

    if result.returncode != 0:
        raise RuntimeError(
            f"LibreOffice conversion failed (exit {result.returncode}):\n"
            f"stdout: {result.stdout}\nstderr: {result.stderr}"
        )

    pdf_path = output_dir / (docx_path.stem + ".pdf")
    if not pdf_path.exists():
        raise RuntimeError(f"PDF not found at expected path: {pdf_path}")

    return pdf_path
