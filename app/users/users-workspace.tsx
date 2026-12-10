"use client";
import { persistAndReload, savedButStaleMessage } from "@/lib/ui/action-outcome";
import { apiValidationMessage } from "@/lib/ui/api-validation-message";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type Role = "OWNER" | "ADMIN" | "MANAGER" | "SELLER" | "FINANCE" | "SUPPORT" | "VIEWER";
type UserRow = {
  id: string;
  role: Role;
  user: { id: string; name: string; email: string; status: "ACTIVE" | "DISABLED" };
  createdAt: string;
};
const roles: { role: Role; name: string }[] = [
  { role: "OWNER", name: "Proprietário" },
  { role: "ADMIN", name: "Administrador" },
  { role: "MANAGER", name: "Gerente" },
  { role: "SELLER", name: "Vendedor" },
  { role: "FINANCE", name: "Financeiro" },
  { role: "SUPPORT", name: "Atendimento" },
  { role: "VIEWER", name: "Consulta" },
];
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...options, cache: "no-store",
    headers: { ...(options?.body ? { "Content-Type": "application/json" } : {}), ...options?.headers },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(apiValidationMessage(data, "Não foi possível concluir a operação."));
  return data as T;
}

export function UsersWorkspace({ actorRole }: { actorRole: string }) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<Record<string, Role>>({});
  const available = roles.filter(item => actorRole === "OWNER" || item.role !== "OWNER");

  const refresh = useCallback(async () => {
    const response = await request<{ users: UserRow[] }>("/api/users");
    setUsers(response.users);
    setSelectedRole(Object.fromEntries(response.users.map(item => [item.id, item.role])));
  }, []);

  useEffect(() => {
    let active = true;
    void request<{ users: UserRow[] }>("/api/users")
      .then(result => {
        if (!active) return;
        setUsers(result.users);
        setSelectedRole(Object.fromEntries(result.users.map(item => [item.id, item.role])));
      })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "Falha ao carregar equipe."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => users.filter(item =>
    !query.trim() || [item.user.name, item.user.email, item.role]
      .some(text => text.toLowerCase().includes(query.trim().toLowerCase()))), [users, query]);

  async function perform(action: () => Promise<unknown>, success: string) {
    if (busy) return false;
    setError(null); setNotice(null); setBusy(true);
    try {
      const outcome = await persistAndReload(action, refresh);
      setNotice(outcome.refreshError ? success + " " + savedButStaleMessage : success);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao salvar.");
      return false;
    } finally { setBusy(false); }
  }

  async function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get("password") || "");
    const ok = await perform(() => request("/api/users", {
      method: "POST",
      body: JSON.stringify({
        name: String(data.get("name") || "").trim(),
        email: String(data.get("email") || "").trim().toLowerCase(),
        role: String(data.get("role") || ""),
        ...(password ? { password } : {}),
      }),
    }), "Acesso incluído nesta empresa; permissões definidas pelo perfil.");
    if (ok) { form.reset(); setCreating(false); }
  }

  async function changeRole(item: UserRow) {
    const newRole = selectedRole[item.id] ?? item.role;
    if (item.role === newRole) return;
    if (!window.confirm(`Trocar o perfil de ${item.user.name} para ${roles.find(r => r.role === newRole)?.name}?`)) return;
    await perform(() => request(`/api/users/${item.id}`, {
      method: "PATCH", body: JSON.stringify({ role: newRole }),
    }), "Perfil atualizado e auditado.");
  }

  async function removeUser(item: UserRow) {
    if (!window.confirm(`Remover o acesso de ${item.user.name} a esta empresa? Sessões ativas da empresa serão revogadas.`)) return;
    await perform(() => request(`/api/users/${item.id}`, { method: "DELETE" }),
      "Acesso à empresa revogado. O usuário não foi apagado globalmente.");
  }

  return (
    <div className="erp-page inventory-page">
      <header className="erp-page-header">
        <div>
          <p className="erp-kicker">Administração · Controle de acesso</p>
          <h1>Equipe & Acessos</h1>
          <p>Gerencie o acesso de cada usuário somente à empresa atual, com perfis e auditoria.</p>
        </div>
        <button type="button" className="primary-button" onClick={() => setCreating(x => !x)}>
          {creating ? "Fechar formulário" : "+ Adicionar usuário"}
        </button>
      </header>
      {error && <p className="erp-alert error" role="alert">{error}</p>}
      {notice && <p className="erp-alert success" role="status">{notice}</p>}
      <section className="metric-grid">
        <article className="metric-card"><span>Usuários com acesso</span><strong>{users.length}</strong><small>Nesta empresa</small></article>
        <article className="metric-card"><span>Vendedores</span><strong>{users.filter(item => item.role === "SELLER").length}</strong><small>Perfis de vendas</small></article>
        <article className="metric-card"><span>Administradores</span><strong>{users.filter(item => ["OWNER","ADMIN"].includes(item.role)).length}</strong><small>Controle de gestão</small></article>
      </section>
      {creating && <section className="erp-panel stitch-panel">
        <div className="panel-heading"><div><p className="erp-kicker">Novo acesso</p><h2>Adicionar membro</h2></div></div>
        <p className="panel-description">Para conta nova, informe uma senha inicial de ao menos dez caracteres e troque-a no primeiro acesso. Para incluir um usuário já existente no sistema, a senha pode ficar vazia: ela não será alterada.</p>
        <form className="inventory-form" onSubmit={e => { void createUser(e); }}>
          <label>Nome completo<input name="name" minLength={2} maxLength={120} required autoComplete="off" /></label>
          <label>E-mail<input name="email" type="email" required autoComplete="off" /></label>
          <label>Perfil<select name="role" defaultValue="SELLER">
            {available.map(x => <option key={x.role} value={x.role}>{x.name}</option>)}
          </select></label>
          <label className="inventory-wide">Senha inicial, somente contas novas
            <input name="password" type="password" minLength={10} maxLength={200} autoComplete="new-password" placeholder="Não será mostrada novamente" />
          </label>
          <button type="submit" className="primary-button" disabled={busy}>Adicionar usuário</button>
        </form>
      </section>}
      <section className="erp-panel stitch-panel">
        <div className="panel-heading"><div><p className="erp-kicker">Permissões por empresa</p><h2>Usuários cadastrados</h2></div></div>
        <div className="inventory-toolbar">
          <label>Buscar integrante<input aria-label="Buscar integrante" value={query} onChange={e => setQuery(e.target.value)} placeholder="Nome, e-mail ou perfil" /></label>
        </div>
        {loading ? <p className="panel-description">Carregando equipe...</p> : filtered.length ? (
          <div className="inventory-table-wrap"><table className="inventory-table">
            <thead><tr><th>Usuário</th><th>Estado</th><th>Perfil atual</th><th>Alterar perfil</th><th>Remover acesso</th></tr></thead>
            <tbody>{filtered.map(item => {
              const blocked = item.role === "OWNER" && actorRole !== "OWNER";
              return <tr key={item.id}>
                <td><strong>{item.user.name}</strong><small>{item.user.email}</small></td>
                <td>{item.user.status === "ACTIVE" ? "Ativo" : "Desativado"}</td>
                <td>{roles.find(role => role.role === item.role)?.name ?? item.role}</td>
                <td><div className="inventory-actions">
                  <select aria-label={`Perfil de ${item.user.name}`} disabled={blocked || busy} value={selectedRole[item.id] ?? item.role}
                    onChange={e => setSelectedRole(prev => ({ ...prev, [item.id]: e.target.value as Role }))}>
                    {available.map(role => <option key={role.role} value={role.role}>{role.name}</option>)}
                  </select>
                  <button type="button" className="secondary-button" disabled={blocked || busy || (selectedRole[item.id] ?? item.role) === item.role}
                    onClick={() => { void changeRole(item); }}>Salvar</button>
                </div></td>
                <td><button type="button" className="secondary-button" disabled={blocked || busy}
                  onClick={() => { void removeUser(item); }}>Revogar</button></td>
              </tr>;
            })}</tbody>
          </table></div>
        ) : <p className="panel-description">Nenhum integrante encontrado.</p>}
        <p className="panel-description">Não é permitido remover o último proprietário nem alterar o próprio perfil pela API. Cada alteração de permissão ou remoção é registrada em auditoria.</p>
      </section>
    </div>
  );
}
