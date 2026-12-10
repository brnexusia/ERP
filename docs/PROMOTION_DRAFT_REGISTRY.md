# Promoções operacionais — motor mínimo percentual (Bloco 2)

A decisão comercial de 10/12/2026 autoriza **percentual por produto ou categoria, vigência (início/fim) e ativo/inativo**, aplicado automaticamente na montagem de orçamentos.

## Regras concretas
- Apenas `PRODUCT` e `CATEGORY` podem ser ativadas; rascunhos progressivos antigos continuam armazenados, mas sem motor e ocultos da criação de novas regras.
- Cada regra tem `discountPercent` entre 0 e 100 (exclusivos), `startsAt`, `endsAt` e `active`; datas convertidas da tela para America/Sao_Paulo com dia final até 23:59:59.999. Início e fim são inclusivos.
- Precedência: a regra específica do produto vence a regra da categoria (categoria principal do produto). Entre regras da mesma abrangência, aplica o maior percentual. Empates têm ordem estável pelo ID.
- Uma regra por linha de produto, sem somar percentuais. Desconto de linha arredondado para centavos (HALF_UP), limitado ao subtotal menos R$ 0,01.
- O preço cadastrado e as linhas brutas do orçamento permanecem intactos. `Sale.promotionDiscountAmount` e `Sale.promotionDetails` armazenam o desconto automático e sua origem. `Sale.totalAmount` é o valor líquido.
- Desconto de negociação manual existente continua separado em `Sale.discountAmount` e, se aprovado, é calculado sobre o total líquido já promocionado. Pedidos confirmados não são reprecificados ao mudar regras posteriormente.
- Cadastrar uma promoção inativa sem percentual/datas continua possível via API para preservar rascunhos antigos; ativação exige todos os campos.

## APIs e UI
`GET/POST /api/promotions`, `PATCH/DELETE /api/promotions/[id]`, tela `/promotions`. Requer `organization:manage` (OWNER/ADMIN), com isolamento por empresa e auditoria de mudanças. Na tela: nome, produto/categoria, percentual, datas, ativo/inativo, edição, exclusão e indicação de regras vigentes.

## Validação
`pnpm test:promotion-engine-unit` cobre sobreposição, prioridade, expiração, inclusão de data final e arredondamento. `pnpm test:smoke-promotion-drafts` cobre chamadas HTTP reais, criação de orçamento promocionado, alteração de ativação, snapshots, RBAC, isolamento e rascunhos legados.

## Fora do escopo
Progressivas por valor/quantidade, ofertas com valor fixo, integração real de catálogo externo e políticas complexas de combinação.
