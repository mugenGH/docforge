"use client";

import { useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createTemplate, updateTemplate, Template, FieldDef, FieldSchema } from "@/lib/api";

type Phase = "drop" | "uploading" | "review" | "saving";

interface EditableField extends FieldDef {
  _deleted?: boolean;
}

function StepChips({ phase }: { phase: Phase }) {
  const step1Active = phase === "drop" || phase === "uploading";
  const step2Active = phase === "review" || phase === "saving";

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 28 }}>
      <span className={`w-chip ${step1Active ? "solid" : "accent"}`}>1 Upload</span>
      <span className="muted" style={{ fontSize: 16 }}>›</span>
      <span className={`w-chip ${step2Active ? "accent" : "ghost"}`}>2 Review fields</span>
      <span className="muted" style={{ fontSize: 16 }}>›</span>
      <span className="w-chip ghost">3 Generate</span>
    </div>
  );
}

export default function UploadPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [phase, setPhase] = useState<Phase>("drop");
  const [dragging, setDragging] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  // After upload:
  const [template, setTemplate] = useState<Template | null>(null);
  const [fields, setFields] = useState<EditableField[]>([]);
  const [liColumns, setLiColumns] = useState<EditableField[]>([]);

  // ── Drag-and-drop ────────────────────────────────────────────────────────

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(true);
  }, []);

  const handleDragLeave = useCallback(() => setDragging(false), []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) handleFile(file);
    },
    [name] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  };

  async function handleFile(file: File) {
    if (!file.name.endsWith(".docx")) {
      setError("Please upload a .docx file.");
      return;
    }
    setError(null);
    const templateName = name.trim() || file.name.replace(/\.docx$/, "");
    setPhase("uploading");
    try {
      const t = await createTemplate(file, templateName);
      setTemplate(t);
      setFields(t.field_schema.fields.map((f) => ({ ...f })));
      setLiColumns(t.field_schema.line_items?.columns.map((c) => ({ ...c })) ?? []);
      setPhase("review");
    } catch (err) {
      setError((err as Error).message);
      setPhase("drop");
    }
  }

  // ── Field editing ────────────────────────────────────────────────────────

  function updateField(idx: number, key: keyof FieldDef, value: string) {
    setFields((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  }

  function deleteField(idx: number) {
    setFields((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateLiColumn(idx: number, key: keyof FieldDef, value: string) {
    setLiColumns((prev) => prev.map((c, i) => (i === idx ? { ...c, [key]: value } : c)));
  }

  // ── Confirm / save ───────────────────────────────────────────────────────

  async function handleConfirm() {
    if (!template) return;
    setError(null);
    setPhase("saving");

    const newSchema: FieldSchema = {
      fields: fields.filter((f) => !f._deleted),
      line_items: template.field_schema.line_items
        ? {
            token_row_marker: template.field_schema.line_items.token_row_marker,
            columns: liColumns,
          }
        : null,
    };

    try {
      await updateTemplate(template.id, newSchema);
      router.push(`/generate/${template.id}`);
    } catch (err) {
      setError((err as Error).message);
      setPhase("review");
    }
  }

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <main className="stage" style={{ maxWidth: 760 }}>
      {/* Back link */}
      <div style={{ marginBottom: 20 }}>
        <Link href="/" className="w-btn ghost sm">
          ← Templates
        </Link>
      </div>

      <h1 className="w-h lg" style={{ marginBottom: 24 }}>
        Upload Template
      </h1>

      <StepChips phase={phase} />

      {/* Error */}
      {error && (
        <div
          className="w-box flat"
          style={{ borderColor: "#dc2626", color: "#dc2626", marginBottom: 16 }}
        >
          {error}
        </div>
      )}

      {/* ── Phase: drop / uploading ── */}
      {(phase === "drop" || phase === "uploading") && (
        <div className="w-box fill" style={{ padding: 24 }}>
          {/* Name input */}
          <div style={{ marginBottom: 20 }}>
            <label className="w-label">Template name</label>
            <input
              className="w-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Service Agreement, Invoice, Report"
              disabled={phase === "uploading"}
            />
          </div>

          {/* Drop zone */}
          <div
            className={`w-box dashed flat`}
            style={{
              padding: "48px 20px",
              textAlign: "center",
              cursor: phase === "uploading" ? "default" : "pointer",
              background: dragging ? "var(--accent-soft)" : "var(--paper)",
              borderColor: dragging ? "var(--ink)" : undefined,
              transition: "background 0.15s",
            }}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => phase !== "uploading" && fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx"
              style={{ display: "none" }}
              onChange={handleFileInput}
            />

            {phase === "uploading" ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <div
                  style={{
                    width: 28,
                    height: 28,
                    border: "3px solid var(--paper-rule)",
                    borderTopColor: "var(--accent)",
                    borderRadius: "50%",
                  }}
                  className="spin"
                />
                <p style={{ fontFamily: "var(--font-hand)", color: "var(--ink-soft)" }}>
                  Analyzing with AI…
                </p>
              </div>
            ) : (
              <>
                {/* DocThumb icon */}
                <div
                  className="w-doc-thumb"
                  style={{
                    width: 48,
                    height: 60,
                    margin: "0 auto 16px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 22,
                    color: "var(--ink-faint)",
                  }}
                >
                  &#128196;
                </div>
                <p style={{ fontFamily: "var(--font-hand)", fontSize: 15, marginBottom: 4 }}>
                  Drop .docx here
                </p>
                <p className="muted" style={{ fontSize: 12 }}>
                  or click to browse
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Phase: review / saving ── */}
      {(phase === "review" || phase === "saving") && template && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* AI detection banner */}
          <div className="w-box accent flat" style={{ padding: "12px 16px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <p style={{ fontFamily: "var(--font-hand)", fontSize: 14, margin: 0 }}>
                AI detected{" "}
                <strong>{fields.length} scalar field{fields.length !== 1 ? "s" : ""}</strong>
                {template.field_schema.line_items
                  ? ` and a line-item table`
                  : ""}
                .
              </p>
              <button
                className="w-btn sm accent"
                onClick={() => {
                  /* already showing all — no-op */
                }}
              >
                Accept all
              </button>
            </div>
          </div>

          {/* Scalar fields table */}
          <div className="w-box flat fill" style={{ padding: 0, overflow: "hidden" }}>
            <div style={{ padding: "16px 16px 0" }}>
              <p className="w-h sm">Scalar Fields</p>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table className="w-table">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Label</th>
                    <th>Type</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {fields.map((f, i) => (
                    <tr key={f.name}>
                      <td>
                        <span className="w-token">{`{{${f.name}}}`}</span>
                      </td>
                      <td>
                        <input
                          className="w-input flat"
                          style={{ filter: "none", minHeight: 28, fontSize: 13 }}
                          type="text"
                          value={f.label}
                          onChange={(e) => updateField(i, "label", e.target.value)}
                        />
                      </td>
                      <td>
                        <select
                          className="w-input flat"
                          style={{ filter: "none", minHeight: 28, fontSize: 13, width: "auto" }}
                          value={f.type}
                          onChange={(e) => updateField(i, "type", e.target.value)}
                        >
                          <option value="text">text</option>
                          <option value="date">date</option>
                          <option value="number">number</option>
                        </select>
                      </td>
                      <td>
                        <button
                          className="w-btn ghost sm"
                          style={{ fontSize: 11, padding: "2px 8px", color: "#dc2626", borderColor: "#fca5a5" }}
                          onClick={() => deleteField(i)}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                  {fields.length === 0 && (
                    <tr>
                      <td colSpan={4} className="muted" style={{ textAlign: "center", padding: "20px 0" }}>
                        No scalar fields detected.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Line items table */}
          {liColumns.length > 0 && (
            <div className="w-box flat fill" style={{ padding: 0, overflow: "hidden" }}>
              <div style={{ padding: "16px 16px 0" }}>
                <p className="w-h sm">Line Item Columns</p>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table className="w-table">
                  <thead>
                    <tr>
                      <th>Token</th>
                      <th>Label</th>
                      <th>Type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {liColumns.map((c, i) => (
                      <tr key={c.name}>
                        <td>
                          <span className="w-token">{`{{${c.name}}}`}</span>
                        </td>
                        <td>
                          <input
                            className="w-input flat"
                            style={{ filter: "none", minHeight: 28, fontSize: 13 }}
                            type="text"
                            value={c.label}
                            onChange={(e) => updateLiColumn(i, "label", e.target.value)}
                          />
                        </td>
                        <td>
                          <select
                            className="w-input flat"
                            style={{ filter: "none", minHeight: 28, fontSize: 13, width: "auto" }}
                            value={c.type}
                            onChange={(e) => updateLiColumn(i, "type", e.target.value)}
                          >
                            <option value="text">text</option>
                            <option value="date">date</option>
                            <option value="number">number</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Actions */}
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
            <button className="w-btn ghost" onClick={() => setPhase("drop")}>
              Start over
            </button>
            <button
              className="w-btn primary"
              onClick={handleConfirm}
              disabled={phase === "saving"}
            >
              {phase === "saving" && (
                <span
                  style={{
                    display: "inline-block",
                    width: 14,
                    height: 14,
                    border: "2px solid rgba(255,255,255,0.4)",
                    borderTopColor: "#fff",
                    borderRadius: "50%",
                  }}
                  className="spin"
                />
              )}
              Confirm &amp; continue →
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
