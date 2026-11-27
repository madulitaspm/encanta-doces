# Rastreabilidade de requisitos

Versão: Fase 01 (2026-11-26). Os IDs RF e RNF foram definidos no relatório de análise da Fase 00 e mantidos aqui. A origem cita páginas do Documento Mestre (`p.N`) e IDs do `documento_mestre.json` (G, FL, T, DEC).

Status: **F01** = coberto por código e teste na Fase 01 · **F01-parcial** = base determinística pronta, fluxo completo pendente · **pendente** = fase futura · **V2/V3** = fase do roadmap.

Abreviações das pastas de teste:
- `dom/` = `packages/domain/src/`
- `spike/` = `apps/api/spike/d1-spike.test.ts`
- `api/` = `apps/api/test/api.test.ts`
- `gua/` = `packages/guardians/src/guardioes.test.ts`
- `ai/` = `packages/ai/src/ai.test.ts`
- `sch/` = `packages/schemas/src/saida-agente.test.ts`

## Requisitos funcionais

| ID | Requisito | Origem | Fase | Status | Evidência |
|---|---|---|---|---|---|
| RF-01 | Entrada única multimodal | p.5, p.9 | V1 | pendente | — |
| RF-02 | Original com ID, fonte, data, autora, hash | p.9, p.26 | V1 | pendente | hash só como indício: ADR 0003 |
| RF-03 | Extração estruturada com confiança e classificação | p.9 | V1 | F01-parcial | contrato `sch/` (`confidence`, `missing_fields`) |
| RF-04 | Busca na memória sem duplicar | p.9, T-01 | V1 | pendente | — |
| RF-05 | Perguntar só o indispensável (≤ 3 por rodada) | p.9, p.54 | V1 | pendente | — |
| RF-06 | Onboarding progressivo | p.9 | V1 | pendente | — |
| RF-07 | Correção versionada e invalidação de propostas | p.16, p.28, T-03, T-11 | V1 | F01-parcial | `spike/` S-03 (versão antiga rejeitada) |
| RF-08 | Proposta consolidada por evento | p.8, p.16, p.19 | V1 | F01-parcial | `gua/` roteamento; ferramenta `consolidar_grupo_aprovacao` (só Planner) |
| RF-09 | Aprovar, corrigir, manter preço, rejeitar, adiar; lote só sem bloqueio | p.8 | V1 | pendente | — |
| RF-10 | Aprovação ≠ execução; sem clique duplo | p.8 | V1 | F01-parcial | `spike/` S-05 (idempotência) |
| RF-11 | Matriz de autonomia | p.29 | V1 | F01-parcial | `gua/` (sem ferramenta de escrita), `sch/` (alteração exige aprovação) |
| RF-12–RF-17 | Navegação do Planner | p.6 | V1/V2 | pendente | interface na Fase 03 |
| RF-18 | Livro de receitas | p.6 | V1 | pendente | — |
| RF-19 | Calculadora de rendimento | p.6 | V1 | F01 (cálculo) | `dom/rendimento-estoque-lotes.test.ts` |
| RF-20 | Filtros, busca, origem visível | p.6, p.24 | V1 | pendente | — |
| RF-21 | Custo por receita e unidade; ausente ≠ zero | p.10, G-01-02 | V1 | F01 (cálculo) | `dom/custos-precificacao.test.ts` (p.55, T-02) |
| RF-22 | Unidade-base; massa↔volume só com densidade | p.10, G-01-03 | V1 | F01 | `dom/unidades.test.ts` |
| RF-23 | Contribuição, margem, equilíbrio, markup, cenários 25/35/45 | p.10, p.53–55 | V1 | F01 | `dom/custos-precificacao.test.ts` |
| RF-24 | Simular promoções; equipamento só por regra aprovada | p.10, p.54 | V1 | F01-parcial | `simularPromocao`; equipamento: pendente |
| RF-25 | Recálculo automático sem mudar preço | p.8, p.18, p.29 | V1 | pendente | — |
| RF-26 | Fluxo compra/nota (FL-02) | p.19, T-04, T-12 | **V1** | F01-parcial | ADR 0003; `dom/prazos-ocorrencias.test.ts`; `spike/` S-05, S-06 |
| RF-27 | Fornecedores e histórico de preços | p.17, p.19 | V1/V2 | pendente | `PrecoInsumo` guarda data e fornecedor |
| RF-28 | Lista de compras sem compra automática | p.12, p.19 | V2 | pendente | — |
| RF-29 | Separação de estoque por natureza e estado | p.12 | **V1** | F01-parcial | `dom/` estoque (físico, reservado, disponível) e lotes |
| RF-30 | Plano de produção de trás para frente | p.12, p.20 | V2 | pendente | — |
| RF-31 | Baixa de insumos e lote só na produção real | p.12, p.20, T-07 | **V1** | F01-parcial | `entrada_producao` e `consumo_producao` só existem como movimento real; `divergenciaRendimento` |
| RF-32 | Estados de produção, lote e movimento | p.20 | V1 | F01-parcial | `EstadoLote`, `TipoMovimento` |
| RF-33 | Estoque negativo bloqueado; ajuste com evidência | p.12, T-08 | **V1** | F01 | `dom/` estoque; `spike/` S-07 |
| RF-34 | Qualidade e segurança alimentar | p.17, p.34 | **V1** | F01-parcial | `dom/` lotes (validade confirmada, vencido bloqueado) |
| RF-35 | Estados de pedido e pagamento independentes | p.21 | V1 | pendente | — |
| RF-36 | Venda única com recebimento vinculado | p.21, T-05 | V1 | F01-parcial | ADR 0003 (`avaliarVenda`) |
| RF-37 | Cancelamento e devolução | p.21 | V1 | pendente | — |
| RF-38 | Respostas no tom da marca, sem promessas | p.13 | V2 | F01-parcial | proibições em `GUARDIOES.atendimento` |
| RF-39 | Fidelização | p.13, p.17 | V2 | pendente | — |
| RF-40 | Metas em unidades; promoção abaixo do equilíbrio com decisão excepcional | p.15, T-10 | V2 | F01-parcial | `simularPromocao` (T-10) |
| RF-41–RF-46 | Financeiro: ocorrência única, conciliação, separação pessoal, fechamento, contas, estorno | p.11, p.22 | V1 | F01-parcial | `marcarPago` exige evidência; `avaliarCompra`; auditoria append-only (`spike/` S-08) |
| RF-47 | Atributos de todo prazo | p.17 | V1 | F01-parcial | `dom/prazos.ts` |
| RF-48 | Validade ≠ vencimento financeiro | p.17, p.24 | V1 | F01 | ADR 0004; `dom/prazos-ocorrencias.test.ts` |
| RF-49 | Hoje, 7, 30, vencidos; deduplicados | p.17, p.28 | V1 | F01 | `classificarJanela`, `gerarAlertas` |
| RF-50 | Não prorrogar, não marcar pago/entregue por inferência; vencido bloqueia | p.17, T-09 | V1 | F01 | `avaliarLote`, `marcarPago`, `concluirCompromisso` |
| RF-51 | Obrigações verificadas | p.17 | V1 | F01-parcial | domínio `compromisso/obrigacao` |
| RF-52–RF-54 | Conteúdo e campanhas | p.14, p.23 | V2 | pendente | proibições em `GUARDIOES.conteudo` e `GUARDIOES.vendas` |
| RF-55–RF-57 | Resumos, combinados, reunião sem 7 chamadas | p.16, p.23 | V1/V2 | pendente | — |
| RF-58–RF-59 | Indicadores e dashboard | p.24 | V1 | pendente | — |
| RF-60 | Conselho dos Guardiões | p.5 | V1 | F01-parcial | 7 configurações (`gua/`) |
| **RF-61** | Compras na V1 | Auditoria 002 B1 | V1 | F01-parcial | ver RF-26 |
| **RF-62** | Ingredientes e embalagens (cadastro, custo, unidade) | Auditoria 002 B1; p.25 | V1 | F01-parcial | `PrecoInsumo`, `embalagemPorUnidadeCentavos` |
| **RF-63** | Estoque básico | Auditoria 002 B1 | V1 | F01-parcial | `dom/estoque.ts` |
| **RF-64** | Produção realizada | Auditoria 002 B1; p.20 | V1 | F01-parcial | `ProducaoRealizada`, `divergenciaRendimento` |
| **RF-65** | Lotes e validade | Auditoria 002 B1; p.20 | V1 | F01-parcial | `dom/lotes.ts` |
| **RF-66** | Baixa por venda | Auditoria 002 B1; p.21 | V1 | F01-parcial | `selecionarLotesParaBaixa` (validade mais próxima), `saida_venda_reservada` |
| **RF-67** | Alertas de vencimento em três domínios | Auditoria 001 #9; Auditoria 002 B1 | V1 | F01 | ADR 0004 |
| **RF-68** | Identidade de ocorrências sem depender de hash | Auditoria 001 #8 | V1 | F01 | ADR 0003 |

