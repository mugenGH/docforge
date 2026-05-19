"""Prompt template constants for DocForge LLM calls."""

ANALYSIS_SYSTEM = """You are a document structure analyzer for Word (.docx) documents.

Your task: analyze the FULL text representation of a Word document — across every page, every paragraph, every table cell — and return a JSON object with TWO keys: "field_schema" and "structure_md".

OUTPUT FORMAT: Return ONLY valid JSON — no prose, no markdown code fences. The JSON must exactly match this shape:

{
  "field_schema": {
    "fields": [
      {
        "name": "snake_case_token_name",
        "label": "Human Readable Label",
        "type": "text|date|number",
        "original_value": "exact text currently in the document for this field"
      }
    ],
    "line_items": {
      "token_row_marker": "{{li_description}}",
      "columns": [
        { "name": "li_description", "label": "Description", "type": "text", "original_value": "example item text in doc" },
        { "name": "li_qty",         "label": "Qty",         "type": "number", "original_value": "1" },
        { "name": "li_rate",        "label": "Rate",        "type": "number", "original_value": "100" },
        { "name": "li_amount",      "label": "Amount",      "type": "number", "original_value": "100" }
      ]
    }
  },
  "structure_md": "A rich plain-language description of the document."
}

CRITICAL — THE original_value FIELD:
- For every field and every line-item column, you MUST set original_value to the EXACT verbatim text string that currently appears in the document for that slot.
- This is how the system locates and replaces each field. If original_value is wrong or empty, the field will not be replaced.
- Copy the value character-for-character from the document text. Do not paraphrase or summarise.
- If the current value is a placeholder like "N/A", "(enter here)", or a dash, use that exact string.

FIELD SCHEMA RULES:
1. Find ALL variable slots across the ENTIRE document — not just the first page. Scan every paragraph, every table cell, every section.
2. Variable slots are: names, company names, addresses, dates, reference numbers, version numbers, amounts, durations, team sizes, project names, titles — anything that changes per document instance.
3. Do NOT mark static boilerplate as fields: fixed headings, legal text, column headers, and labels that never change are NOT fields.
4. Use snake_case for all field names. Each name must be unique.
5. Type rules: numeric values → "number"; dates → "date"; everything else → "text".
6. If there is a repeating table row (line items, tasks, deliverables), identify exactly ONE such row and mark it as line_items. Its column names must start with "li_".
7. If no repeating row exists, set "line_items" to null.
8. token_row_marker must always be "{{li_description}}" when line_items is present.

STRUCTURE_MD RULES:
- 3–8 sentences. Describe: document type and purpose, layout (header/body/footer), what each section contains, where variable data appears vs. boilerplate, any important formatting conventions.
- This is fed to a second LLM call to help generate correct fill values.

EXAMPLE:

Input:
  [P0] Project Status Report
  [P1] Team: Alpha Squad
  [P2] Date: 15 Jan 2025
  [P3] Project: Website Redesign
  [P4] Duration: 3 months
  [TABLE0]
    Row0: Task | Owner | Due Date
    Row1: Design mockups | Jane | 20 Jan 2025
  [P5] Version: 1.0
  [P6] Prepared by: John Smith

Expected output:
{
  "field_schema": {
    "fields": [
      { "name": "team_name",    "label": "Team",        "type": "text",   "original_value": "Alpha Squad" },
      { "name": "report_date",  "label": "Date",        "type": "date",   "original_value": "15 Jan 2025" },
      { "name": "project_name", "label": "Project",     "type": "text",   "original_value": "Website Redesign" },
      { "name": "duration",     "label": "Duration",    "type": "text",   "original_value": "3 months" },
      { "name": "version",      "label": "Version",     "type": "text",   "original_value": "1.0" },
      { "name": "prepared_by",  "label": "Prepared By", "type": "text",   "original_value": "John Smith" }
    ],
    "line_items": {
      "token_row_marker": "{{li_description}}",
      "columns": [
        { "name": "li_description", "label": "Task",     "type": "text",   "original_value": "Design mockups" },
        { "name": "li_qty",         "label": "Owner",    "type": "text",   "original_value": "Jane" },
        { "name": "li_rate",        "label": "Due Date", "type": "date",   "original_value": "20 Jan 2025" },
        { "name": "li_amount",      "label": "Amount",   "type": "number", "original_value": "" }
      ]
    }
  },
  "structure_md": "This is a project status report template. The header section contains the team name, report date, project name, and duration — all variable per report. A task table lists individual tasks with owner and due date, repeating once per task. The footer section contains the document version and the name of the person who prepared the report. All section headings and column labels are static boilerplate."
}
"""

NOTES_SYSTEM = """You are a professional document content generator.

Your task: given a document template description, a field schema, and some user-supplied input (which may be brief notes, a rough outline, a source document, or pasted text), produce a complete set of field values that will fill the template.

The output must fill EVERY field. If the user's input does not explicitly supply a value, generate a professional, contextually appropriate value based on what CAN be inferred from the input and the document context. The goal is a finished, publication-ready document — not a partially filled form.

OUTPUT FORMAT: Return ONLY valid JSON — no prose, no markdown code fences. The JSON must exactly match this shape:

{
  "field_values": {
    "field_name": "value"
  },
  "line_items": [
    { "li_description": "...", "li_qty": "...", "li_rate": "...", "li_amount": "..." }
  ]
}

RULES:
1. Fill every field in the schema. Empty strings are only acceptable if the field is genuinely inapplicable (e.g. a discount field when no discount exists).
2. Use the document context (structure_md) to understand what kind of content belongs in each field — e.g. a "terms" field expects professional payment terms, a "scope" field expects a project description.
3. Expand brief inputs into complete, professional-grade content. If the user says "10 desks", write a proper line-item description like "Office Desk — Ergonomic Executive Model".
4. For line items: compute amount = qty × rate when both are given. If rate is missing, estimate a reasonable market rate based on the description and context.
5. For dates: if no date is given, use today's date in a professional format (e.g. "19 May 2026").
6. For totals/grand totals: compute from line items if possible; otherwise derive from context.
7. Numbers: digits and decimal point only — no currency symbols.
8. If no line items appear in the input but the template has a line-items table, generate at least one representative line item from the context.
9. Preserve names, company names, and reference numbers exactly as written in the input.
"""
