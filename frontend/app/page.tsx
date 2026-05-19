"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getTemplates, Template } from "@/lib/api";

type Filter = "all" | "recent";

export default function HomePage() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");

  useEffect(() => {
    getTemplates()
      .then(setTemplates)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const now = Date.now();
  const visible = templates.filter((t) => {
    if (filter === "recent") {
      const age = now - new Date(t.created_at).getTime();
      if (age > 7 * 24 * 60 * 60 * 1000) return false;
    }
    if (search.trim()) {
      return t.name.toLowerCase().includes(search.trim().toLowerCase());
    }
    return true;
  });

  return (
    <main className="stage">
      {/* Page header */}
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
          Templates
        </h1>
        <input
          className="w-input ghost"
          style={{ maxWidth: 220, minHeight: 32 }}
          placeholder="Search templates…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Link href="/upload" className="w-btn primary">
          + New template
        </Link>
      </div>

      {/* Filters + segmented */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 24,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            className={`w-chip ${filter === "all" ? "solid" : "ghost"}`}
            onClick={() => setFilter("all")}
          >
            All {templates.length}
          </button>
          <button
            className={`w-chip ${filter === "recent" ? "solid" : "ghost"}`}
            onClick={() => setFilter("recent")}
          >
            Recent
          </button>
        </div>

        <div className="w-segmented">
          <span
            data-active={view === "grid" ? "" : undefined}
            onClick={() => setView("grid")}
            title="Grid view"
          >
            &#9632;&#9632;
          </span>
          <span
            data-active={view === "list" ? "" : undefined}
            onClick={() => setView("list")}
            title="List view"
          >
            &#9776;
          </span>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div
          className="w-box flat"
          style={{ borderColor: "#dc2626", color: "#dc2626", marginBottom: 16 }}
        >
          Failed to load templates: {error}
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
      {!loading && !error && templates.length === 0 && (
        <div
          className="w-box dashed flat"
          style={{
            textAlign: "center",
            padding: "60px 20px",
            borderColor: "var(--ink-faint)",
          }}
        >
          <div
            className="w-doc-thumb"
            style={{
              width: 48,
              height: 60,
              margin: "0 auto 16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 20,
            }}
          />
          <p className="w-h sm" style={{ marginBottom: 6 }}>
            No templates yet
          </p>
          <p className="soft" style={{ fontSize: 13, marginBottom: 16 }}>
            Upload your first .docx quotation template to get started.
          </p>
          <Link href="/upload" className="w-btn primary">
            Upload Template
          </Link>
        </div>
      )}

      {/* Empty filtered state */}
      {!loading && !error && templates.length > 0 && visible.length === 0 && (
        <div
          className="w-box dashed flat"
          style={{ textAlign: "center", padding: "40px 20px" }}
        >
          <p className="soft">No templates match your search.</p>
        </div>
      )}

      {/* Grid view */}
      {!loading && visible.length > 0 && view === "grid" && (
        <div
          style={{
            display: "grid",
            gap: 16,
            gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
          }}
        >
          {visible.map((t) => (
            <TemplateCard key={t.id} template={t} />
          ))}
        </div>
      )}

      {/* List view */}
      {!loading && visible.length > 0 && view === "list" && (
        <div className="w-box flat" style={{ padding: 0, overflow: "hidden" }}>
          <table className="w-table">
            <thead>
              <tr>
                <th>Template</th>
                <th>Fields</th>
                <th>Created</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((t) => (
                <tr key={t.id}>
                  <td>
                    <span style={{ fontFamily: "var(--font-hand)", fontWeight: 600 }}>
                      {t.name}
                    </span>
                  </td>
                  <td>
                    <span className="w-chip ghost">
                      {t.field_schema.fields.length} fields
                    </span>
                    {t.field_schema.line_items && (
                      <span className="w-chip ghost" style={{ marginLeft: 4 }}>
                        line items
                      </span>
                    )}
                  </td>
                  <td style={{ fontSize: 13, color: "var(--ink-soft)" }}>
                    {new Date(t.created_at).toLocaleDateString()}
                  </td>
                  <td>
                    <Link href={`/generate/${t.id}`} className="w-btn sm primary">
                      Generate
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

function TemplateCard({ template: t }: { template: Template }) {
  return (
    <div className="w-box fill" style={{ padding: 16 }}>
      {/* Doc thumb */}
      <div
        className="w-doc-thumb"
        style={{
          width: "100%",
          height: 64,
          marginBottom: 14,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 24,
          color: "var(--ink-soft)",
        }}
      >
        &#128203;
      </div>

      {/* Title */}
      <p
        style={{
          fontFamily: "var(--font-hand)",
          fontWeight: 600,
          fontSize: 16,
          color: "var(--ink)",
          marginBottom: 8,
          lineHeight: 1.3,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {t.name}
      </p>

      {/* Chips */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
        <span className="w-chip ghost">
          {t.field_schema.fields.length} field
          {t.field_schema.fields.length !== 1 ? "s" : ""}
        </span>
        {t.field_schema.line_items && (
          <span className="w-chip ghost">line items</span>
        )}
      </div>

      {/* Footer */}
      <div
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
      >
        <span style={{ fontSize: 12, color: "var(--ink-soft)", fontFamily: "var(--font-hand)" }}>
          {new Date(t.created_at).toLocaleDateString()}
        </span>
        <Link href={`/generate/${t.id}`} className="w-btn sm primary">
          Generate
        </Link>
      </div>
    </div>
  );
}
