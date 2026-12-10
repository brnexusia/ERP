import assert from "node:assert/strict";
import { persistAndReload, savedButStaleMessage } from "../lib/ui/action-outcome";
import { createLatestRequestGuard } from "../lib/ui/latest-request";

async function main() {
  let writes = 0;
  let reads = 0;
  const failRefresh = await persistAndReload(
    async () => { writes += 1; return "created-id"; },
    async () => { reads += 1; throw Error("Rede indisponível"); },
  );
  assert.equal(failRefresh.result, "created-id");
  assert.ok(failRefresh.refreshError instanceof Error);
  assert.equal(writes, 1, "Falha em GET nunca deve disparar novo POST.");
  assert.equal(reads, 1);
  assert.match(savedButStaleMessage, /foi salva.*Não repita/s);
  await assert.rejects(() => persistAndReload(async () => {
    writes += 1; throw Error("POST falhou");
  }, async () => { reads += 1; }), /POST falhou/);
  assert.equal(reads, 1, "Falha em escrita nunca deve iniciar o GET.");

  const guard = createLatestRequestGuard();
  const first = guard.next();
  const second = guard.next();
  const content: string[] = [];
  if (guard.isCurrent(second)) content.push("Cliente B");
  if (guard.isCurrent(first)) content.push("Cliente A");
  assert.deepEqual(content, ["Cliente B"], "Resposta A atrasada não pode sobrescrever B.");
  guard.invalidate();
  assert.equal(guard.isCurrent(second), false, "Selecionar nenhum cliente invalida requisições antigas.");
  console.log("UI: salvamento preservado e respostas tardias descartadas.");
}
void main().catch((error) => { console.error(error); process.exitCode = 1; });
