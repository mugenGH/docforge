# QuoteForge

An AI-powered quotation document generator. Upload a Word (.docx) template, let the AI detect all variable fields, then generate filled quotes in seconds.

## What It Does

1. **Upload** a `.docx` quotation template.
2. **AI Analysis** — the backend extracts the document structure and calls Claude to identify variable slots (client name, date, line items, etc.).
3. **Review** — the detected fields are shown in a UI where you can rename labels and adjust types.
4. **Generate** — paste freeform notes (e.g. "Client is Sharma Traders, date 15 Jan...") and let AI extract values, or fill the form manually. Click Generate.
5. **Download** the filled `.docx` (or PDF if LibreOffice is installed).

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Browser (Next.js)                    │
│  /upload → drag-and-drop → review fields                │
│  /generate/[id] → form / notes → download              │
└────────────────────────┬────────────────────────────────┘
                         │ HTTP (REST)
┌────────────────────────▼────────────────────────────────┐
│                  FastAPI Backend                         │
│                                                         │
│  POST /templates        ─→  Analyzer (LLM)              │
│  POST /templates/{id}/generate ─→ Fill Engine           │
│  POST /templates/{id}/parse-notes ─→ LLM Notes Parser   │
│  GET  /documents/{id}/download ─→ File / PDF            │
└───────────┬────────────────────────────┬────────────────┘
            │                            │
    ┌───────▼──────┐            ┌────────▼───────┐
    │  SQLite DB   │            │  Local Storage  │
    │  (SQLAlchemy)│            │  ./storage/     │
    └──────────────┘            └────────────────┘
```

### Run-splitting — the critical Word gotcha

Word stores paragraph text split across multiple **runs** due to formatting
boundaries. A single token like `{{client_name}}` can be spread across 3+
runs: `{{`, `client_na`, `me}}`.

**QuoteForge's approach:**

- At **analysis time**: when injecting `{{token}}` placeholders into the
  document copy, the runs of the target paragraph are *consolidated* — the
  full replacement text is placed into run[0] and all other runs are cleared,
  preserving run[0]'s character formatting.

- At **fill time**: tokens always exist in a single run (because they were
  injected that way). A secondary consolidation pass handles any edge cases
  where the source template itself has split tokens.

This means token replacement is trivially safe and formatting-preserving.

---

## Setup

### Prerequisites

- Python 3.11+
- Node.js 20+
- An Anthropic API key
- (Optional) LibreOffice for PDF export

### Backend

```bash
cd quoteforge/backend

# Copy and edit the environment file
cp .env.example .env
# Edit .env: set ANTHROPIC_API_KEY=sk-ant-...

# Install dependencies
pip install -r requirements.txt

# Create the sample fixture (done once)
python tests/fixtures/create_fixture.py

# Run the server
uvicorn app.main:app --reload --port 8000
```

The API will be available at `http://localhost:8000`.  
Interactive docs: `http://localhost:8000/docs`

### Frontend

```bash
cd quoteforge/frontend

# Install dependencies
npm install

# Set the backend URL (optional, defaults to http://localhost:8000)
echo "NEXT_PUBLIC_API_URL=http://localhost:8000" > .env.local

# Run in development mode
npm run dev
```

The UI will be available at `http://localhost:3000`.

### Running Tests

```bash
cd quoteforge/backend
python -m pytest tests/ -v
```

12 tests pass (the LLM test is skipped when no valid API key is set).

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | _(required)_ | Your Anthropic API key |
| `ANTHROPIC_MODEL` | `claude-haiku-4-5-20251001` | Claude model to use |
| `DATABASE_URL` | `sqlite:///./quoteforge.db` | SQLAlchemy database URL |
| `STORAGE_DIR` | `./storage` | Directory for uploaded/generated files |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | Frontend → backend URL |

---

## Project Structure

```
quoteforge/
  backend/
    app/
      main.py          FastAPI routes
      config.py        Settings (pydantic-settings)
      db.py            SQLAlchemy engine + session
      models.py        Template, GeneratedDoc ORM models
      schemas.py       Pydantic request/response models
      storage.py       StorageBackend interface + LocalStorage
      docx/
        analyzer.py    Extract structure, call LLM, inject tokens
        fill_engine.py Token replace + table row cloning
        introspect.py  Document → compact text repr
        pdf.py         LibreOffice conversion
      llm/
        client.py      Anthropic client wrapper
        prompts.py     System prompt constants
        parse_notes.py Freeform notes → field values
    tests/
      fixtures/
        create_fixture.py   Generates sample_quote.docx
        sample_quote.docx   Pre-tokenized demo template
      test_fill_engine.py
      test_analyzer.py
    requirements.txt
    .env.example
  frontend/
    app/
      page.tsx               Template list (home)
      upload/page.tsx        Upload + field review
      generate/[id]/page.tsx Fill form + notes parser + download
    lib/api.ts               Typed API client
  storage/                   gitignored — runtime files
  .gitignore
  README.md
```
