"use client";
import { apiValidationMessage } from "@/lib/ui/api-validation-message";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { persistAndReload, savedButStaleMessage } from "@/lib/ui/action-outcome";
import styles from "./promotions.module.css";

type Kind = "PRODUCT" | "CATEGORY" | "PROGRESSIVE_VALUE" | "PROGRESSIVE_QUANTITY";
type Draft = {
  id: string; name: string; kind: Kind; notes: string | null;
  discountPercent: string | null; startsAt: string | null; endsAt: string | null;
  active: boolean; createdAt: string;
  product: { id: string; name: string; sku: string } | null;
  category: { id: string; name: string } | null;
};
type Product = { id: string; name: string; sku: string };
type Category = { id: string; name: string; parentId: string | null };
type FormValues = {
  name: string; kind: "PRODUCT" | "CATEGORY"; productId: string; categoryId: string;
  notes: string; discountPercent: string; startsOn: string; endsOn: string; active: boolean;
};

const initial = (): FormValues => ({
  name: "", kind: "PRODUCT", productId: "", categoryId: "", notes: "",
  discountPercent: "", startsOn: "", endsOn: "", active: true,
});
const dateOnly = (date: string | null) => date
  ? new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date(date))
  : "";
const localToUtc = (day: string, end = false) =>
  new Date(day + (end ? "T23:59:59.999-03:00" : "T00:00:00-03:00")).toISOString();
