# Progresso — ERP Pedro

Estados: ⬜ Não iniciado · 🟡 Em construção · 🟠 Funcional · 🔵 Em homologação · ✅ Fechado.

**Regra:** 🟠 indica base funcional operando com testes, ainda podendo depender de Stitch ou complementos externos. ✅ exige funcionalidade, dados, segurança, testes e visual aplicável efetivamente fechados.

## Marcos

| # | Progresso | Estado |
|---|---|---|
| 1 | Fundação do sistema | ✅ Fechado |
| 2 | Design system + estrutura visual | 🟡 Em construção |
| 3 | Gestão de Clientes | 🔵 Em homologação |
| 4 | Crédito, Vale e CRM | 🔵 Em homologação |
| 5 | Produtos e estrutura de estoque | 🟠 Funcional |
| 6 | Estoque inteligente | 🟡 Em construção |
| 7 | Fluxo comercial | 🟠 Funcional |
| 8 | Pagamentos e entrega | 🟠 Funcional |
| 9 | Vendedoras, metas e comissões | 🟡 Em construção |
| 10 | Relatórios e dashboards | 🟡 Em construção |
| 11 | Financeiro | 🟠 Funcional |
| 12 | Promoções e catálogo | 🟡 Em construção |
| 13 | Integrações | 🟡 Em construção |
| 14 | Preparação como produto | 🟡 Em construção |
| 15 | Homologação final | 🔵 Em homologação |

## 1 — Fundação ✅

Next.js/TypeScript/PostgreSQL/Prisma, migrations, autenticação e sessão persistida, troca autenticada de senha com verificação da senha atual e revogação das sessões paralelas, `Organization`/`User`/`Membership`, RBAC, auditoria, healthchecks, backup/restore e CI estão operacionais. O isolamento multiempresa existe na aplicação e possui defesa em profundidade no PostgreSQL: relações operacionais críticas, sessões e conciliação financeira não podem misturar tenants mesmo em escrita direta no banco.

O fechamento da fundação não implica fechamento visual; a interface final continua subordinada ao Stitch.

## 2 — Design system + estrutura visual 🟡

O Stitch aprovado é a fonte visual obrigatória para shell/sidebar, cabeçalhos, cards, dashboards, tabelas, gráficos, filtros, formulários, botões, ícones, modais, estados, tipografia, cores, espaçamentos e responsividade. Dashboard Geral, Clientes & CRM, Produtos & Estoque e o design system são explicitamente citados como telas já desenhadas.

**Bloqueio:** a referência disponível no PDF não possui detalhe suficiente para declarar fidelidade tela/estado/responsividade. Nenhum visual provisório será marcado como final.

## 3 — Gestão de Clientes 🔵

Cadastro/consulta/edição tenant-scoped, nome/razão, CPF/CNPJ, endereço, WhatsApp, e-mail, segmento, vendedora responsável, histórico real de compras pagas, perfil comercial e perfil central estão funcionais. O perfil central também reúne crédito, vale, CRM, suporte e histórico explícito de pagamentos, incluindo registros pagos/pendentes, valor, vencimento/liquidação e venda/vendedora de origem. Auditoria, permissões e bloqueio cross-tenant também estão validados.

A interface operacional da Etapa 1 está disponível em `/clients`, com busca/listagem, cadastro completo, alertas de inatividade e acesso ao perfil central. Ela entrou em homologação funcional, sem substituir a obrigação de comparação final com o Stitch.

**Pendente para ✅:** homologação visual tela a tela conforme Stitch completo e integração real VaxChat/VaxLab.

## 4 — Crédito, Vale e CRM 🔵

Linha de crédito com limite/utilizado/disponível/movimentos, vale com saldo/movimentos, CRM com histórico/follow-up/conclusão, segmentos e `X dias` de inatividade configurável estão funcionais. Constraints críticas, auditoria e isolamento multiempresa estão ativos.

A interface de cliente expõe segmentação, crédito, vale e CRM; `/clients/settings` expõe configuração de inatividade, grupos e a prontidão de VaxChat/VaxLab.

O perfil central do cliente também mostra agora categorias compradas (quantidade/valor/participação em itens das vendas pagas) e formas de pagamento efetivas (resumo por método e histórico de lançamentos, status, vencimento, liquidação e vendedora), sem criar fórmula comercial adicional.