## Requisitos não funcionais

| ID | Requisito | Origem | Status | Evidência |
|---|---|---|---|---|
| RNF-01 | D1 como banco | DEC-001 | F01 (local) | migração 0001; `spike/` |
| RNF-02 | Worker/Hono, D1, Cron, React/Vite, pnpm | DEC-002, Auditoria 002 B3 | F01 | ADR 0001 |
| RNF-03 | Dinheiro em centavos, sem float, arredondamento documentado | p.10, p.25 | F01 (política **provisória**) | `dom/fracao.test.ts` |
| RNF-04 | Idempotência e retry limitado | p.28 | F01 | `spike/` S-05, S-06, backoff |
| RNF-05 | Concorrência otimista; aprovação antiga invalidada | p.28, T-11 | F01 | `spike/` S-03, S-04, S-10 |
| RNF-06 | Saída de agente estruturada e validada | p.28 | F01 | `sch/` |
| RNF-07 | Consultável sem IA; fila preservada | p.27, T-14 | F01-parcial | fila persistente; IA pode ficar `nenhum` |
| RNF-08 | Autorização no servidor, perfis | p.29, T-13 | F01 (autenticação DEV) | `api/` T-13 |
| RNF-09 | Segredos fora do código | p.29 | F01 | nenhum segredo; `.env.example` sem valores; `.dev.vars` ignorado |
| RNF-10 | Conteúdo externo não confiável | p.29 | F01-parcial | IA sem ferramenta de escrita; Zod `.strict()` |
| RNF-11 | Auditoria imutável | p.26, p.29 | F01 | `spike/` S-08 |
| RNF-12 | Backup e restauração | p.29, T-15 | pendente | requer D1 remoto (autorização) |
| RNF-13 | Logs de custo; pausar automações | p.29 | F01-parcial | `ia_consumo`; pausa: pendente |
| RNF-14 | Fuso America/Sao_Paulo configurável | BUSINESS_RULES | F01 | `dataLocal` (virada do dia) |
| RNF-15 | Dados pessoais mínimos (LGPD) | p.13, p.26 | pendente | — |
| RNF-16/17/18 | Acessibilidade, responsividade, identidade visual | DESIGN_SYSTEM | pendente | interface não iniciada; ativos pendentes |
| RNF-19 | Ambientes separados; migrações não destrutivas | ARCHITECTURE | F01-parcial | migração aditiva; somente local |
| RNF-20 | Custo de IA controlado | p.27 | F01 | ADR 0005; `api/` orçamento concorrente |
| RNF-21 | Simplicidade e baixa manutenção | p.33 | F01 | ADR 0001 |
| RNF-22 | Rastreabilidade; dados fictícios rotulados | ROADMAP, AUDIT | F01 | este documento; fixtures marcadas "fictício" |
| RNF-23 | Nenhum dado real no GitHub | CLAUDE.md | F01 | só dados fictícios nos testes |
| **RNF-24** | IA simulada claramente identificada e proibida em produção | Auditoria 001 #4; Auditoria 002 c.3 | F01 | `ai/`, `api/` |
| **RNF-25** | Orçamento de IA seguro sob concorrência | Auditoria 002 c.4 | F01 | `api/` (20 reservas concorrentes → 3) |
| **RNF-26** | Nada de processamento prolongado em HTTP; tarefas retomáveis | Auditoria 002 c.5 | F01 | `api/` 202 + Cron; `spike/` S-12 |
| **RNF-27** | Proteção contra execução simultânea e recuperação | Auditoria 002 c.2 | F01 | `spike/` S-11, S-12 |
| **RNF-28** | Autenticação DEV só em ambiente e host locais | Auditoria 002 c.3 | F01 | `api/` (503 fora de host local; `wrangler.toml` padrão sem variáveis) |

