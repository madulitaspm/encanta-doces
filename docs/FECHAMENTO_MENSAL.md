# Fechamento mensal — como funciona e o que falta

Atualizado em 03/12/2026. Sem IA para calcular: tudo é SQL e código determinístico sobre registros aprovados.

## Fluxo completo
1. **Preparo automático (Cron):** o sistema prepara o fechamento da última semana e do último mês completos e, em rodízio limitado, reverifica períodos antigos (`apps/api/src/fechamentos/servico.ts`).
2. **Proposta na Central:** o fechamento nasce como proposta do Guardião Financeiro, consolidada pelo Planner. Nada vale antes da aprovação da proprietária.
3. **Snapshot imutável:** ao aprovar, grava-se o resultado (faturamento reconhecido na entrega, devoluções, caixa por conta, contas a receber/pagar, pendências). Não é editável.
4. **Revisão, não sobrescrita:** se um fato retroativo legítimo mudar o período, nasce uma NOVA versão vinculada à anterior; as versões antigas permanecem (histórico dos períodos).
5. **Telas:** `/fechamentos` (todos os períodos, versão vigente e quantidade de versões) e `/fechamentos/detalhe/<id>` (resultado aprovado, pendências em português, histórico de versões, complemento operacional, orientação para o Conselho). O painel inicial lista a versão vigente de cada período.
6. **Complemento operacional:** `GET /api/fechamentos/:id/operacao` calcula, para o período, produções realizadas (unidades, perdas), planejadas sem desfecho, perdas/descartes/ajustes de estoque, lotes com validade a confirmar ou vencidos com saldo e total de compras registradas. Cada seção só vai a quem tem a permissão do módulo (`producao:ler`, `estoque:ler`, `compras:ler`). Não faz parte do snapshot aprovado (não muda fechamentos já aprovados).

## Dados ausentes
- Saldo desconhecido, conta inexistente, ocorrência de entrega pendente e movimento não conciliado marcam o fechamento como **incompleto** com pendência nomeada.
- Perdas de produção não informadas e lotes com validade a confirmar viram pendência operacional; nunca entram como zero.
- **Lucro líquido gerencial:** regra aprovada em 03/12/2026: apuração por competência, com caixa em demonstrativo separado. O valor e as margens continuam indisponíveis enquanto faltarem parâmetros/dados de Q7; nunca preencher lacunas com zero.

## Guardiões e Conselho
- Os Guardiões financeiro e de vendas leem os números de qualquer período, inclusive o mês fechado, pela ferramenta existente `ver_indicadores` (mesma apuração do snapshot), dentro das permissões do perfil.
- O fechamento aprovado exibe a orientação para levar o período ao Conselho; o histórico e as revisões ficam na tela.
- A ferramenta `ver_fechamentos` (D13, commit `0acca65`) distingue o fechamento aprovado do complemento operacional. Financeiro, Vendas, Produção e Planner recebem somente as projeções já autorizadas para o Guardião e o perfil. Nenhuma ampliação de acesso nesta retomada.

## Funcionalidades existentes ainda NÃO integradas ao fechamento
| Funcionalidade | Situação |
|---|---|
| Metas e conquistas | A tela oferece atalho ao progresso atual, restrito à permissão financeira, sem gravá-lo no fechamento. Está pendente a decisão sobre como uma versão aprovada registrará as metas. |
| Conteúdo/campanhas e Atendimento/clientes | Não entram (sem modelo numérico aprovado) |
| Precificação / custo e lucro por produto (Q7) | Fora até a decisão dos parâmetros e do lucro líquido |
| Produção e estoque dentro do snapshot imutável | Hoje são complemento sob demanda. Para entrarem no snapshot é preciso decidir mudar a identificação canônica (afeta revisões automáticas) |
| Separação de finanças pessoais | Decisão B1: o sistema só trata o razão empresarial |
| Conciliação financeira por tela | Pendente de regra |
| Planner (compromissos do mês) | Não entra no fechamento |

## Decisões pendentes da proprietária
1. Produção/estoque dentro do snapshot aprovado.
2. Critério e data de corte das metas em uma versão aprovada e revisada.
3. Q7: valores dos parâmetros de custo, taxas, impostos e despesas fixas, além da validação das fórmulas. A regra do lucro líquido por competência (com caixa separado) já foi aprovada em 03/12/2026.

## Arquivos desta frente
- Servidor: `apps/api/src/fechamentos/operacao.ts` (novo), `apps/api/src/http/rotas-02c3.ts`, `apps/api/src/protecao/inventario.ts`.
- Testes: `apps/api/test/fechamento-operacional.test.ts` (novo), `apps/api/test/auditoria-003.test.ts`, `apps/web/src/paginas/fechamentos/fechamentos.test.tsx` (novo), `apps/web/src/app/navegacao.test.tsx`, `apps/web/src/testes/apoio.tsx`.
- Web: `apps/web/src/paginas/fechamentos/{Fechamentos,FechamentoDetalhe}.tsx` (novos), `apps/web/src/api/validadoresConclusao.ts`, `apps/web/src/app/{rotas.ts,Paginas.tsx}`, `apps/web/src/paginas/minha-empresa/{periodo.ts,painel/Demonstrativos.tsx}`.
- Docs: `docs/FECHAMENTO_MENSAL.md` (novo), `docs/MATRIZ_CONCLUSAO.md`, `docs/CRONOGRAMA_CONCLUSAO_ENCANTA_DOCES.md`, `docs/INVENTARIO_ROTAS_E_PERMISSOES.md`.
