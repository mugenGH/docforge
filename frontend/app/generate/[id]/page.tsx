"use client";

import { useEffect, useState, use, useRef } from "react";
import Link from "next/link";
import {
  getTemplate,
  generateFromInput,
  parseNotes,
  generateDoc,
  getDownloadUrl,
  Template,
  GeneratedDoc,
  FieldDef,
} from "@/lib/api";

type LineItem = Record<string, string>;
type Mode = "ai" | "manual";

export default function GeneratePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const [template, setTemplate] = useState<Template | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // AI input
  const [mode, setMode] = useState<Mode>("ai");
  const [content, setContent] = useState("");
  const [inputFile, setInputFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Working state
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [workError, setWorkError] = useState<string | null>(null);

  // Manual form state (used when user switches to manual OR reviews AI output)
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [aiFilled, setAiFilled] = useState(false);

  // Output
  const [output, setOutput] = useState<GeneratedDoc | null>(null);

  useEffect(() => {
    getTemplate(id)
      .then((t) => {
        setTemplate(t);
        const init: Record<string, string> = {};
        for (const f of t.field_schema.fields) init[f.name] = "";
        setFieldValues(init);
        if (t.field_schema.line_items) {
          const cols = t.field_schema.line_items.columns;
          const emptyRow: LineItem = {};
          for (const c of cols) emptyRow[c.name] = "";
          setLineItems([{ ...emptyRow }]);
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  // ── AI: generate everything in one shot ───────────────────────────────────

  async function handleAIGenerate() {
    if (!content.trim() && !inputFile) return;
    setBusy(true);
    setBusyLabel("AI is reading your content and filling the template…");
    setWorkError(null);
    setOutput(null);
    try {
      const doc = await generateFromInput(id, content, inputFile ?? undefined);
      setOutput(doc);
    } catch (e) {
      setWorkError((e as Error).message);
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  // ── AI: prefill form for review (manual mode helper) ─────────────────────

  async function handleAIPrefill() {
    if (!content.trim() && !inputFile) return;
    setBusy(true);
    setBusyLabel("AI is extracting field values…");
    setWorkError(null);
    try {
      const result = await parseNotes(id, content, inputFile ?? undefined);
      setFieldValues((prev) => ({ ...prev, ...result.field_values }));
      if (result.line_items.length > 0) {
        setLineItems(
          result.line_items.map((li) => {
            const row: LineItem = {};
            for (const [k, v] of Object.entries(li)) row[k] = String(v ?? "");
            return row;
          })
        );
      }
      setAiFilled(true);
    } catch (e) {
      setWorkError((e as Error).message);
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  // ── Manual: generate from form ────────────────────────────────────────────

  async function handleManualGenerate() {
    setBusy(true);
    setBusyLabel("Generating document…");
    setWorkError(null);
    setOutput(null);
    try {
      const doc = await generateDoc(id, fieldValues, lineItems);
      setOutput(doc);
    } catch (e) {
      setWorkError((e as Error).message);
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  // ── Line item helpers ─────────────────────────────────────────────────────

  function addLineItem() {
    if (!template?.field_schema.line_items) return;
    const cols = template.field_schema.line_items.columns;
    const emptyRow: LineItem = {};
    for (const c of cols) emptyRow[c.name] = "";
    setLineItems((prev) => [...prev, emptyRow]);
  }

  function removeLineItem(idx: number) {
    setLineItems((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateLineItem(rowIdx: number, colName: string, value: string) {
    setLineItems((prev) =>
      prev.map((row, i) => (i === rowIdx ? { ...row, [colName]: value } : row))
    );
  }

  function inputType(type: string) {
    if (type === "date") return "date";
    if (type === "number") return "number";
    return "text";
  }

  // ── Render ────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <main className="stage" style={{ display: "flex", justifyContent: "center", paddingTop: 80 }}>
        <div style={{ width: 28, height: 28, border: "3px solid var(--paper-rule)", borderTopColor: "var(--accent)", borderRadius: "50%" }} className="spin" />
      </main>
    );
  }

  if (error || !template) {
    return (
      <main className="stage" style={{ textAlign: "center", paddingTop: 80 }}>
        <div className="w-box" style={{ display: "inline-block", padding: 32 }}>
          <p style={{ color: "#dc2626", marginBottom: 16 }}>{error ?? "Template not found"}</p>
          <Link href="/" className="w-btn ghost">Back to home</Link>
        </div>
      </main>
    );
  }

  const liColumns = template.field_schema.line_items?.columns ?? [];

  return (
    <main className="stage" style={{ maxWidth: 860 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 28, flexWrap: "wrap" }}>
        <Link href="/" className="w-btn ghost sm">← Templates</Link>
        <span className="w-h sm" style={{ flex: 1 }}>{template.name}</span>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            className={`w-btn sm ${mode === "ai" ? "primary" : "ghost"}`}
            onClick={() => setMode("ai")}
          >
            AI Generate
          </button>
          <button
            className={`w-btn sm ${mode === "manual" ? "primary" : "ghost"}`}
            onClick={() => setMode("manual")}
          >
            Manual
          </button>
        </div>
      </div>

      {/* Output */}
      {output && (
        <div className="w-box accent" style={{ padding: 20, marginBottom: 20 }}>
          <p className="w-h sm" style={{ marginBottom: 4 }}>Document ready!</p>
          <p className="soft" style={{ fontSize: 13, marginBottom: 16 }}>
            The AI filled the entire template from your input.
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <a href={getDownloadUrl(output.id, "docx")} target="_blank" rel="noopener noreferrer" className="w-btn primary">↓ Download .docx</a>
            <a href={getDownloadUrl(output.id, "pdf")} target="_blank" rel="noopener noreferrer" className="w-btn">↓ Download PDF</a>
          </div>
          <button className="w-btn ghost sm" style={{ marginTop: 12 }} onClick={() => { setOutput(null); setContent(""); setInputFile(null); setAiFilled(false); }}>
            Generate another
          </button>
        </div>
      )}

      {workError && (
        <div className="w-box flat" style={{ borderColor: "#dc2626", color: "#dc2626", marginBottom: 16 }}>
          {workError}
        </div>
      )}

      {/* ── AI MODE ── */}
      {mode === "ai" && !output && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="w-box" style={{ padding: 24 }}>
            <p className="w-h sm" style={{ marginBottom: 6 }}>
              Describe what you need — AI fills the whole template
            </p>
            <p className="soft" style={{ fontSize: 13, marginBottom: 16 }}>
              Paste any text, rough notes, or a brief. Upload a source document. The AI reads your input and generates complete, professional content for every field in the template.
            </p>

            <textarea
              className="w-input xl"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={`Examples:\n• "Quote for Acme Corp, 3 laptops at $1200 each, 1 monitor at $400. Valid 30 days."\n• Paste a brief, meeting notes, or any relevant text\n• Or upload a source document below`}
              style={{ minHeight: 140, marginBottom: 14 }}
            />

            {/* File input */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "10px 14px",
                border: "1px dashed var(--paper-rule)",
                borderRadius: 6,
                cursor: "pointer",
                marginBottom: 16,
              }}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.docx,.pdf"
                style={{ display: "none" }}
                onChange={(e) => setInputFile(e.target.files?.[0] ?? null)}
              />
              <span style={{ fontSize: 18 }}>📎</span>
              <div style={{ flex: 1 }}>
                {inputFile ? (
                  <span style={{ fontSize: 13 }}>{inputFile.name}</span>
                ) : (
                  <span className="soft" style={{ fontSize: 13 }}>
                    Attach a source file (optional) — .txt, .docx, .pdf, .md
                  </span>
                )}
              </div>
              {inputFile && (
                <button
                  className="w-btn ghost sm"
                  style={{ fontSize: 11, padding: "2px 8px" }}
                  onClick={(e) => { e.stopPropagation(); setInputFile(null); }}
                >
                  ×
                </button>
              )}
            </div>

            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <button
                className="w-btn primary"
                onClick={handleAIGenerate}
                disabled={busy || (!content.trim() && !inputFile)}
                style={{ fontSize: 15, padding: "10px 28px" }}
              >
                {busy ? (
                  <>
                    <span style={{ display: "inline-block", width: 14, height: 14, border: "2px solid rgba(255,255,255,0.4)", borderTopColor: "#fff", borderRadius: "50%", marginRight: 8 }} className="spin" />
                    {busyLabel}
                  </>
                ) : (
                  "Generate document →"
                )}
              </button>

              <button
                className="w-btn ghost sm"
                onClick={() => { setMode("manual"); handleAIPrefill(); }}
                disabled={busy || (!content.trim() && !inputFile)}
                title="AI fills the form so you can review before generating"
              >
                Review before generating
              </button>
            </div>
          </div>

          <p className="soft" style={{ fontSize: 12, textAlign: "center" }}>
            {template.field_schema.fields.length} fields
            {liColumns.length > 0 ? ` · repeating table (${liColumns.length} columns)` : ""}
            {" · "}AI will generate content for all of them
          </p>
        </div>
      )}

      {/* ── MANUAL MODE ── */}
      {mode === "manual" && !output && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Optional AI prefill bar */}
          <div className="w-box flat" style={{ padding: "12px 16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <textarea
                className="w-input"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Paste notes to prefill fields with AI (optional)"
                style={{ flex: 1, minHeight: 40, fontSize: 13 }}
              />
              <button
                className="w-btn sm"
                onClick={handleAIPrefill}
                disabled={busy || (!content.trim() && !inputFile)}
              >
                {busy ? "…" : "AI prefill"}
              </button>
            </div>
            {aiFilled && (
              <p className="soft" style={{ fontSize: 12, marginTop: 6 }}>
                AI has prefilled the fields below — review and edit before generating.
              </p>
            )}
          </div>

          {/* Scalar fields */}
          <div className="w-box fill" style={{ padding: 20 }}>
            <p className="w-h sm" style={{ marginBottom: 14 }}>Fields</p>
            <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))" }}>
              {template.field_schema.fields.map((f: FieldDef) => (
                <div key={f.name}>
                  <label className="w-label">{f.label}</label>
                  <input
                    className="w-input"
                    type={inputType(f.type)}
                    value={fieldValues[f.name] ?? ""}
                    onChange={(e) => setFieldValues((prev) => ({ ...prev, [f.name]: e.target.value }))}
                    placeholder={f.label}
                    style={aiFilled && fieldValues[f.name] ? { borderColor: "var(--accent)" } : undefined}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Line items */}
          {template.field_schema.line_items && liColumns.length > 0 && (
            <div className="w-box fill" style={{ padding: 16 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <span className="w-h sm">Line Items</span>
                <button className="w-btn sm ghost" onClick={addLineItem}>+ Row</button>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table className="w-table">
                  <thead>
                    <tr>
                      {liColumns.map((c) => <th key={c.name}>{c.label}</th>)}
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {lineItems.map((row, rowIdx) => (
                      <tr key={rowIdx}>
                        {liColumns.map((c) => (
                          <td key={c.name} style={{ padding: "6px 8px" }}>
                            <input
                              className="w-input flat"
                              style={{ filter: "none", minHeight: 28, fontSize: 13 }}
                              type={inputType(c.type)}
                              value={row[c.name] ?? ""}
                              onChange={(e) => updateLineItem(rowIdx, c.name, e.target.value)}
                              placeholder={c.label}
                            />
                          </td>
                        ))}
                        <td style={{ padding: "6px 8px" }}>
                          <button
                            className="w-btn ghost sm"
                            style={{ fontSize: 11, color: "#dc2626", borderColor: "#fca5a5" }}
                            onClick={() => removeLineItem(rowIdx)}
                          >
                            ×
                          </button>
                        </td>
                      </tr>
                    ))}
                    {lineItems.length === 0 && (
                      <tr>
                        <td colSpan={liColumns.length + 1} className="muted" style={{ textAlign: "center", padding: "16px 0" }}>
                          No rows. <button className="w-btn ghost sm" style={{ display: "inline-flex" }} onClick={addLineItem}>Add one</button>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              className="w-btn primary"
              onClick={handleManualGenerate}
              disabled={busy}
              style={{ fontSize: 15, padding: "8px 24px" }}
            >
              {busy ? (
                <>
                  <span style={{ display: "inline-block", width: 14, height: 14, border: "2px solid rgba(255,255,255,0.4)", borderTopColor: "#fff", borderRadius: "50%", marginRight: 8 }} className="spin" />
                  {busyLabel}
                </>
              ) : "Generate document →"}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