const formattedDate = (date: string | null) => date
  ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(date))
  : "Não definida";

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    cache: "no-store", ...init,
    headers: {
      ...(typeof init?.body === "string" ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(apiValidationMessage(data, "Operação não concluída."));
  return data as T;
}

export function PromotionsWorkspace() {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [form, setForm] = useState<FormValues>(initial);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [a, b, c] = await Promise.all([
      requestJson<{ drafts: Draft[] }>("/api/promotions"),
      requestJson<{ products: Product[] }>("/api/products"),
      requestJson<{ categories: Category[] }>("/api/product-categories"),
    ]);
    setDrafts(a.drafts); setProducts(b.products); setCategories(c.categories);
  }, []);
  useEffect(() => {
    let mounted = true;
    void load().catch((cause: unknown) => {
      if (mounted) setError(cause instanceof Error ? cause.message : "Falha ao carregar promoções.");
    }).finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [load]);

  const operational = drafts.filter((item) => item.kind === "PRODUCT" || item.kind === "CATEGORY");
  const legacy = drafts.filter((item) => item.kind !== "PRODUCT" && item.kind !== "CATEGORY");
  const now = Date.now();
  const inEffect = (item: Draft) => item.active && Boolean(item.startsAt && item.endsAt) &&
    new Date(item.startsAt!).getTime() <= now && now <= new Date(item.endsAt!).getTime();

  function openEdit(item: Draft) {
    if (item.kind !== "PRODUCT" && item.kind !== "CATEGORY") return;
    setEditingId(item.id);
    setForm({
      name: item.name, kind: item.kind,
      productId: item.product?.id ?? "", categoryId: item.category?.id ?? "",
      notes: item.notes ?? "", discountPercent: item.discountPercent ?? "",
      startsOn: dateOnly(item.startsAt), endsOn: dateOnly(item.endsAt), active: item.active,
    });
    setError(null); setNotice(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null); setNotice(null); setBusy(true);
    try {
      if (!form.startsOn || !form.endsOn || !form.discountPercent) {
        throw Error("Informe percentual e as datas de início e fim.");
      }
      const details = {
        name: form.name, notes: form.notes || null,
        discountPercent: form.discountPercent.replace(",", "."),
        startsAt: localToUtc(form.startsOn),
        endsAt: localToUtc(form.endsOn, true),
        active: form.active,
      };
      if (editingId) {
        await requestJson("/api/promotions/" + editingId, {
          method: "PATCH", body: JSON.stringify(details),
        });
      } else {
        await requestJson("/api/promotions", {
          method: "POST", body: JSON.stringify({
            ...details, kind: form.kind,
            ...(form.kind === "PRODUCT" ? { productId: form.productId } : { categoryId: form.categoryId }),
          }),
        });
      }
      setForm(initial()); setEditingId(null);
      const outcome = await persistAndReload(async () => undefined, load);
      const message = "Promoção salva. Novos orçamentos aplicam a regra somente dentro da vigência.";
      setNotice(outcome.refreshError ? message + " " + savedButStaleMessage : message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar a promoção.");
    } finally { setBusy(false); }
  }

  async function toggle(item: Draft) {
    if (busy) return;
    if (!item.discountPercent || !item.startsAt || !item.endsAt) {
      openEdit(item);
      setError("Complete o percentual e a vigência antes de ativar esta regra.");
      return;
    }
    setError(null); setNotice(null); setBusy(true);
    try {
      await requestJson("/api/promotions/" + item.id, {
        method: "PATCH", body: JSON.stringify({ active: !item.active }),
      });
      const outcome = await persistAndReload(async () => undefined, load);
      const message = item.active ? "Promoção desativada para novos orçamentos."
        : "Promoção ativada. A aplicação respeita as datas cadastradas.";
      setNotice(outcome.refreshError ? message + " " + savedButStaleMessage : message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao alterar a promoção.");
    } finally { setBusy(false); }
  }

  async function remove(item: Draft) {
    if (busy || !window.confirm(
      "Excluir " + item.name + "? Os descontos já registrados em orçamentos não serão alterados.",
    )) return;
    setError(null); setNotice(null); setBusy(true);
    try {
      await requestJson("/api/promotions/" + item.id, { method: "DELETE" });
      const outcome = await persistAndReload(async () => undefined, load);
      if (editingId === item.id) { setForm(initial()); setEditingId(null); }
      const message = "Regra excluída. Orçamentos existentes mantêm seus valores.";
      setNotice(outcome.refreshError ? message + " " + savedButStaleMessage : message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao excluir a promoção.");
    } finally { setBusy(false); }
  }

  return (
    <div className="erp-page">
      <header className="erp-page-header stitch-hero">
        <div>
          <p className="erp-kicker">Administração · Promoções</p>
          <h1>Promoções</h1>
          <p>Desconto percentual automático por produto ou categoria nos novos orçamentos.</p>
        </div>
      </header>
      <div className="erp-alert neutral" role="note">
        Regras sem acumular: promoção do <strong>produto</strong> prevalece sobre a da categoria.
        Entre regras do mesmo tipo, vale o maior percentual. Vigência inclusiva no fuso America/Sao_Paulo.
        Os descontos ficam registrados no orçamento; alterar uma regra não muda orçamentos já salvos.
        Promoções progressivas ainda não têm motor e não podem ser ativadas.
      </div>
      {error && <div className="erp-alert error" role="alert">{error}</div>}
      {notice && <div className="erp-alert success" role="status">{notice}</div>}
      <div className="metric-grid">
        <div className="metric-card"><span>Regras operacionais</span><strong>{operational.length}</strong></div>
        <div className="metric-card"><span>Em vigor agora</span><strong>{operational.filter(inEffect).length}</strong></div>
        <div className="metric-card"><span>Inativas</span><strong>{operational.filter((item) => !item.active).length}</strong></div>
      </div>
      <section className="erp-panel">
        <div className="panel-heading"><h2>{editingId ? "Editar promoção" : "Criar promoção"}</h2></div>
        <form className={styles.form} onSubmit={(event) => void save(event)}>
          <label>Nome<input required maxLength={160} value={form.name}
            onChange={(event) => setForm((s) => ({ ...s, name: event.target.value }))} /></label>
          <label>Aplicar desconto<select value={form.kind} disabled={Boolean(editingId)}
            onChange={(event) => setForm((s) => ({ ...s, kind: event.target.value as FormValues["kind"], productId: "", categoryId: "" }))}>
            <option value="PRODUCT">A um produto</option><option value="CATEGORY">A uma categoria</option>
          </select></label>
          {form.kind === "PRODUCT" && <label>Produto<select required disabled={Boolean(editingId)}
            value={form.productId} onChange={(event) => setForm((s) => ({ ...s, productId: event.target.value }))}>
            <option value="">Selecione um produto</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.sku}</option>)}
          </select></label>}
          {form.kind === "CATEGORY" && <label>Categoria<select required disabled={Boolean(editingId)}
            value={form.categoryId} onChange={(event) => setForm((s) => ({ ...s, categoryId: event.target.value }))}>
            <option value="">Selecione uma categoria</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>}
          <label>Desconto (%)<input required type="number" min="0.01" max="99.99" step="0.01"
            value={form.discountPercent} onChange={(event) => setForm((s) => ({ ...s, discountPercent: event.target.value }))} /></label>
          <label>Início (São Paulo)<input required type="date" value={form.startsOn}
            onChange={(event) => setForm((s) => ({ ...s, startsOn: event.target.value }))} /></label>
          <label>Fim (São Paulo)<input required type="date" min={form.startsOn || undefined}
            value={form.endsOn} onChange={(event) => setForm((s) => ({ ...s, endsOn: event.target.value }))} /></label>
          <label className={styles.check}><input type="checkbox" checked={form.active}
            onChange={(event) => setForm((s) => ({ ...s, active: event.target.checked }))} />
            Ativa dentro da vigência</label>
          <label className={styles.wide}>Observações (opcional)<textarea maxLength={2000} rows={2}
            value={form.notes} onChange={(event) => setForm((s) => ({ ...s, notes: event.target.value }))} /></label>
          <div className={styles.actions}>
            {editingId && <button className="secondary-button" type="button"
              onClick={() => {setEditingId(null);setForm(initial());}}>Cancelar edição</button>}
            <button type="submit" className="primary-button" disabled={busy}>
              {busy ? "Salvando..." : editingId ? "Salvar alterações" : "Cadastrar promoção"}
            </button>
          </div>
        </form>
      </section>
      <section className="erp-panel">
        <div className="panel-heading"><h2>Promoções por produto e categoria</h2></div>
        {loading ? <p className="empty-state">Carregando...</p> : (
          <div className="client-table-wrap">
            <table className="client-table">
              <thead><tr><th>Promoção</th><th>Aplicação</th><th>Desconto</th>
                <th>Vigência</th><th>Situação</th><th>Ações</th></tr></thead>
              <tbody>{operational.map((item) => <tr key={item.id}>
                <td><strong>{item.name}</strong>{item.notes && <small>{item.notes}</small>}</td>
                <td>{item.kind === "PRODUCT" ? item.product?.name : item.category?.name}</td>
                <td>{item.discountPercent ? item.discountPercent + "%" : "Sem regra"}</td>
                <td>{formattedDate(item.startsAt)} a {formattedDate(item.endsAt)}</td>
                <td><span className={"status-chip " + (inEffect(item) ? "success" : "warning")}>
                  {inEffect(item) ? "Em vigor" : item.active ? "Fora da vigência" : "Inativa"}
                </span></td>
                <td>
                  <button className="table-action" type="button" disabled={busy} onClick={() => openEdit(item)}>Editar</button>{" "}
                  <button className="table-action" type="button" disabled={busy} onClick={() => void toggle(item)}>
                    {item.active ? "Desativar" : "Ativar"}
                  </button>{" "}
                  <button className="table-action" type="button" disabled={busy} onClick={() => void remove(item)}>Excluir</button>
                </td>
              </tr>)}</tbody>
            </table>
            {operational.length === 0 && <p className="empty-state">Nenhuma regra de desconto cadastrada.</p>}
          </div>
        )}
      </section>
      {legacy.length > 0 && <section className="erp-panel">
        <div className="panel-heading"><h2>Rascunhos legados sem motor</h2></div>
        <p>Registros de descontos progressivos foram preservados, mas não afetam preços nem podem ser ativados.</p>
        {legacy.map((item) => <div key={item.id} className={styles.actions}>
          <span>{item.name} · {item.kind === "PROGRESSIVE_VALUE" ? "Por valor" : "Por quantidade"}</span>
          <button type="button" className="table-action" disabled={busy} onClick={() => void remove(item)}>Excluir rascunho</button>
        </div>)}
      </section>}
    </div>
  );
}
