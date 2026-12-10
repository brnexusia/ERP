"use client";
import { apiValidationMessage } from "@/lib/ui/api-validation-message";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { saoPauloDayISO } from "@/lib/dates/sao-paulo-day";

type Seller = { id: string; user: { id: string; name: string; email?: string; status: string } };
type Goal = { id: string; metric: "REVENUE" | "SALES" | "CLIENTS"; targetValue: string;
  actualValue: string; progressPercent: string; achieved: boolean; status: string;
  startAt: string; endAt: string; note: string | null };
type Client = { id: string; name: string; whatsapp: string | null };
type Profile = {
  seller: { membershipId: string; user: { name: string; email: string } };
  assignedClients: Client[];
  performance: { sales: number; revenue: string; uniqueClients: number; averageTicket: string;
    channels: Record<string, { sales: number; revenue: string }> };
  goals: Goal[];
};
const currency = (v: string | number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v));
const metricText = (key: Goal["metric"]) => ({ REVENUE: "Faturamento", SALES: "Vendas", CLIENTS: "Clientes" })[key];
const date = (v: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short",
  timeZone: "America/Sao_Paulo" }).format(new Date(v));
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init, cache: "no-store",
    headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(apiValidationMessage(data, "Falha ao consultar vendedores."));
  return data as T;
}