## Critérios de aceite do Documento Mestre (p.31)

| Teste | Status na Fase 01 | Evidência |
|---|---|---|
| T-01 Receita repetida | pendente (Fase 02) | — |
| T-02 Custo faltante | F01 (cálculo) | `dom/custos-precificacao.test.ts` |
| T-03 Mudança de rendimento | F01-parcial | recálculo determinístico; versionamento: Fase 02 |
| T-04 Nota repetida/fatura | F01-parcial | `avaliarCompra`; `spike/` S-05 |
| T-05 Venda e Pix | F01-parcial | `avaliarVenda` |
| T-06 Pedido não entregue | F01-parcial | `concluirCompromisso` exige evidência |
| T-07 Produção planejada | F01-parcial | não há movimento de estoque para "planejada" |
| T-08 Estoque negativo | F01 | `dom/` estoque; `spike/` S-07 |
| T-09 Lote vencido | F01 | `avaliarLote`, `selecionarLotesParaBaixa` |
| T-10 Promoção abaixo do custo | F01 | `simularPromocao` |
| T-11 Aprovação antiga | F01 (mecanismo) | `spike/` S-03, S-04 |
| T-12 Falha de execução | F01 (mecanismo) | `spike/` S-06, S-12 |
| T-13 Usuário sem permissão | F01 (autenticação DEV) | `api/` |
| T-14 IA indisponível | F01-parcial | fila persistente; leituras não dependem de IA |
| T-15 Backup/restauração | pendente | requer D1 remoto autorizado |

