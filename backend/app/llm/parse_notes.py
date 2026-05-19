"""Parse freeform notes into structured field values using the LLM."""

import json
import re
from .client import get_llm_client
from .prompts import NOTES_SYSTEM


def _parse_llm_json(text: str) -> dict:
    """Strip markdown fences and parse JSON."""
    text = re.sub(r"^```(?:json)?\s*", "", text.strip(), flags=re.MULTILINE)
    text = re.sub(r"```\s*$", "", text.strip(), flags=re.MULTILINE)
    return json.loads(text.strip())


def parse(notes_text: str, field_schema: dict, structure_md: str = "") -> dict:
    """
    Extract field values from *notes_text* guided by *field_schema* and *structure_md*.

    Parameters
    ----------
    notes_text:
        Freeform text written by the user describing the quote.
    field_schema:
        The template's field schema (same shape as stored in DB).
    structure_md:
        Rich plain-language description of the document produced by the analyzer.
        Helps the LLM place values correctly (e.g. distinguish subtotal from line-item amount).

    Returns
    -------
    dict
        ``{"field_values": {...}, "line_items": [...]}``
    """
    client = get_llm_client()

    schema_json = json.dumps(field_schema, indent=2)
    context_block = f"Document context:\n{structure_md}\n\n" if structure_md.strip() else ""
    user_message = (
        f"{context_block}"
        f"Field schema:\n{schema_json}\n\n"
        f"User content:\n{notes_text}\n\n"
        "Extract the field values and line items. Return only JSON."
    )

    def _attempt(extra: str = "") -> dict:
        raw = client.complete(system=NOTES_SYSTEM, user=user_message + extra)
        return _parse_llm_json(raw)

    try:
        result = _attempt()
    except (json.JSONDecodeError, ValueError) as exc:
        try:
            result = _attempt(
                f"\n\nPrevious attempt failed to parse as JSON: {exc}. "
                "Return ONLY valid JSON with no prose or markdown."
            )
        except (json.JSONDecodeError, ValueError) as exc2:
            raise RuntimeError(f"LLM returned unparseable JSON after retry: {exc2}") from exc2

    result.setdefault("field_values", {})
    result.setdefault("line_items", [])
    return result
