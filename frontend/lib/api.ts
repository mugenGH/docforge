/**
 * QuoteForge API client.
 *
 * All functions communicate with the FastAPI backend.  The base URL is read
 * from the NEXT_PUBLIC_API_URL environment variable, falling back to
 * http://localhost:8000 for local development.
 */

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// ── Type definitions ──────────────────────────────────────────────────────────

export interface FieldDef {
  name: string;
  label: string;
  type: "text" | "date" | "number";
}

export interface LineItemsSchema {
  token_row_marker: string;
  columns: FieldDef[];
}

export interface FieldSchema {
  fields: FieldDef[];
  line_items: LineItemsSchema | null;
}

export interface Template {
  id: string;
  name: string;
  original_docx_path: string;
  tokenized_docx_path: string;
  field_schema: FieldSchema;
  created_at: string;
}

export interface GeneratedDoc {
  id: string;
  template_id: string;
  field_values: Record<string, string>;
  output_docx_path: string;
  output_pdf_path: string | null;
  created_at: string;
}

export interface GeneratedDocWithFields extends GeneratedDoc {
  field_values: Record<string, string>;
}

export interface ParseNotesResult {
  field_values: Record<string, string>;
  line_items: Record<string, string>[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function apiFetch<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => res.statusText);
    throw new Error(`API ${res.status}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

// ── Template endpoints ────────────────────────────────────────────────────────

export async function getTemplates(): Promise<Template[]> {
  return apiFetch<Template[]>("/templates", { method: "GET", headers: {} });
}

export async function getTemplate(id: string): Promise<Template> {
  return apiFetch<Template>(`/templates/${id}`, { method: "GET", headers: {} });
}

export async function createTemplate(
  file: File,
  name: string
): Promise<Template> {
  const form = new FormData();
  form.append("file", file);
  form.append("name", name);

  const res = await fetch(`${API_BASE}/templates`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => res.statusText);
    throw new Error(`API ${res.status}: ${detail}`);
  }
  return res.json() as Promise<Template>;
}

export async function updateTemplate(
  id: string,
  fieldSchema: FieldSchema
): Promise<Template> {
  return apiFetch<Template>(`/templates/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ field_schema: fieldSchema }),
  });
}

// ── Generate endpoints ────────────────────────────────────────────────────────

export async function generateDoc(
  templateId: string,
  fieldValues: Record<string, string>,
  lineItems: Record<string, string>[]
): Promise<GeneratedDoc> {
  return apiFetch<GeneratedDoc>(`/templates/${templateId}/generate`, {
    method: "POST",
    body: JSON.stringify({ field_values: fieldValues, line_items: lineItems }),
  });
}

export async function parseNotes(
  templateId: string,
  notes: string,
  file?: File
): Promise<ParseNotesResult> {
  const form = new FormData();
  form.append("notes", notes);
  if (file) form.append("file", file);
  const res = await fetch(`${API_BASE}/templates/${templateId}/parse-notes`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => res.statusText);
    throw new Error(`API ${res.status}: ${detail}`);
  }
  return res.json() as Promise<ParseNotesResult>;
}

export async function generateFromInput(
  templateId: string,
  content: string,
  file?: File
): Promise<GeneratedDoc> {
  const form = new FormData();
  form.append("content", content);
  if (file) form.append("file", file);
  const res = await fetch(`${API_BASE}/templates/${templateId}/generate-from-input`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => res.statusText);
    throw new Error(`API ${res.status}: ${detail}`);
  }
  return res.json() as Promise<GeneratedDoc>;
}

// ── Document list ─────────────────────────────────────────────────────────────

export async function listDocuments(): Promise<GeneratedDocWithFields[]> {
  return apiFetch<GeneratedDocWithFields[]>("/documents", { method: "GET", headers: {} });
}

// ── Download ──────────────────────────────────────────────────────────────────

export function getDownloadUrl(docId: string, format: "docx" | "pdf"): string {
  return `${API_BASE}/documents/${docId}/download?format=${format}`;
}

// ── App settings ──────────────────────────────────────────────────────────────

export interface AppSettings {
  provider: string;
  model: string;
  base_url: string | null;
  api_key_set: boolean;
}

export async function getAppSettings(): Promise<AppSettings> {
  return apiFetch<AppSettings>("/settings", { method: "GET", headers: {} });
}

export async function updateAppSettings(opts: {
  provider: string;
  model: string;
  apiKey?: string;
  baseUrl?: string;
}): Promise<AppSettings> {
  return apiFetch<AppSettings>("/settings", {
    method: "PUT",
    body: JSON.stringify({
      provider: opts.provider,
      model: opts.model,
      api_key: opts.apiKey || null,
      base_url: opts.baseUrl ?? null,
    }),
  });
}

export async function testLlmConnection(): Promise<{ ok: boolean; error?: string; response?: string }> {
  return apiFetch("/settings/test-llm", { method: "POST", body: "{}", headers: {} });
}