## Guardiões (condicionante 6)

As 81 regras G-01-01…G-07-11 são copiadas literalmente para `packages/guardians/src/regras.gerado.ts`, gerado por `scripts/gerar-regras-guardioes.py`. O teste `gua/` garante quatro coisas: o arquivo gerado é idêntico ao JSON; cada guardião referencia todas as suas regras; título, cor e artefatos são iguais aos de `VISUAL_IDENTITY.json`; e toda referência G-xx-yy citada existe.

## Fase 02A — memória, receitas, fichas e núcleo da Central (2026-11-26)
Branch `claude/fase-02a-memoria-receitas`. Testes:
- `api/02a` = `apps/api/test/fluxos-02a.test.ts`;
- `bd/02a` = `apps/api/test/migracoes-02a.test.ts`;
- `dom/aprov` = `packages/domain/src/aprovacao.test.ts`.

Esta seção **atualiza** os status acima para os itens listados; os demais permanecem como estavam.

| ID | Status após 02A | Evidência |
|---|---|---|
| RF-01 | F02A-parcial (texto via IA **simulada** e entrada estruturada; multimodal na Fase 05) | `api/02a` T-01; "sem IA" |
| RF-02 | F02A (origem, autoria, data, hash como indício, idempotência) | `api/02a` reenvio confirmado |
| RF-03 | F02A-parcial (estruturada; extração real bloqueada) | `api/02a` IA simulada |
| RF-04 | F02A (aliases exatos; semelhantes viram pergunta, sem mesclar) | `api/02a` identidade; `dom/aprov` |
| RF-05 | F02A (≤ 3 perguntas por rodada) | `api/02a` grupo consolidado |
| RF-06 | F02A (faltantes não bloqueiam; ficam "a confirmar") | `api/02a` T-02 |
| RF-07 | F02A (correção gera nova proposta ou versão; invalida obsoletas) | `api/02a` T-03, T-11, correção |
| RF-08 | F02A | `api/02a` grupo consolidado |
| RF-09 | F02A (aprovar, rejeitar, adiar, revisar, retomar, manter preço, correção, lote sem bloqueios) | `api/02a` Central |
| RF-10 | F02A (decisão ≠ execução; clique duplo) | `bd/02a` paridade; `api/02a` concorrência |
| RF-11 | F02A-parcial (nível sensível recusado; integrações externas inexistentes) | `dom/aprov` lote |
| RF-18 | F02A-parcial (API de consulta; sem interface) | `api/02a` memória |
| RF-19 | F02A (calculadora sobre versão vigente, sem gravar) | `api/02a` rendimento |
| RF-21 | F02A (ficha derivada; ausente ≠ zero; provisória sem Q7) | `api/02a` T-02, recálculo |
| RF-22 | F02A (sem conversão implícita; trigger de dimensão) | `bd/02a` itens |
| RF-25 | F02A (recálculo automático sem mudar preço) | `api/02a` recálculo |
| RF-27 | F02A-parcial (histórico de custos append-only com data e fornecedor em texto) | `bd/02a` histórico |
| RF-60 | F02A-parcial (Produção, Precificação e Planner integrados; demais configurados e roteados) | `api/02a` guardiões |
| RF-62 | F02A (ingredientes e embalagens; embalagem como item sem perda) | `dom/aprov` embalagens |
| **RF-69** | Identidade de receita por confirmação humana | Auditoria 005 → F02A, `api/02a` T-01 e semelhantes |
| **RF-70** | Preço só por decisão individual explícita | Auditoria 005 dec. 2 → F02A, `api/02a` lote e manter preço |
| **RF-71** | Sem expiração padrão; prazo exige justificativa | Auditoria 005 dec. 3 → F02A, `bd/02a`, `api/02a` |
| RNF-05 | F02A (revalidação na decisão e na execução) | `api/02a` obsoleta entre decisão e execução |
| RNF-08 | F02A-parcial (autenticação DEV; usuário ativo e perfil do banco) | `api/02a` isolamento |
| **RNF-29** | Isolamento integral por empresa (consultas, escritas, chaves compostas, tarefas, eventos) | `bd/02a` isolamento; `api/02a` IDs cruzados |
| **RNF-30** | Conjuntos inseparáveis atômicos; retomada só de etapas separáveis | `api/02a` atomicidade e etapas |
| **RNF-31** | Paridade domínio × banco da máquina Q10 | `bd/02a` 49 + 20 pares |