export function SellersWorkspace({ canManage }: { canManage: boolean }) {
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [showGoal, setShowGoal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadProfile = useCallback(async (id: string, startDate: string, endDate: string) => {
    const params = new URLSearchParams();
    if (startDate) params.set("start", saoPauloDayISO(startDate));
    if (endDate) params.set("end", saoPauloDayISO(endDate, true));
    const response = await request<{ profile: Profile }>(`/api/sellers/${id}/profile?${params}`);
    setProfile(response.profile);
  }, []);

  useEffect(() => {
    let alive = true;
    void request<{ sellers: Seller[] }>("/api/sellers")
      .then(async data => {
        if (!alive) return;
        setSellers(data.sellers);
        if (data.sellers.length) {
          const first = data.sellers[0].id;
          setSelectedId(first);
          const response = await request<{ profile: Profile }>(`/api/sellers/${first}/profile`);
          if (alive) setProfile(response.profile);
        }
      })
      .catch(cause => { if (alive) setError(cause instanceof Error ? cause.message : "Falha ao carregar vendedores."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  async function selectSeller(id: string) {
    setSelectedId(id); setProfile(null); setError(null); setNotice(null); setShowGoal(false); setLoading(true);
    try { await loadProfile(id, start, end); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao abrir perfil."); }
    finally { setLoading(false); }
  }

  async function applyFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId) return;
    setError(null); setLoading(true);
    try { await loadProfile(selectedId, start, end); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Período inválido."); }
    finally { setLoading(false); }
  }

  async function createGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId || busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const first = String(data.get("startAt") ?? "");
    const last = String(data.get("endAt") ?? "");
    if (!first || !last || first > last) { setError("Selecione um período válido para a meta."); return; }
    setBusy(true); setError(null); setNotice(null);
    try {
      await request(`/api/sellers/${selectedId}/goals`, {
        method: "POST",
        body: JSON.stringify({
          metric: data.get("metric"),
          targetValue: String(data.get("targetValue") ?? ""),
          startAt: saoPauloDayISO(first),
          endAt: saoPauloDayISO(last, true),
          note: String(data.get("note") ?? "") || null,
        }),
      });
      await loadProfile(selectedId, start, end);
      form.reset(); setShowGoal(false); setNotice("Meta criada com período explícito e histórico auditado.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Erro ao cadastrar meta."); }
    finally { setBusy(false); }
  }

  const currentSeller = sellers.find(item => item.id === selectedId);
  return (
    <div className="erp-page inventory-page">
      <header className="erp-page-header"><div>
        <p className="erp-kicker">Etapa 2 · Operação comercial</p>
        <h1>Vendedores & Metas</h1>
        <p>Carteira, faturamento pago, desempenho por canal e metas com datas definidas.</p>
      </div></header>
      {error && <p className="erp-alert error" role="alert">{error}</p>}
      {notice && <p className="erp-alert success" role="status">{notice}</p>}
      <section className="erp-panel stitch-panel">
        <div className="panel-heading"><div><p className="erp-kicker">Carteira comercial</p><h2>Selecionar vendedor</h2></div>
          {canManage && <a href="/users" className="secondary-button">Gerenciar equipe</a>}</div>
        <div className="inventory-toolbar">
          <label>Vendedor<select aria-label="Selecionar vendedor" disabled={loading || busy} value={selectedId}
            onChange={event => { void selectSeller(event.target.value); }}>
            {!sellers.length && <option value="">Sem vendedores</option>}
            {sellers.map(seller => <option key={seller.id} value={seller.id}>{seller.user.name}{seller.user.email ? ` · ${seller.user.email}` : ""}</option>)}
          </select></label>
          <form className="inventory-actions" onSubmit={event => { void applyFilter(event); }}>
            <label>De<input type="date" value={start} onChange={event => setStart(event.target.value)} /></label>
            <label>Até<input type="date" value={end} onChange={event => setEnd(event.target.value)} /></label>
            <button type="submit" className="secondary-button" disabled={loading || busy || !selectedId}>Aplicar período</button>
          </form>
        </div>
      </section>
      {loading && <section className="erp-panel">Carregando perfil...</section>}
      {!loading && !sellers.length && <section className="erp-panel">
        Nenhum vendedor ativo cadastrado nesta empresa. Adicione um usuário com perfil de vendedor em Equipe & Acessos.
      </section>}
      {profile && currentSeller && <>
        <section className="metric-grid">
          <article className="metric-card"><span>Vendas pagas</span><strong>{profile.performance.sales}</strong><small>No período selecionado</small></article>
          <article className="metric-card"><span>Faturamento realizado</span><strong>{currency(profile.performance.revenue)}</strong><small>Somente vendas pagas</small></article>
          <article className="metric-card"><span>Clientes atendidos</span><strong>{profile.performance.uniqueClients}</strong><small>Clientes únicos</small></article>
          <article className="metric-card"><span>Ticket médio</span><strong>{currency(profile.performance.averageTicket)}</strong><small>Vendas pagas no período</small></article>
        </section>
        <section className="erp-panel stitch-panel">
          <div className="panel-heading"><div><p className="erp-kicker">Performance do vendedor</p><h2>Canais de venda</h2></div></div>
          <div className="inventory-table-wrap"><table className="inventory-table">
            <thead><tr><th>Canal</th><th>Quantidade</th><th>Faturamento</th></tr></thead>
            <tbody>{Object.entries(profile.performance.channels).map(([channel, values]) => (
              <tr key={channel}><td>{({WHATSAPP:"WhatsApp",SITE:"Site",PHYSICAL_STORE:"Loja física"} as Record<string,string>)[channel] || channel}</td>
                <td>{values.sales}</td><td>{currency(values.revenue)}</td></tr>
            ))}</tbody>
          </table></div>
        </section>
        <section className="erp-panel stitch-panel">
          <div className="panel-heading"><div><p className="erp-kicker">Metas comerciais</p><h2>Objetivos e realização</h2></div>
            {canManage && <button type="button" className="primary-button" onClick={() => setShowGoal(v=>!v)}>
              {showGoal ? "Fechar" : "+ Definir meta"}
            </button>}</div>
          <p className="panel-description">As metas utilizam resultados efetivamente pagos e apenas o intervalo informado. A fórmula de comissões é tratada separadamente.</p>
          {showGoal && canManage && <form className="inventory-form" onSubmit={event => { void createGoal(event); }}>
            <label>Indicador<select name="metric" defaultValue="REVENUE">
              <option value="REVENUE">Faturamento (R$)</option><option value="SALES">Vendas (quantidade)</option><option value="CLIENTS">Clientes (quantidade)</option>
            </select></label>
            <label>Objetivo<input name="targetValue" type="number" min="0.01" step="0.01" required /></label>
            <label>Início<input name="startAt" type="date" required /></label>
            <label>Fim<input name="endAt" type="date" required /></label>
            <label className="inventory-wide">Observação<input name="note" maxLength={500} /></label>
            <button className="primary-button" type="submit" disabled={busy}>Cadastrar meta</button>
          </form>}
          {profile.goals.length ? <div className="inventory-table-wrap"><table className="inventory-table">
            <thead><tr><th>Métrica</th><th>Período</th><th>Objetivo</th><th>Realizado</th><th>Atingimento</th><th>Situação</th></tr></thead>
            <tbody>{profile.goals.map(goal => <tr key={goal.id}>
              <td>{metricText(goal.metric)}</td><td>{date(goal.startAt)} – {date(goal.endAt)}</td>
              <td>{goal.metric==="REVENUE" ? currency(goal.targetValue) : goal.targetValue}</td>
              <td>{goal.metric==="REVENUE" ? currency(goal.actualValue) : goal.actualValue}</td>
              <td>{Number(goal.progressPercent).toFixed(1)}%</td>
              <td>{goal.achieved ? "Atingida" : goal.status === "ACTIVE" ? "Em andamento" : goal.status}</td>
            </tr>)}</tbody>
          </table></div> : <p className="panel-description">Nenhuma meta cadastrada.</p>}
        </section>
        <section className="erp-panel stitch-panel">
          <div className="panel-heading"><div><p className="erp-kicker">Carteira de clientes</p><h2>{profile.assignedClients.length} cliente(s) atribuído(s)</h2></div></div>
          {profile.assignedClients.length ? <div className="inventory-table-wrap"><table className="inventory-table">
            <thead><tr><th>Cliente</th><th>WhatsApp</th></tr></thead>
            <tbody>{profile.assignedClients.map(client => <tr key={client.id}><td>{client.name}</td><td>{client.whatsapp || "—"}</td></tr>)}</tbody>
          </table></div> : <p className="panel-description">Sem clientes atribuídos a este vendedor.</p>}
        </section>
      </>}
    </div>
  );
}