A central operacional `/alerts` reúne a detecção in-app de clientes que alcançaram o prazo configurado e produtos com estoque baixo, com navegação diretamente ao cadastro/produto correspondente. Não há serviço externo de mensagens nem nova regra automática de negócio. O alerta do cliente e o perfil comercial agora compartilham a mesma contagem de dias desde a última compra paga ou desde o cadastro quando não há compras, evitando divergências entre as duas telas.

**Pendente para ✅:** homologação visual final conforme Stitch completo e chamadas/sincronizações reais de VaxChat/VaxLab. Movimentações manuais de crédito e vale exigem agora OWNER/ADMIN/MANAGER/FINANCE; vendedores e suporte continuam podendo operar o CRM, mas não alterar saldos manualmente.

## Gate da Etapa 1 — Gestão de Clientes 🔵

O fechamento controlado da primeira etapa está documentado em `docs/MODULE_1_CLOSEOUT.md`. O comando `pnpm test:module-1` concentra autenticação, gestão de clientes, crédito, vale, CRM, inatividade, perfil central, histórico de pagamentos, registry de VaxChat/VaxLab e troca autenticada de senha.

**Regra de ordem:** a Etapa 2 não deve ser tratada como novo foco de construção enquanto a Etapa 1 não tiver os bloqueios externos resolvidos. O código já existente de etapas posteriores é preservado, mas não justifica declarar a Etapa 1 como ✅ antes do Stitch completo e das integrações Vax reais.

## Gate técnico da Etapa 2 — Vendas, Relatórios e Comissões

O checklist de homologação com os **13 requisitos oficiais** e suas evidências está em `docs/MODULE_2_CLOSEOUT.md`. O comando `pnpm test:module-2` agrega os testes integrados de vendas, pagamentos, perfil do cliente, relatórios, metas, comissões, SAC e logística. A suíte Chromium (`pnpm test:browser`) agora exerce também `/sales`, `/reports`, `/commissions` e `/support` em desktop/mobile, com screenshots e verificação de responsividade. Esses gates comprovam comportamento técnico, **não** aprovação comercial ou paridade Stitch. Fechamento do Módulo 2 depende ainda de política de comissões validada, envio real de rastreio via provedores, aceite operacional e design.

## 5 — Produtos e estrutura de estoque 🟠

Produto possui nome, SKU, código de barras, categoria/subcategoria, marca/fabricante, descrição, atributos, fotos/variação, custo, preço, unidade, estoque atual/mínimo/máximo, APIs tenant-scoped, auditoria e armazenamento real de imagens. O catálogo automático lê a mesma base de produtos.

A página operacional `/products` já oferece catálogo de produtos, filtros, detalhes, cadastro/edição, subcategorias, controle manual de quantidade e imagens por variação, com edição protegida por `inventory:write`.

**Pendente para ✅:** confronto visual tela a tela de Produtos & Estoque conforme Stitch completo.

## 6 — Estoque inteligente 🟡

Já existem alerta de estoque baixo, mínimo/máximo, quantidade vendida, faturamento, vendas pagas, última venda, estoque e categorias predominantes por cliente. A base factual da Curva ABC calcula ranking, participação e participação acumulada por período explícito, usando `REVENUE` ou `SOLD_QUANTITY`. Produtos com baixa saída também podem ser identificados quando o usuário informa explicitamente período, métrica (`REVENUE`, `SOLD_QUANTITY` ou `PAID_SALES`) e limiar; nenhum valor padrão é presumido.

A página operacional `/products/intelligence` permite consultar métricas de vendas pagas, participação acumulada, baixa saída por limiar escolhido e classificação A/B/C opcional quando o operador informa explicitamente os limites cumulativos A e B da consulta. Não existe classificação padrão persistida ou automática.

**Aguardando regra objetiva:** regra automática/padrão de baixa saída, faixas A/B/C oficiais por empresa, periodicidade e momento da baixa/reserva física. Sem limites informados pelo usuário, a distribuição ABC não atribui classes.

## 7 — Fluxo comercial 🟠

