# Estoque — histórico manual auditável

O escopo oficial da Etapa 3 exige cadastro/quantidade mínima-máxima e inteligência de estoque. O histórico não modifica a política comercial de baixa física, ainda pendente de aprovação.

- `PATCH /api/products/:id/stock`: quantidade, mínimo e máximo absolutos; `reason` de 3–500 caracteres opcional. A transação no PostgreSQL é serializável, com até 3 tentativas em conflitos transitórios.
- Cada ajuste aprovado produz um evento `PRODUCT_STOCK_UPDATE` em `AuditLog` com identidade do operador, valores antes/depois, diferença na quantidade e motivo. O evento e a atualização física fazem commit na mesma transação.
- `GET /api/products/:id/stock/history`: no máximo 50 ajustes manuais, com `inventory:read`, tenant scope e sem dados de credenciais/custo. Registros legados têm campos faltantes representados por `null`, sem inventar quantidade inicial.
- A tela de Produto mostra o histórico; ajustes recentes atualizam a lista.
- **Sem baixa automática após venda:** orçamento, confirmação, liquidação ou expedição não debitam estoque enquanto o negócio não definir o momento apropriado.
- **Release gate preservado:** se o Módulo 3 está bloqueado, middleware retorna 403 nas rotas de estoque e impede a interface.

Homologação: `scripts/smoke-products.ts` verifica auditoria, limites inválidos, leitura permitida, escrita proibida, valores antes/depois e isolamento multiempresa em PostgreSQL de CI.
