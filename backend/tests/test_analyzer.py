"""
Tests for the analyzer and introspect modules.

Run from quoteforge/backend/:
    python -m pytest tests/test_analyzer.py -v

Note: LLM-dependent tests are skipped when ANTHROPIC_API_KEY is not set.
"""

import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))

from app.docx.introspect import extract_text_repr

FIXTURE = Path(__file__).parent / "fixtures" / "sample_quote.docx"


def test_extract_text_repr_returns_string():
    """extract_text_repr should return a non-empty string."""
    result = extract_text_repr(FIXTURE)
    assert isinstance(result, str)
    assert len(result) > 0


def test_extract_text_repr_contains_company():
    """Text repr should contain the static company name."""
    result = extract_text_repr(FIXTURE)
    assert "QuoteForge" in result


def test_extract_text_repr_contains_tokens():
    """Text repr should contain {{tokens}} we injected into the fixture."""
    result = extract_text_repr(FIXTURE)
    assert "{{client_name}}" in result or "client_name" in result


def test_extract_text_repr_contains_table():
    """Text repr should mention TABLE for the line-items table."""
    result = extract_text_repr(FIXTURE)
    assert "TABLE" in result


def test_extract_text_repr_under_limit():
    """Text repr must be under 6000 characters."""
    result = extract_text_repr(FIXTURE)
    assert len(result) <= 6000


def _has_valid_api_key() -> bool:
    key = os.getenv("ANTHROPIC_API_KEY", "")
    return bool(key) and key not in ("", "sk-ant-...", "your-key-here")


@pytest.mark.skipif(
    not _has_valid_api_key(),
    reason="ANTHROPIC_API_KEY not set to a real key — skipping LLM test",
)
def test_analyze_returns_schema():
    """Analyzer returns a valid field_schema and tokenized path."""
    import tempfile
    import anthropic
    from app.docx.analyzer import analyze

    try:
        with tempfile.TemporaryDirectory() as tmp:
            schema, tok_path = analyze(FIXTURE, storage_dir=tmp)
    except anthropic.AuthenticationError:
        pytest.skip("ANTHROPIC_API_KEY is set but invalid — skipping LLM test")

    assert "fields" in schema
    assert isinstance(schema["fields"], list)
    assert len(schema["fields"]) > 0
    for f in schema["fields"]:
        assert "name" in f and "label" in f and "type" in f

    assert Path(tok_path).exists()