`Cliente → Orçamento → Pedido → Pagamento` funciona no mesmo `sale.id`, preservando cliente, vendedora, canal, itens, preço congelado, pagamentos e histórico. A timeline agrega transições, pagamentos, suporte e entrega. Canais: WhatsApp, Site e Loja Física.

**Pendente para ✅:** interface fiel ao Stitch e decisão de baixa física do estoque.

## 8 — Pagamentos e entrega 🟠

Cartão, Pix, boleto e cheque; pagamento pendente/quitado; boleto/cheque com vencimento opcional; pagamentos parciais; atendimento/pós-venda/reclamações/SAC; retirada; Correios; transportadora e comprovantes privados estão funcionais e isolados por empresa. O histórico explícito por cliente registra também as formas utilizadas e seus estados.

**Pendente para ✅:** envio real de rastreio por e-mail/WhatsApp, provedores/templates/gatilhos e interface final.

## 9 — Vendedoras, metas e comissões 🟡

Já implementado: carteira da vendedora, venda vinculada à responsável, vendas pagas, faturamento, clientes únicos, ticket médio, canais e filtro por período.

Metas são funcionais sem presumir periodicidade: cada meta escolhe uma métrica prevista no escopo (`REVENUE`, `SALES` ou `CLIENTS`) e informa `startAt`/`endAt`. O realizado usa somente vendas `PAID`; o ERP calcula realizado, percentual, atingimento e estado `UPCOMING`/`ACTIVE`/`ENDED`. Criação/edição/exclusão são auditadas e o PostgreSQL impede vínculo com vendedora de outro tenant. O perfil da vendedora expõe metas reais.

**Ainda pendente:** fórmula/base/momento das comissões, tratamento de estornos/devoluções, eventual fluxo específico de treinamento/desenvolvimento além dos indicadores já disponíveis e interface final. Comissões continuam explicitamente sem cálculo automático enquanto não houver regra aprovada.

## 10 — Relatórios e dashboards 🟡

Já existem vendas/faturamento por período, ticket médio geral/novos/antigos, canais, performance por vendedora, ranking de compradores, classificação sem compra/novo/recorrente, inatividade por `X dias`, formas de pagamento, categorias predominantes e métricas de produto. A comparação de redução de compras também está disponível de forma factual quando o usuário informa dois períodos explícitos e escolhe a métrica `REVENUE` ou `PURCHASES`; o sistema compara somente vendas `PAID` e não presume janela ou limiar padrão.

O Dashboard Geral agrega comercial, clientes, inatividade, estoque baixo e financeiro e inclui metas por vendedora com identidade, alvo, realizado, percentual, atingimento e estado temporal. O filtro do dashboard seleciona metas por sobreposição de período sem alterar o período próprio de cálculo da meta. O dashboard é permission-aware e tenant-scoped.

A interface do Dashboard Geral permite informar data inicial e final explicitamente, filtra indicadores comerciais/financeiros com as mesmas datas e exibe estado atual para estoque e inatividade. O modo sem filtro indica `Todo o histórico`, sem presumir janela-padrão comercial.

**Pendente:** visual conforme Stitch, comissões após definição de regra e eventual regra automática/padrão de “reduziu compras”. A comparação explícita já funciona, mas o ERP não escolhe sozinho períodos, métrica ou limiar sem aprovação.

## 11 — Financeiro 🟠

Contas a receber derivadas de pagamentos reais, contas a pagar, fluxo de caixa realizado, conciliação bancária manual e relatório consolidado estão funcionais. Conciliações também possuem guard cross-tenant no PostgreSQL.

A página operacional `/finance` expõe contas a receber, contas a pagar, quitação, fluxo de caixa realizado, conciliação bancária manual e relatórios com período explícito, preservando auditoria e isolamento multiempresa.

**Pendente para ✅:** homologação visual final. Automação/importação bancária depende de provedor/contrato técnico.

## 12 — Promoções e catálogo 🟡

Catálogo automático compartilhável por link, imagens públicas de produto, custo oculto e histórico de formas de pagamento já existem.

A base da regra de auto-atacado avançou sem inventar efeito comercial: o perfil comercial detecta factual e exclusivamente sobre vendas `PAID` se houve recompra em até três meses-calendário, preservando os intervalos entre compras. O ERP não aplica automaticamente preço, desconto ou mudança de segmento enquanto esse efeito não estiver definido.