| Teste (p.31) | Status após 02A | Evidência |
|---|---|---|
| T-01 Receita repetida | F02A para texto (simulado) e estruturada; foto na Fase 05 | `api/02a` |
| T-02 Custo faltante | F02A | `api/02a` |
| T-03 Mudança de rendimento | F02A | `api/02a` |
| T-11 Aprovação antiga | F02A | `api/02a` |
| T-12 Falha de execução | F02A (conjunto atômico e etapas separáveis) | `api/02a` |
| T-13 Sem permissão | F02A (autenticação DEV) | `api/02a` |
| T-14 IA indisponível | F02A-parcial (memória, Central e entrada estruturada sem IA) | `api/02a` "sem IA" |

Não declarado: multimodal, interface, V1 completa, D1 remoto, T-15.

### Atualização — Auditoria 006 (2026-11-26)
Testes em `apps/api/test/auditoria-006.test.ts` (`a006`):

| Item | Status | Evidência |
|---|---|---|
| RF-69 identidade de receita | F02A, reforçado: revalidação equivalente e guarda atômica (nome, composição, origem); reconfirmação para candidato novo | `a006` §1 |
| RF-21 / RF-25 fichas | F02A, reforçado: consistência entre leitura, cálculo e gravação; recálculo na execução | `a006` §2 |
| RNF-05 / RNF-30 execução | F02A, reforçado: revalidação por etapa, conjunto completo, transições guardadas, auditoria efetiva, concorrência e retomada | `a006` §3 |
| RNF-29 isolamento | F02A, confirmado: verificação estática de SQL e verificação dinâmica de tarefas, eventos e auditoria | `a006` isolamento |
| Ferramentas dos guardiões | Mapeamento semântico documentado, sem alterar o catálogo | `MAPEAMENTO_FERRAMENTAS_02A.md` |

### Atualização — Fase 02B (2026-11-26) — aguardando Auditoria 009
Testes: `apps/api/test/fluxos-02b.test.ts` (`api/02b`), `apps/api/test/migracoes-02b.test.ts` (`bd/02b`), `packages/domain/src/estoque-02b.test.ts` (`dom/02b`), `packages/guardians/src/guardioes.test.ts` (allowlist). Decisões técnicas em ADR 0007.

| Item | Status | Evidência |
|---|---|---|
| RF-26 / RF-61 compra/nota (FL-02) | F02B: documento atômico, identidade forte/fraca, pagamento não confirmado, custo separável | `api/02b` compra e T-04 |
| RF-27 fornecedores | F02B-parcial: cadastro mínimo e vínculo com compra e custo; histórico de preços por item | `api/02b` compra |
| RF-29 / RF-63 estoque por natureza e estado | F02B: físico, reservado, disponível, bloqueado, vencido, descartado (derivado dos movimentos) | `api/02b` reconciliação; `/api/estoque` |
| RF-31 / RF-64 baixa só na produção real | F02B: consumo real por lote, vínculos, reservas próprias | `api/02b` produção; T-07 |
| RF-32 estados de produção, lote e movimento | F02B (triggers + paridade) | `bd/02b` paridade |
| RF-33 estoque negativo / evidência | F02B (CHECK, guardas, evidência obrigatória) | `api/02b` T-08; `dom/02b` |
| RF-34 / RF-65 segurança alimentar, lotes e validade | F02B: política conservadora, não aplicável classificado, conservação, alergênicos com incerteza | `api/02b` validade; `dom/02b` |
| RF-49 / RF-50 alertas deduplicados; vencido bloqueia | F02B: validade e estoque mínimo, dedupe por janela | `api/02b` T-09 e estoque mínimo |
| Ressalva pré-0005 (Auditoria 007) | F02B: backfill determinístico e imutável | `bd/02b` backfill |

