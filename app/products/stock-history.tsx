"use client";

import { useEffect, useState } from "react";
import styles from "./products.module.css";

type Values = { quantity: string | null; minimum: string | null; maximum: string | null };
type Entry = {
  id: string; createdAt: string; actorName: string;
  before: Values | null; after: Values | null; delta: string | null; reason: string | null;
};

function display(value: string | null | undefined) { return value ?? "—"; }

export function StockHistory({ productId, revision }: { productId: string; revision: number }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setEntries([]);
    setLoading(true);
    setError(null);
    fetch(`/api/products/${encodeURIComponent(productId)}/stock/history`, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error ?? "Não foi possível consultar o histórico.");
        if (current) setEntries(body.history as Entry[]);
      })
      .catch((cause: unknown) => {
        if (current) setError(cause instanceof Error ? cause.message : "Erro na consulta do estoque.");
      })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [productId, revision]);

  return (
    <section aria-label="Histórico de ajustes de estoque">
      <h3>Histórico de ajustes de estoque</h3>
      <p className={styles.hint}>Últimos 50 ajustes manuais registrados, com responsável e valores anteriores.
        Movimentações anteriores à atualização podem não ter a quantidade anterior disponível.</p>
      {loading ? <p className={styles.hint}>Carregando histórico...</p>
        : error ? <p className="erp-alert error" role="alert">{error}</p>
        : entries.length === 0 ? <p className={styles.hint}>Nenhum ajuste manual registrado.</p>
        : <div className={styles.historyOverflow}>
            <table className={styles.historyTable}>
              <thead><tr><th>Data</th><th>Responsável</th><th>Antes</th><th>Depois</th><th>Variação</th><th>Motivo</th></tr></thead>
              <tbody>{entries.map((entry) => (
                <tr key={entry.id}>
                  <td>{new Date(entry.createdAt).toLocaleString("pt-BR")}</td>
                  <td>{entry.actorName}</td>
                  <td>{display(entry.before?.quantity)}</td>
                  <td>{display(entry.after?.quantity)}</td>
                  <td>{display(entry.delta)}</td>
                  <td>{entry.reason ?? "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>}
    </section>
  );
}