A tabela administrativa `/promotions` permite registrar rascunhos por produto, categoria e progressivas por valor/quantidade, auditados e isolados por empresa, sem alterar preços ou pedidos.

**Aguardando regra:** descontos progressivos, dúzia fechada, promoções, prioridade/empilhamento/vigência/arredondamento e efeito comercial final do auto-atacado. O link de catálogo agora abre uma página HTML pública em `/catalog/[token]`, com preço de venda, imagens e disponibilidade factual, mantendo a API JSON. Sua aparência é operacional e depende de homologação visual segundo o Stitch aprovado.

## 13 — Integrações 🟡

A camada tenant-scoped de configuração está preparada para VaxChat, VaxLab, GoPage, ShopVax, WhatsApp, gateway e e-commerce, com estado, referência de segredo, auditoria e isolamento.

O painel operacional `/integrations` permite que OWNER/ADMIN cadastrem, editem e consultem provedores por empresa sem inserir nem exibir segredos. Habilitar um registro **não** equivale a conectar o provedor.

Chamadas reais/webhooks/sincronizações dependem de documentação/API, URLs, autenticação, credenciais e contrato de eventos. Configuração cadastrada não significa integração conectada.

## 14 — Preparação como produto 🟡

Multiempresa, gestão de usuários, proteção do último `OWNER`, provisionamento de nova empresa + primeiro `OWNER`, Docker/Compose, PostgreSQL e arquivos persistentes, tokens HMAC, validação de arquivos, auditoria, backup/restore com SHA-256 e round-trip real de recuperação estão operacionais. O CI valida migrations, isolamento, typecheck, build, Compose, recuperação e smoke tests. A concorrência do CI é separada por workflow/ref para PRs e `main` não se cancelarem indevidamente.

**Pendente:** VPS real, domínio/DNS/TLS, e-mail empresarial, política final offsite/retention, planos/cobrança/assinatura e provisionamento acionado por contratação.

## 15 — Homologação final 🔵

A **homologação técnica automatizada começou**: CI executa migrações PostgreSQL, verificação de consistência multiempresa/RBAC, TypeScript, build, checks de Compose e scripts operacionais, recuperação real de banco e arquivos, teste do fluxo completo de venda/pagamento, clientes, produtos, relatórios, financeiro e smoke dos novos workspaces.

A rodada de 26/10/2026 acrescentou filtros explícitos ao Dashboard Geral, comparando faturamento por data de venda com fluxo de caixa por data de liquidação, proteção SSR de páginas por função e rejeição/redação de segredos de integrações.

A suíte de homologação automática também roda 4 testes Playwright em Chromium (desktop/mobile), exercitando login, intervalo do dashboard, navegação aos módulos e ausência de overflow horizontal. Capturas e traces são preservados como artifact temporário. Isso confirma funcionamento básico do viewport, **não** paridade visual com Stitch. Evidências e critérios de fechamento: `docs/HOMOLOGACAO_ERP_2026-10-26.md`.

**Ainda não homologado para produção:** comparação visual tela a tela com o Stitch exportável, testes reais dos provedores, decisão sobre regras comerciais pendentes, aprovação do fluxo operacional com dados autorizados, teste de carga, ensaio de rollback e verificação da VPS/domínio definitivo. CI verde **não equivale** a homologação visual ou aceite comercial.

## Evidências recentes

- Run 237 (`35048022891`): proteção cross-site e pagamentos + suíte verde.
- Run 258 (`35049646523`): restore real PostgreSQL/arquivos + suíte verde.
- Run 267 (`35050244542`): fonte oficial revalidada e formas de pagamento preservadas.
- Run 269 (`35051330767`): guards de consistência multiempresa no PostgreSQL.
- Run 271 (`35051855628`): guards de tenant na conciliação financeira.
- Run 273 (`35059990237`): definição/acompanhamento de metas por vendedora + suíte completa verde.
- Run 276 (`35060420308`): metas integradas ao Dashboard Geral + concorrência de CI corrigida + suíte completa verde.
- Run 277 (`35060600021`): mesma cabeça funcional incorporada ao `main`, com migrations, isolamento, typecheck, build, recuperação e smoke tests verdes.
- Run 279 (`35061202048`): histórico explícito de formas de pagamento por cliente, perfil central e isolamento + suíte completa verde.
- PR #9: troca autenticada de senha incorporada ao `main`, com senha atual obrigatória, bloqueio de reutilização, revogação das demais sessões e auditoria sem exposição de credenciais.

