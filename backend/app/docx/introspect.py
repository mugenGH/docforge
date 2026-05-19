"""Low-level python-docx helpers for document introspection."""

from pathlib import Path
from docx import Document


def extract_text_repr(docx_path: str | Path) -> str:
    """
    Return a full, numbered text representation of a .docx file.

    Every paragraph and table cell across ALL pages is included.
    No truncation — the caller is responsible for fitting within a prompt.
    """
    doc = Document(str(docx_path))
    lines: list[str] = []
    para_index = 0
    table_index = 0

    body = doc.element.body
    for child in body:
        tag = child.tag.split("}")[-1] if "}" in child.tag else child.tag

        if tag == "p":
            text = "".join(
                t.text or ""
                for t in child.findall(
                    ".//{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t"
                )
            ).strip()
            if text:
                lines.append(f"[P{para_index}] {text}")
            para_index += 1

        elif tag == "tbl":
            lines.append(f"[TABLE{table_index}]")
            rows = child.findall(
                ".//{http://schemas.openxmlformats.org/wordprocessingml/2006/main}tr"
            )
            for row_i, row in enumerate(rows):
                cells = row.findall(
                    ".//{http://schemas.openxmlformats.org/wordprocessingml/2006/main}tc"
                )
                cell_texts = []
                for cell in cells:
                    cell_text = "".join(
                        t.text or ""
                        for t in cell.findall(
                            ".//{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t"
                        )
                    ).strip()
                    cell_texts.append(cell_text or "(empty)")
                lines.append(f"  Row{row_i}: " + " | ".join(cell_texts))
            table_index += 1

    return "\n".join(lines)
