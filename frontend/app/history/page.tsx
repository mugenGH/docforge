"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  listDocuments,
  getTemplates,
  getDownloadUrl,
  GeneratedDocWithFields,
  Template,
} from "@/lib/api";

export default function HistoryPage() {
  const [docs, setDocs] = useState<GeneratedDocWithFields[]>([]);
  const [templates, setTemplates] = useState<Map<string, Template>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    Promise.all([listDocuments(), getTemplates()])
      .then(([docsData, tplData]) => {
        setDocs(docsData);
        setTemplates(new Map(tplData.map((t) => [t.id, t])));
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  function docSummary(fv: Record<string, string>): string {
    const values = Object.values(fv).filter(Boolean);
    return values[0] ?? "—";
  }

  const visible = docs.filter((d) => {
    if (!search.trim()) return true;
    const summary = docSummary(d.field_values).toLowerCase();
    const tplName = (templates.get(d.template_id)?.name ?? "").toLowerCase();
    const q = search.trim().toLowerCase();
    return summary.includes(q) || tplName.includes(q);
  });

  return (
    <main className="stage">
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          marginBottom: 20,
          flexWrap: "wrap",
        }}
      >
        <h1 className="w-h lg" style={{ flex: 1 }}>
          Documents
        </h1>
        <input
          className="w-input ghost"
          style={{ maxWidth: 220, minHeight: 32 }}
          placeholder="Search documents…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Link href="/" className="w-btn primary">
          + New document
        </Link>
      </div>

      {/* Filter chips */}
      <div style={{ display: "flex", gap: 6, marginBottom: 20, flexWrap: "wrap" }}>
        <span className="w-chip solid">All {docs.length}</span>
      </div>

      {/* Error */}
      {error && (
        <div
          className="w-box flat"
          style={{ borderColor: "#dc2626", color: "#dc2626", marginBottom: 16 }}
        >
          Failed to load documents: {error}
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div style={{ display: "flex", justifyContent: "center", padding: "60px 0" }}>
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
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && docs.length === 0 && (
        <div
          className="w-box dashed flat"
          style={{ textAlign: "center", padding: "60px 20px" }}
        >
          <p className="w-h sm" style={{ marginBottom: 8 }}>
            No documents yet
          </p>
          <p className="soft" style={{ fontSize: 13, marginBottom: 16 }}>
            Generate your first document from a template.
          </p>
          <Link href="/" className="w-btn primary">
            Browse Templates
          </Link>
        </div>
      )}

      {/* Document list */}
      {!loading && !error && visible.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {visible.map((d, i) => {
            const tplName = templates.get(d.template_id)?.name ?? d.template_id.slice(0, 8);
            const fieldEntries = Object.entries(d.field_values).filter(([, v]) => v);
            return (
              <div
                key={d.id}
                className="w-box fill flat"
                style={{ padding: "14px 16px" }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  {/* Index */}
                  <span
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontSize: 12,
                      color: "var(--ink-faint)",
                      paddingTop: 3,
                      minWidth: 32,
                    }}
                  >
                    {String(i + 1).padStart(3, "0")}
                  </span>

                  {/* Main info */}
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <p
                      style={{
                        fontFamily: "var(--font-hand)",
                        fontWeight: 600,
                        fontSize: 15,
                        lineHeight: 1.3,
                        marginBottom: 6,
                        color: "var(--ink)",
                      }}
                    >
                      {tplName}
                    </p>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {fieldEntries.slice(0, 3).map(([k, v]) => (
                        <span key={k} className="w-chip ghost" style={{ fontSize: 12 }}>
                          {v}
                        </span>
                      ))}
                      {fieldEntries.length === 0 && (
                        <span className="muted" style={{ fontSize: 12 }}>No field values</span>
                      )}
                    </div>
                  </div>

                  {/* Date + downloads */}
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "flex-end",
                      gap: 8,
                    }}
                  >
                    <span style={{ fontSize: 12, color: "var(--ink-soft)", fontFamily: "var(--font-hand)" }}>
                      {new Date(d.created_at).toLocaleDateString()}
                    </span>
                    <div style={{ display: "flex", gap: 6 }}>
                      <a
                        href={getDownloadUrl(d.id, "docx")}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-btn sm ghost"
                      >
                        ↓ .docx
                      </a>
                      <a
                        href={getDownloadUrl(d.id, "pdf")}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-btn sm ghost"
                      >
                        ↓ .pdf
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* No search results */}
      {!loading && !error && docs.length > 0 && visible.length === 0 && (
        <div
          className="w-box dashed flat"
          style={{ textAlign: "center", padding: "40px 20px" }}
        >
          <p className="soft">No documents match your search.</p>
        </div>
      )}
    </main>
  );
}
