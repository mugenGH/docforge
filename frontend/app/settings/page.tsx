"use client";

import { useState, useRef, useEffect } from "react";
import {
  getAppSettings,
  updateAppSettings,
  testLlmConnection,
  AppSettings,
} from "@/lib/api";

// ── Provider / model catalogue ────────────────────────────────────────────────

const PROVIDERS = [
  { id: "anthropic", label: "Anthropic" },
  { id: "openai",    label: "OpenAI" },
  { id: "custom",    label: "Custom / OpenAI-compatible" },
];

const SUGGESTED_MODELS: Record<string, { id: string; label: string }[]> = {
  anthropic: [
    { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5 — fast & cheap" },
    { id: "claude-sonnet-4-6",         label: "Claude Sonnet 4.6 — balanced" },
    { id: "claude-opus-4-7",           label: "Claude Opus 4.7 — most capable" },
  ],
  openai: [
    { id: "gpt-4o",       label: "GPT-4o — flagship multimodal" },
    { id: "gpt-4o-mini",  label: "GPT-4o mini — fast & cheap" },
    { id: "gpt-4-turbo",  label: "GPT-4 Turbo — strong reasoning" },
    { id: "gpt-3.5-turbo",label: "GPT-3.5 Turbo — cheapest" },
  ],
  custom: [],
};

const KEY_LABELS: Record<string, string> = {
  anthropic: "Anthropic API key",
  openai:    "OpenAI API key",
  custom:    "API key (leave blank if not required)",
};

const KEY_PLACEHOLDERS: Record<string, string> = {
  anthropic: "sk-ant-…",
  openai:    "sk-…",
  custom:    "optional",
};

// ── Local settings ────────────────────────────────────────────────────────────

interface LocalSettings {
  companyName: string;
  tagline: string;
  brandColor: string;
  numberingPattern: string;
  nextNumber: number;
  resetPeriod: "never" | "yearly" | "monthly";
  validFor: string;
  paymentTerms: string;
  currency: string;
  tax: string;
  fontStyle: "clean" | "sketch";
  docFont: "sans" | "serif" | "mono";
}

const DEFAULTS: LocalSettings = {
  companyName: "",
  tagline: "",
  brandColor: "#f59e0b",
  numberingPattern: "DOC-{YYYY}-{####}",
  nextNumber: 1,
  resetPeriod: "yearly",
  validFor: "30",
  paymentTerms: "Net 30",
  currency: "USD",
  tax: "0",
  fontStyle: "clean",
  docFont: "sans",
};

const LOCAL_KEY = "qf-settings";

function loadLocal(): LocalSettings {
  if (typeof window === "undefined") return { ...DEFAULTS };
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

type Section = "appearance" | "brand" | "numbering" | "defaults" | "llm" | "team";

// ── Component ─────────────────────────────────────────────────────────────────

export default function SettingsPage() {
  // Local (browser-side) settings
  const [local, setLocal] = useState<LocalSettings>({ ...DEFAULTS });
  const [savedLocal, setSavedLocal] = useState<LocalSettings>({ ...DEFAULTS });

  // LLM settings (synced with backend)
  const DEFAULT_LLM: AppSettings = { provider: "anthropic", model: "claude-haiku-4-5-20251001", base_url: null, api_key_set: false };
  const [llm, setLlm] = useState<AppSettings>(DEFAULT_LLM);
  const [savedLlm, setSavedLlm] = useState<AppSettings>(DEFAULT_LLM);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [llmLoading, setLlmLoading] = useState(true);

  // Test connection state
  const [testStatus, setTestStatus] = useState<null | "testing" | "ok" | "fail">(null);
  const [testMsg, setTestMsg] = useState("");

  const [activeSection, setActiveSection] = useState<Section>("appearance");
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [logoName, setLogoName] = useState<string | null>(null);

  useEffect(() => {
    const l = loadLocal();
    setLocal(l);
    setSavedLocal(l);
    document.documentElement.setAttribute("data-font", l.fontStyle);

    getAppSettings()
      .then((s) => { setLlm(s); setSavedLlm(s); })
      .catch(() => {})
      .finally(() => setLlmLoading(false));
  }, []);

  function setLocalField<K extends keyof LocalSettings>(k: K, v: LocalSettings[K]) {
    setLocal((prev) => ({ ...prev, [k]: v }));
  }

  function setFontStyle(style: "clean" | "sketch") {
    setLocalField("fontStyle", style);
    document.documentElement.setAttribute("data-font", style);
    localStorage.setItem("qf-font-style", style);
  }

  function setProvider(p: string) {
    const defaultModel = SUGGESTED_MODELS[p]?.[0]?.id ?? "";
    setLlm((prev) => ({ ...prev, provider: p, model: defaultModel, base_url: null }));
    setApiKeyInput("");
    setTestStatus(null);
  }

  // Dirty detection
  const localDirty = JSON.stringify(local) !== JSON.stringify(savedLocal);
  const llmDirty =
    llm.provider !== savedLlm.provider ||
    llm.model !== savedLlm.model ||
    (llm.base_url ?? "") !== (savedLlm.base_url ?? "") ||
    apiKeyInput.length > 0;
  const anyDirty = localDirty || llmDirty;
  const changedCount = (Object.keys(local) as (keyof LocalSettings)[]).filter(
    (k) => local[k] !== savedLocal[k]
  ).length + (llmDirty ? 1 : 0);

  async function handleSave() {
    setSaving(true);
    setSaveMsg(null);
    try {
      // Persist local settings to localStorage
      localStorage.setItem(LOCAL_KEY, JSON.stringify(local));
      setSavedLocal({ ...local });

      // Push LLM settings to backend
      const updated = await updateAppSettings({
        provider: llm.provider,
        model: llm.model,
        apiKey: apiKeyInput || undefined,
        baseUrl: llm.base_url ?? undefined,
      });
      setLlm(updated);
      setSavedLlm(updated);
      setApiKeyInput("");

      setSaveMsg("Saved!");
      setTimeout(() => setSaveMsg(null), 2000);
    } catch (e) {
      setSaveMsg(`Error: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  function handleDiscard() {
    setLocal({ ...savedLocal });
    setLlm({ ...savedLlm });
    setApiKeyInput("");
    setTestStatus(null);
    document.documentElement.setAttribute("data-font", savedLocal.fontStyle);
  }

  async function handleTestLlm() {
    setTestStatus("testing");
    setTestMsg("");
    try {
      const r = await testLlmConnection();
      if (r.ok) {
        setTestStatus("ok");
        setTestMsg(`Connected — replied: "${r.response}"`);
      } else {
        setTestStatus("fail");
        setTestMsg(r.error ?? "Connection failed");
      }
    } catch (e) {
      setTestStatus("fail");
      setTestMsg((e as Error).message);
    }
  }

  const navItems: { id: Section; label: string }[] = [
    { id: "appearance", label: "Appearance" },
    { id: "brand",      label: "Brand" },
    { id: "numbering",  label: "Numbering" },
    { id: "defaults",   label: "Defaults" },
    { id: "llm",        label: "AI / LLM" },
    { id: "team",       label: "Team" },
  ];

  const suggestedModels = SUGGESTED_MODELS[llm.provider] ?? [];

  return (
    <div className="stage" style={{ maxWidth: 880 }}>
      <h1 className="w-h lg" style={{ marginBottom: 24 }}>Settings</h1>

      <div style={{ display: "flex", gap: 24, alignItems: "flex-start" }}>
        {/* Side nav */}
        <div
          className="w-box fill flat"
          style={{ padding: "8px 0", minWidth: 160, position: "sticky", top: 90, flexShrink: 0 }}
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveSection(item.id)}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                padding: "8px 16px",
                fontFamily: "var(--font-hand)",
                fontSize: 14,
                background: activeSection === item.id ? "var(--accent-soft)" : "transparent",
                color: activeSection === item.id ? "var(--ink)" : "var(--ink-soft)",
                border: "none",
                cursor: "pointer",
                borderLeft: activeSection === item.id ? "3px solid var(--accent)" : "3px solid transparent",
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Main content */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 16 }}>

          {/* ── Appearance ── */}
          {activeSection === "appearance" && (
            <div className="w-box fill" style={{ padding: 24 }}>
              <p className="w-h sm" style={{ marginBottom: 20 }}>Appearance</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <div>
                  <label className="w-label" style={{ marginBottom: 10 }}>App font style</label>
                  <div style={{ display: "flex", gap: 12 }}>
                    {(["clean", "sketch"] as const).map((style) => {
                      const active = local.fontStyle === style;
                      return (
                        <button
                          key={style}
                          onClick={() => setFontStyle(style)}
                          style={{
                            padding: "14px 20px",
                            border: `2px solid ${active ? "var(--accent)" : "var(--ink-faint)"}`,
                            borderRadius: 10,
                            background: active ? "var(--accent-soft)" : "var(--paper)",
                            cursor: "pointer",
                            textAlign: "left",
                            minWidth: 160,
                          }}
                        >
                          <div style={{
                            fontFamily: style === "sketch" ? "var(--font-patrick-hand), cursive" : "Inter, system-ui, sans-serif",
                            fontSize: style === "sketch" ? 18 : 15,
                            color: "var(--ink)",
                            marginBottom: 4,
                          }}>
                            {style === "clean" ? "Clean" : "Sketch"}
                          </div>
                          <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--ink-faint)" }}>
                            {style === "clean" ? "Inter · readable" : "Patrick Hand · hand-drawn"}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <p className="muted" style={{ fontSize: 11, marginTop: 8 }}>
                    Sketchy is great for demos; clean is easier day-to-day. Headings stay in Caveat either way.
                  </p>
                </div>
                <div>
                  <label className="w-label">Generated document font</label>
                  <select
                    className="w-input"
                    value={local.docFont}
                    onChange={(e) => setLocalField("docFont", e.target.value as LocalSettings["docFont"])}
                    style={{ maxWidth: 240 }}
                  >
                    <option value="sans">Sans-serif (Calibri)</option>
                    <option value="serif">Serif (Times New Roman)</option>
                    <option value="mono">Monospace (Courier New)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* ── Brand ── */}
          {activeSection === "brand" && (
            <div className="w-box fill" style={{ padding: 24 }}>
              <p className="w-h sm" style={{ marginBottom: 20 }}>Brand</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div>
                  <label className="w-label">Company name</label>
                  <input className="w-input" type="text" value={local.companyName}
                    onChange={(e) => setLocalField("companyName", e.target.value)} placeholder="Acme Corp" />
                </div>
                <div>
                  <label className="w-label">Tagline</label>
                  <input className="w-input" type="text" value={local.tagline}
                    onChange={(e) => setLocalField("tagline", e.target.value)} placeholder="Quality you can count on" />
                </div>
                <div>
                  <label className="w-label">Logo</label>
                  <div className="w-box dashed flat" style={{ padding: "24px 16px", textAlign: "center", cursor: "pointer" }}
                    onClick={() => logoInputRef.current?.click()}>
                    <input ref={logoInputRef} type="file" accept="image/*" style={{ display: "none" }}
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) setLogoName(f.name); }} />
                    {logoName
                      ? <p style={{ fontFamily: "var(--font-hand)", fontSize: 13 }}>{logoName}</p>
                      : <>
                          <p className="soft" style={{ fontSize: 13 }}>Drop image or click to upload</p>
                          <p className="muted" style={{ fontSize: 11 }}>PNG, JPG, SVG — max 2 MB</p>
                        </>}
                  </div>
                </div>
                <div>
                  <label className="w-label">Brand color</label>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <input type="color" value={local.brandColor}
                      onChange={(e) => setLocalField("brandColor", e.target.value)}
                      style={{ width: 40, height: 40, border: "1.5px solid var(--ink)", borderRadius: 6, cursor: "pointer", padding: 2, background: "var(--paper)" }} />
                    <span className="w-token">{local.brandColor}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── Numbering ── */}
          {activeSection === "numbering" && (
            <div className="w-box fill" style={{ padding: 24 }}>
              <p className="w-h sm" style={{ marginBottom: 20 }}>Document Numbering</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div>
                  <label className="w-label">Pattern</label>
                  <input className="w-input" type="text" value={local.numberingPattern}
                    onChange={(e) => setLocalField("numberingPattern", e.target.value)} placeholder="Q-{YYYY}-{####}" />
                  <p className="muted" style={{ fontSize: 11, marginTop: 4 }}>
                    Tokens: {"{YYYY}"} year · {"{MM}"} month · {"{####}"} padded number
                  </p>
                </div>
                <div>
                  <label className="w-label">Next number</label>
                  <input className="w-input" type="number" min={1} value={local.nextNumber}
                    onChange={(e) => setLocalField("nextNumber", parseInt(e.target.value) || 1)}
                    style={{ maxWidth: 120 }} />
                </div>
                <div>
                  <label className="w-label">Reset period</label>
                  <select className="w-input" value={local.resetPeriod}
                    onChange={(e) => setLocalField("resetPeriod", e.target.value as LocalSettings["resetPeriod"])}
                    style={{ maxWidth: 180 }}>
                    <option value="never">Never</option>
                    <option value="yearly">Yearly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* ── Defaults ── */}
          {activeSection === "defaults" && (
            <div className="w-box fill" style={{ padding: 24 }}>
              <p className="w-h sm" style={{ marginBottom: 20 }}>Document Defaults</p>
              <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))" }}>
                <div>
                  <label className="w-label">Valid for (days)</label>
                  <input className="w-input" type="number" min={1} value={local.validFor}
                    onChange={(e) => setLocalField("validFor", e.target.value)} />
                </div>
                <div>
                  <label className="w-label">Payment terms</label>
                  <input className="w-input" type="text" value={local.paymentTerms}
                    onChange={(e) => setLocalField("paymentTerms", e.target.value)} placeholder="Net 30" />
                </div>
                <div>
                  <label className="w-label">Currency</label>
                  <select className="w-input" value={local.currency}
                    onChange={(e) => setLocalField("currency", e.target.value)}>
                    <option value="USD">USD — US Dollar</option>
                    <option value="EUR">EUR — Euro</option>
                    <option value="GBP">GBP — British Pound</option>
                    <option value="INR">INR — Indian Rupee</option>
                    <option value="AUD">AUD — Australian Dollar</option>
                    <option value="CAD">CAD — Canadian Dollar</option>
                  </select>
                </div>
                <div>
                  <label className="w-label">Default tax (%)</label>
                  <input className="w-input" type="number" min={0} max={100} step={0.1} value={local.tax}
                    onChange={(e) => setLocalField("tax", e.target.value)} />
                </div>
              </div>
            </div>
          )}

          {/* ── AI / LLM ── */}
          {activeSection === "llm" && (
            <div className="w-box fill" style={{ padding: 24 }}>
              <p className="w-h sm" style={{ marginBottom: 6 }}>AI / LLM</p>
              <p className="soft" style={{ fontSize: 13, marginBottom: 20 }}>
                Used to analyze .docx templates and extract fields from freeform notes. Works with Anthropic, OpenAI, or any OpenAI-compatible endpoint (Ollama, LM Studio, Together AI…).
              </p>

              {llmLoading ? (
                <p className="muted" style={{ fontSize: 13 }}>Loading…</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>

                  {/* Provider */}
                  <div>
                    <label className="w-label">Provider</label>
                    <div style={{ display: "flex", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
                      {PROVIDERS.map((p) => {
                        const active = llm.provider === p.id;
                        return (
                          <button
                            key={p.id}
                            onClick={() => setProvider(p.id)}
                            style={{
                              padding: "8px 16px",
                              border: `2px solid ${active ? "var(--accent)" : "var(--ink-faint)"}`,
                              borderRadius: 8,
                              background: active ? "var(--accent-soft)" : "var(--paper)",
                              fontFamily: "var(--font-hand)",
                              fontSize: 13,
                              cursor: "pointer",
                              color: "var(--ink)",
                            }}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Model */}
                  <div>
                    <label className="w-label">Model</label>
                    {suggestedModels.length > 0 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4, marginBottom: 8 }}>
                        {suggestedModels.map((m) => {
                          const active = llm.model === m.id;
                          return (
                            <button
                              key={m.id}
                              onClick={() => setLlm((prev) => ({ ...prev, model: m.id }))}
                              style={{
                                padding: "10px 14px",
                                border: `2px solid ${active ? "var(--accent)" : "var(--ink-faint)"}`,
                                borderRadius: 8,
                                background: active ? "var(--accent-soft)" : "var(--paper)",
                                cursor: "pointer",
                                textAlign: "left",
                                display: "flex",
                                alignItems: "center",
                                gap: 10,
                              }}
                            >
                              <span style={{
                                width: 12, height: 12, borderRadius: "50%",
                                border: "2px solid var(--ink)",
                                background: active ? "var(--ink)" : "transparent",
                                flexShrink: 0,
                              }} />
                              <div>
                                <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--ink)" }}>{m.id}</span>
                                <span style={{ fontSize: 12, color: "var(--ink-soft)", marginLeft: 8 }}>{m.label}</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <input
                      className="w-input mono"
                      type="text"
                      value={llm.model}
                      onChange={(e) => setLlm((prev) => ({ ...prev, model: e.target.value }))}
                      placeholder={llm.provider === "custom" ? "e.g. llama3, mistral, phi3" : "or type a custom model ID"}
                      style={{ maxWidth: 360 }}
                    />
                    <p className="muted" style={{ fontSize: 11, marginTop: 4 }}>
                      {llm.provider === "custom"
                        ? "Must match the model name as your endpoint expects it."
                        : "You can also type any model ID not listed above."}
                    </p>
                  </div>

                  {/* Base URL (custom only) */}
                  {llm.provider === "custom" && (
                    <div>
                      <label className="w-label">Base URL</label>
                      <input
                        className="w-input mono"
                        type="url"
                        value={llm.base_url ?? ""}
                        onChange={(e) => setLlm((prev) => ({ ...prev, base_url: e.target.value || null }))}
                        placeholder="http://localhost:11434/v1"
                      />
                      <p className="muted" style={{ fontSize: 11, marginTop: 4 }}>
                        OpenAI-compatible endpoint. For Ollama: <span className="mono">http://localhost:11434/v1</span>
                      </p>
                    </div>
                  )}

                  {/* API key */}
                  <div>
                    <label className="w-label">{KEY_LABELS[llm.provider] ?? "API key"}</label>
                    <input
                      className="w-input"
                      type="password"
                      value={apiKeyInput}
                      onChange={(e) => setApiKeyInput(e.target.value)}
                      placeholder={
                        llm.api_key_set
                          ? "●●●●●●●● (already set — paste to update)"
                          : KEY_PLACEHOLDERS[llm.provider] ?? "your-api-key"
                      }
                      autoComplete="off"
                    />
                    {llm.api_key_set && !apiKeyInput && (
                      <p className="soft" style={{ fontSize: 11, marginTop: 4 }}>
                        ✓ A key is stored. Leave blank to keep the current key.
                      </p>
                    )}
                    {!llm.api_key_set && llm.provider !== "custom" && (
                      <p className="muted" style={{ fontSize: 11, marginTop: 4 }}>
                        You can also set the key in the server .env file.
                      </p>
                    )}
                  </div>

                  {/* Test connection */}
                  <div>
                    <button
                      className="w-btn ghost sm"
                      onClick={handleTestLlm}
                      disabled={testStatus === "testing"}
                      style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
                    >
                      {testStatus === "testing" && (
                        <span style={{ width: 12, height: 12, border: "2px solid var(--ink-faint)", borderTopColor: "var(--ink)", borderRadius: "50%", display: "inline-block" }} className="spin" />
                      )}
                      {testStatus === "testing" ? "Testing…" : "⚡ Test connection"}
                    </button>
                    {testStatus === "ok" && (
                      <p style={{ fontSize: 12, color: "#16a34a", marginTop: 6 }}>✓ {testMsg}</p>
                    )}
                    {testStatus === "fail" && (
                      <p style={{ fontSize: 12, color: "#dc2626", marginTop: 6 }}>✗ {testMsg}</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Team ── */}
          {activeSection === "team" && (
            <div className="w-box fill flat" style={{ padding: 24, textAlign: "center" }}>
              <p className="w-h sm" style={{ marginBottom: 8 }}>Team</p>
              <p className="soft" style={{ fontSize: 13 }}>Team collaboration coming soon.</p>
            </div>
          )}
        </div>
      </div>

      {/* Sticky save bar */}
      {anyDirty && (
        <div style={{
          position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 100,
          padding: "12px 28px",
          background: "var(--accent)",
          borderTop: "1.5px solid var(--ink)",
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
        }}>
          <span style={{ fontFamily: "var(--font-hand)", fontSize: 14, color: "var(--ink)" }}>
            {changedCount} unsaved change{changedCount !== 1 ? "s" : ""}
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="w-btn ghost sm" onClick={handleDiscard}>Discard</button>
            <button className="w-btn primary sm" onClick={handleSave} disabled={saving}>
              {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
      )}

      {saveMsg && (
        <div style={{ position: "fixed", bottom: 20, right: 20, zIndex: 200, padding: "10px 18px" }}
          className="w-box accent flat">
          {saveMsg}
        </div>
      )}
    </div>
  );
}
