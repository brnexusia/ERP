"use client";
import { useState } from "react";

export function InlineCategoryControls({ categoryId, onCreated }: {
  categoryId: string; onCreated: (id: string, child: boolean) => void;
}) {
  const [kind, setKind] = useState<"root" | "child" | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (!kind || !name.trim() || busy) return;
    if (kind === "child" && !categoryId) { setError("Selecione a categoria principal."); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/product-categories", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), parentId: kind === "child" ? categoryId : null }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.category?.id) throw new Error(data.error ?? "Não foi possível cadastrar categoria.");
      onCreated(data.category.id, kind === "child");
      setKind(null); setName("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao cadastrar categoria."); }
    finally { setBusy(false); }
  }
  return <div style={{ gridColumn: "1 / -1" }}>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      <button type="button" className="secondary-button" disabled={busy}
        onClick={() => { setKind("root"); setName(""); setError(""); }}>+ Nova categoria</button>
      <button type="button" className="secondary-button" disabled={busy || !categoryId}
        onClick={() => { setKind("child"); setName(""); setError(""); }}>+ Nova subcategoria</button>
    </div>
    {kind && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginTop: 10 }}>
      <label style={{ flex: "1 1 200px" }}>
        {kind === "root" ? "Nome da nova categoria" : "Nome da nova subcategoria"}
        <input aria-label={kind === "root" ? "Nome da nova categoria" : "Nome da nova subcategoria"}
          value={name} maxLength={120} onChange={(e) => setName(e.target.value)}/>
      </label>
      <button type="button" className="primary-button" disabled={busy || !name.trim()}
        onClick={() => void save()}>Cadastrar e selecionar</button>
      <button type="button" className="secondary-button" disabled={busy} onClick={() => setKind(null)}>Cancelar</button>
    </div>}
    {error && <p className="erp-alert error" role="alert">{error}</p>}
  </div>;
}