A matriz requisito oficial → implementação → progresso está em `docs/SCOPE_TRACEABILITY.md`.

## Regras ainda pendentes

Permanecem sem implementação automática final até aprovação objetiva: regra padrão de “reduziu compras”, regra padrão de baixa saída, faixas/classificação final da Curva ABC, comissões, efeito comercial do auto-atacado, baixa/reserva de estoque, promoções/descontos progressivos e integrações externas cujo contrato técnico ainda não foi fornecido. A comparação factual de compras já pode ser executada com períodos e métrica escolhidos explicitamente.

Metas não estão mais nessa lista: a empresa escolhe por meta uma métrica suportada pela fonte e informa explicitamente o período, sem recorrência presumida. A janela factual de recompra do auto-atacado também já é detectada; somente seu efeito comercial permanece pendente.


## Liberação operacional controlada — 09/11/2026

A liberação visível é restrita aos Módulos 1 e 2. Módulos 3 (Produtos/Estoque) e 4 (Financeiro/Integrações/Promoções) permanecem construídos parcialmente, porém bloqueados no menu, páginas e APIs por padrão. Dependências estritamente necessárias ao orçamento, à cobrança comercial e ao status VaxChat/VaxLab do Módulo 1 foram preservadas, sem liberar gestão dos módulos 3/4. As flags do servidor `ERP_ENABLE_MODULE_3` e `ERP_ENABLE_MODULE_4` são `false` por padrão. Detalhes, exceções e testes: `docs/MODULE_RELEASE_GATES.md`. Esta alteração **não** equivale a homologação final, publicação no EasyPanel ou remoção dos dados existentes.

## Incremento técnico — 07/12/2026: histórico de ajustes de estoque

O Módulo 3 inclui trilha operacional consultável dos últimos 50 ajustes **manuais** de estoque por produto, com valor anterior, posterior, diferença, usuário, data e motivo opcional. O registro de auditoria e a atualização física permanecem na mesma transação serializável com repetição em caso de conflito de concorrência. Histórico legado, quando não havia valor anterior persistido, aparece sem inventar o dado. API e painel exigem `inventory:read`, a escrita segue `inventory:write`, e o bloqueio de liberação de Módulo 3 permanece ativo por padrão. Não foi adotada regra de baixa automática de vendas, reserva ou compensação.

O smoke de produtos cobre valores, acesso somente leitura, erro de limites e tentativa cross-tenant. É um avanço técnico, **não** a conclusão total dos Módulos 3/4 nem uma autorização para expor o Módulo 3 em produção.

## Primeiro uso e estabilidade — 10/12/2026

Implementação inspirada nas correções homologadas no ERP Rainha: consulta CNPJ/CEP com fallback e mensagens de contingência, sem sobrescrever formulários alterados; edição de representantes com trilha de auditoria e preservação das comissões registradas em vendas; cadastro de produtos com características em texto livre, marca opcional e categorias inline. Os Módulos 3/4 permanecem bloqueados na operação por padrão; os módulos 1/2 seguem liberados.

CI: testes unitários offline de fornecedores CNPJ/CEP, build, regressão, Playwright de primeira utilização. Não substituir por homologação de produção ou integrações reais.

## Gestão de equipe e metas via UI — 10/12/2026

Conferência cruzada com ERP Rainha identificou APIs funcionais sem rotas navegáveis no Pedro. Foram disponibilizadas páginas de gestão de **Equipe & Acessos** (somente `users:manage`, módulo 1) e **Vendedores & Metas** (módulo 2), com cadastros, perfis e revogação via APIs já existentes, visualização de carteira, metas e período de faturamento; o menu respeita RBAC e mostra ambas as opções. A tela de Vendas informa quais cadastros faltam no primeiro orçamento. Nenhuma regra comercial ou dado do banco foi alterado. Módulos 3 e 4 permanecem bloqueados por padrão.