| Teste (p.31) | Status após 02B | Evidência |
|---|---|---|
| T-04 Nota repetida | F02B (chave forte atômica; candidatos; concorrência) | `api/02b` |
| T-07 Produção planejada | F02B | `api/02b` |
| T-08 Estoque negativo | F02B | `api/02b`, `dom/02b` |
| T-09 Lote vencido | F02B (venda fica para a 02C; reserva/uso bloqueados e alerta) | `api/02b` |
| T-11 Aprovação antiga | F02B (alocação de lote mudou → invalidada) | `api/02b` |
| T-12 Falha de execução | F02B (realização atômica; custo separável retomável) | `api/02b` |
| T-13 Sem permissão | F02B (pagamento oculto para produção; isolamento) | `api/02b` |

Não declarado: 02C (vendas, contas, conciliação), lista de compras (V2), plano de produção de trás para frente (V2), interface, multimodal, D1 remoto.

### Atualização — Auditoria 009 (2026-11-26)
Testes em `apps/api/test/auditoria-009.test.ts` (`a009`): dimensão em movimentos (RF-33, G-01-03 sem conversão implícita); versão esperada do lote na decisão e na execução (T-11, RNF-05); alertas recorrentes com histórico (RF-49); "não aplicável" só para embalagem, conservação obrigatória e reclassificação concorrente (RF-34, RF-65); caminhos do guardião de estoque (fornecedor semelhante, estorno de ajuste, liberação de reserva, soma de lotes, produção já realizada).

### Atualização — Fase 02C (2026-11-27) — aguardando Auditoria 012
Testes: `fluxos-02c1.test.ts` (`02c1`), `fluxos-02c2.test.ts` (`02c2`), `fluxos-02c3.test.ts` (`02c3`), `migracoes-02c.test.ts`, `packages/domain/src/pedidos.test.ts` e `financeiro.test.ts`. Decisões em ADR 0008.

| Item | Status | Evidência |
|---|---|---|
| RF-35 estados de pedido e pagamento independentes | F02C | `02c1` paridade; `02c2` situação derivada |
| RF-36 venda única com recebimento vinculado (T-05) | F02C | `02c2` T-05 |
| RF-37 cancelamento e devolução | F02C | `02c1` cancelamento/devolução; `02c2` excedente/reembolso |
| RF-41–RF-46 ocorrência única, conciliação, separação, fechamento, contas, estorno | F02C | `02c2`, `02c3` B4 |
| RF-47/RF-49/RF-51 prazos, alertas e obrigações | F02C | `02c3` compromissos e alertas |
| RF-58/RF-59 indicadores (dados; sem interface) | F02C-parcial | `02c3` indicadores |
| B1, B2, B3, B4, Q9 | F02C | `02c1`, `02c2`, `02c3` |

| Teste (p.31) | Status após 02C | Evidência |
|---|---|---|
| T-04 Nota repetida / fatura | F02C (conciliação compra → título → fatura/Pix) | `02c2` |
| T-05 Venda e Pix | F02C (inclusive antecipado, parcial e após entrega) | `02c2` |
| T-06 Pedido não entregue | F02C | `02c1`, `02c2` |
| T-09 Lote vencido (venda) | F02C | `02c1` |
| T-10 Promoção abaixo do custo | F02C (simulação sem execução) | `02c3` |
| T-11, T-12, T-13 | F02C | `02c1`, `02c2`, `02c3` |

### Atualização — Auditoria 012 (2026-11-27)
`apps/api/test/auditoria-012.test.ts` (`a012`): apuração temporal (pagamento em mês posterior, estorno posterior, cancelamento datado), identificação canônica e concorrência entre decisão e execução do fechamento, revisão de períodos antigos em rodízio, isolamento financeiro indireto (entradas, entregas, compromissos, alertas, empresas) e migração 0011 sobre base com dados.

### Atualização — Auditoria 013 (2026-11-27)
`apps/api/test/auditoria-013.test.ts` (`a013`): renegociação sem retroação, saldo inicial (nova referência sem saldo desconhecido artificial; correção retroativa com revisão), identificação sem fatos posteriores irrelevantes, data local de abertura da conta e migração 0012 sobre base com dados.
