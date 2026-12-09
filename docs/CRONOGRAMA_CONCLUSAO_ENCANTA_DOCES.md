# CRONOGRAMA DE CONCLUSÃO — ENCANTA DOCES

**Versão:** 1 (rascunho, 02/12/2026) · **Estado:** autorizado em 02/12/2026 (Fases 1–6, local); Q7 e S1–S4 decididas · **Commit de referência:** `0184017` (`claude/painel-principal-001`) + 38 arquivos não commitados (painel). Base da conclusão: esta branch (contém `4cd2c07`; `main` não será alterada).
**Regra:** este documento é o registro de progresso. Ao fim de cada tarefa: marcar, anotar commit. Quem retomar (Claude ou Codex) começa em "Próxima tarefa" e **não repete** o que está marcado ✅.

Legenda: ✅ concluído · 🔄 em andamento · ⬜ pendente · ⛔ bloqueado (decisão/autorização) · Dep. = dependências.
Verificação durante o desenvolvimento = só testes automatizados do que foi tocado + `typecheck`; bateria completa só na Fase 8.

---
## Fase 1 — Consolidação técnica e preservação
| ID | Tarefa | Dep. | Aceite | Estado |
|---|---|---|---|---|
| 1.1 | Criar `claude/conclusao-integral` a partir de `painel-principal-001`; commit de preservação do WIP (38 arquivos) **antes de qualquer edição** | autorização | `git status` limpo; hash registrado | ✅ `c48feb9` |
| 1.2 | Confirmar que a branch contém toda a cadeia (03A…autenticação remota, IA-004, assets de identidade); listar o que `962c446` tem de diferente e portar se faltar | 1.1 | diff vazio ou portado | ⬜ |
| 1.3 | Corrigir os 3 testes falhando do painel (ordem do menu, "Pedido #…" × idCurto, links "Informar" duplicados) | 1.1 | suíte web 100% | ✅ (painel.test: 28/28) |
| 1.4 | Matriz de requisitos (Documento Mestre ↔ módulo ↔ teste) em `docs/MATRIZ_CONCLUSAO.md`, criada a partir de `RASTREABILIDADE.md` e do JSON; sem nova auditoria | 1.1 | cada capítulo com estado | ✅ `docs/MATRIZ_CONCLUSAO.md` (atualizar a cada fase) |
| 1.5 | `typecheck` + suíte completa uma vez como linha de base | 1.3 | verde registrado | ✅ typecheck OK; suíte: 81 arquivos, 1.422 passaram, 1 pulado, 0 falhas (commit `3931be7`) |

## Fase 2 — Identidade visual e painel principal
| ID | Tarefa | Dep. | Aceite | Estado |
|---|---|---|---|---|
| 2.1 | Concluir painel (resumo, operação, financeiro, agenda, demonstrativos; busca; notificações; menu verde; saudação; checklist local) | 1.3 | testes do painel verdes | ✅ código, testes (28) e lint verdes; validação visual só na entrega final |
| 2.2 | Evitar dupla busca de compromissos; Conselho expansível com nomes curtos; botão Tábula | 2.1 | testes | ✅ menu Conselho expansível (Tábula + Guardiões por nome curto); cartão do painel abre `/tabula` |
| 2.3 | Mascotes/animações: usar apenas arquivos originais do repositório; onde faltar arquivo, moldura reservada e item em "pendências da proprietária" (não inventar arte) | 2.1 | `ativos.json` atualizado; `prefers-reduced-motion` | ⬜ |

## Fase 3 — Gestão operacional
| ID | Tarefa | Dep. | Aceite | Estado |
|---|---|---|---|---|
| 3.1 | Planner completo (agenda, tarefas, calendário, lembretes; integração com Central) | 2.1 | tela + API + testes | 🔄 ✅ tela `/planner` (atrasados, 14 dias, depois, sem data; registrar por Informar; Sábio) com testes; ⬜ conclusão/cancelamento pela tela, lembretes |
| 3.2 | Compras (lista, detalhe, cotação, FL-02) e Fornecedores (cadastro, histórico, `propor_fornecedor`) | 1.3 | telas + testes | 🔄 ✅ tela `/compras` (compras + fornecedores, leitura; contato só para perfis com texto livre) com testes; ⬜ detalhe da compra e cotação |
| 3.3 | Produção: planejamento/agenda semanal; Estoque: inventário e alertas de validade | 1.3 | testes | 🔄 ✅ agenda dos próximos 7 dias + aviso de planejadas atrasadas em `/producao`; ⬜ inventário (contagem) e alertas de validade na tela de Estoque (validade/estado já vêm do servidor nos lotes) |
| 3.4 | Pedidos/Receitas: lacunas encontradas na matriz (1.4) | 1.4 | testes | ⬜ |

## Fase 4 — Gestão empresarial
| ID | Tarefa | Dep. | Aceite | Estado |
|---|---|---|---|---|
| 4.1 | Precificação (tela, simulação, preço→Central, parâmetros configuráveis de custo) | 3.2, **Q7 (decidida)** | testes | 🔄 núcleo de cálculo ✅ (módulo não espera Q7: parâmetros configuráveis) |
| 4.2 | Financeiro: lacunas (conciliação, relatórios, margem conforme Q7) | Q7 | testes | ⬜ |
| 4.3 | Vendas e Atendimento (telas; rascunhos de mensagem sempre via Central; sem canal externo pago) | 2.1 | testes | ✅ `/vendas` (pedidos por situação e canal) e `/atendimento` (pedidos em andamento + ocorrências pendentes; protegido por perfil). Cadastro/histórico de clientes e canais externos: sem modelo de dados aprovado → pendência |
| 4.4 | Conteúdo (calendário editorial, ideias, campanhas FL-06) | 2.1 | testes | 🔄 ✅ `/conteudo` (cardápio real + Criativo; nada publicado sem aprovação); ⛔ calendário editorial/campanhas/publicação: sem modelo de dados nem integração aprovados |
| 4.5 | Metas e conquistas | 4.3 | testes | ⬜ |

## Fase 5 — IA e Conselho dos Guardiões
| ID | Tarefa | Dep. | Aceite | Estado |
|---|---|---|---|---|
| 5.1 | Tábula coletiva (sala conjunta, ordem de fala, síntese, propostas à Central) | 2.2 | testes com modelo roteirizado (só regressão) | ✅ `/tabula`: pergunta única, ordem escolhida, cada guardião vê as falas anteriores, síntese opcional do Sábio; usa as salas/rotas existentes (mesmas permissões, memória e cota); testes roteirizados. ⬜ prova com IA real (5.5, exige autorização) |
| 5.2 | Calibrar Estrategista e demais após novas ferramentas; rever instruções dos 7 | 4.x | roteiro de cenários por Guardião | ⬜ |
| 5.3 | Comunicação entre Guardiões e memória/ensino da proprietária (recuperação) — completar e testar | 5.1 | testes roteirizados | ⬜ |
| 5.4 | Pesquisa externa: arquitetura pronta e **desligada**; ativar só com fonte gratuita aprovada | decisão | testes | ⬜ |
| 5.5 | **Prova com IA real** (7 Guardiões, memória, comunicação, segurança, permissões, falhas, consumo) em janelas diárias ≤ 8.000 neurons | autorização da janela de IA; 4.x e 5.1–5.3 | relatório com respostas reais lidas | ⛔ |

## Fase 6 — Administração, configurações e segurança
| ID | Tarefa | Dep. | Aceite | Estado |
|---|---|---|---|---|
| 6.1 | Gestão de usuários (convites, perfis, revogação por tela) sem ampliar RBAC | 1.3 | testes de permissão | ⬜ |
| 6.2 | Configurações (empresa, limites, parâmetros, preferências) | 6.1 | testes | 🔄 ✅ parâmetros Q7 (valor da hora, taxas, imposto, despesas fixas, rateio, limite do alerta 5% padrão) editáveis pelo formulário Informar → Central; ⬜ tela Configurações da empresa/limites |
| 6.3 | Proteção N4, C6/C7, C10: implementar/ensaiar nos ambientes de teste; **abertura dos portões só com decisão** | decisões S1–S3 | testes sentinela | ⛔ parcial |
| 6.4 | Revisão de segurança interna + preparar pacote para auditoria independente | 6.1–6.3 | pacote C8 | ⬜ |

## Fase 7 — Infraestrutura e ambiente privado de testes
| ID | Tarefa | Dep. | Aceite | Estado |
|---|---|---|---|---|
| 7.1 | Via de credencial (decisão), fase `verificar` | decisão | verde | ⛔ |
| 7.2 | Fases B/C/D (Worker, D1 de teste, migrações, seed fictício) — **cada uma com autorização específica** | 7.1 | ambiente no ar | ⛔ |
| 7.3 | T-15 backup/restauração no D1 de teste | 7.2 | restauração conferida | ⛔ |
| 7.4 | Fase E (IA real remota) somente a partir de 03/12/2026 00:00 UTC, com sonda | 7.2 | consumo registrado | ⛔ |

## Fase 8 — Bateria final e auditoria independente
Unitário · integração · E2E · funcional · UI · responsividade (390/820/1280 e aparelho real) · acessibilidade · segurança · permissões/isolamento · integrações · IA real · memória · comunicação · consumo · recuperação de erros · T-01..T-15. Depois: pacote para o auditor independente, correção de impeditivos, relatório final e **só então** envio à proprietária.

---
## Decisões tomadas (02/12/2026)
Q7: custo médio ponderado como referência + reposição + custo histórico nas vendas; componentes separados; desconhecido ≠ zero · S1 N4 fechado · S2 C6/C7 só em teste · S3 C10 bloqueado · S4 sem `resolver_produto`.

## Decisões pendentes (não interrompem módulos independentes)
F1 como entregar a credencial · F2 fonte gratuita de pesquisa externa · F3 janelas de IA real.

## Bloqueios
Credencial Cloudflare 6111 (adiada à Fase 7) · aprovação independente · arquivos finais de mascotes/logos (pendência da proprietária, não bloqueia código).

## Linha de base atual
`3f6de37`: 81 arquivos · 1.422 testes passando · 1 pulado (harness de IA real) · typecheck verde.
Após Q7 (`f6ac6c5` + correções de lint): api+pacotes 776 passando/1 pulado; web 640 passando; typecheck, eslint e prettier verdes.

Em `9ee02b6` (03/12/2026): api+pacotes 50 arquivos · 776 passando/1 pulado; web 40 arquivos · 661 passando; typecheck/eslint/prettier verdes.

## Itens que dependem de decisão ou autorização (não há mais trabalho local desbloqueado sem eles)
- 4.4/4.5 Conteúdo (calendário, campanhas) e Metas/conquistas, e Atendimento (cadastro de clientes/canais): faltam modelo de dados e regras aprovados; criar seria inventar escopo. Decidir com a proprietária.
- 6.1 Gestão de usuários por tela: falta rota de listagem de usuários (leitura nova, N-protegida); convites/aparelhos/revogação já existem em `/sessao`. Decidir qual permissão a protege.
- 5.4 Pesquisa externa: precisa de fonte gratuita aprovada (F2).
- 5.5 IA real, 7.x infraestrutura remota, 8 bateria final/auditoria independente: exigem autorização específica (e a credencial Cloudflare, erro 6111).
- Nenhum push foi feito: a branch `claude/conclusao-integral` existe só localmente neste ambiente.

## Observações de segurança (Q7)
- A exceção C1 de `ficha_tecnica` ganhou UMA leitura interna (`custoMedioDoEstoque`, mesmo escopo `custos`, mesma operação). Nenhum perfil/guardião novo recebeu acesso; precisa de confirmação na auditoria independente.
- `/api/precificacao/lucro` exige `financeiro:ler` (só proprietária) e está no inventário N4.

## Notas para quem retomar
- Worktree: `/home/user/encanta-doces-auth`, branch `claude/conclusao-integral`. Testes: rodar `npx vitest run <caminho>` **a partir da raiz** (a pasta do app não carrega jsdom). Suíte completa ≈ 10 min.
- Q7: `packages/domain/src/lucro.ts` (+ teste) está pronto. Falta: migração aditiva 0018 (`despesas_fixas`, `parametros_lucro`: imposto, critério de rateio, unidades/horas do mês), serviço que calcule custo médio ponderado por insumo (lotes × `compra_itens`) e reposição (`precos_insumo`), endpoint de leitura `financeiro:ler` (N4: só proprietária) e ferramentas do Alquimista; alteração de parâmetros só por proposta na Central.
- A ficha atual (`apps/api/src/fichas/calculo.ts`) usa o preço mais recente (= reposição provisória); trocar a referência para o custo médio ponderado e preservar o custo histórico nas vendas.

## Próxima tarefa
4.5 Metas, 3.3, 5.1 Tábula, Fase 6 (usuários/configurações incl. parâmetros Q7). (4.4 parcial) Conteúdo, 4.5 Metas; 3.3 Produção (planejamento semanal) e Estoque (inventário/alertas de validade); depois Fase 4 (4.2 Financeiro, 4.3 Vendas/Atendimento, 4.4 Conteúdo, 4.5 Metas), 5.1 Tábula (e então o item Tábula no menu), Fase 6.


## Atualização 03/12/2026 (desbloqueio)
- ✅ Conteúdo/calendário, metas/conquistas, gestão de usuários (sem permissão nova), avaliação Tavily, itens de auditoria (`AUDITORIA_INDEPENDENTE_ITENS_OBRIGATORIOS.md`).
- ⏸ Clientes e atendimento: aguardam decisão sobre `propor_cliente` (propose-only, Mensageiro).
- 🔄 Pendentes parciais: Planner/Precificação/Inventário/Planejamento por tela, conciliação e relatórios financeiros, tela de memória; identidade visual e mascotes dependem de arquivos da proprietária.


## Atualização 03/12/2026 (tarde)
| Item | Situação |
|---|---|
| Clientes e atendimento (`propor_cliente`) | Concluído |
| Edição de conteúdo, campanhas e metas; progresso de metas | Concluído |
| Tábula com registro persistente | Concluído |
| Planner completo e lembretes | Concluído |
| Precificação interativa | Concluído |
| Inventário de estoque / planejamento de produção (formulários e atalhos) | Concluído |
| Conciliação e relatório financeiro | Concluído |
| Memória dos Guardiões (tela) | Concluído |
| Configurações da empresa | Concluído |
| Identidade visual final | Aguarda arquivos da proprietária (`MATERIAIS_VISUAIS_NECESSARIOS.md`) |
| Pesquisa externa (Tavily) | Desativada até autorização |
| IA real (5.5), Fases 7–8 | Bloqueadas por decisão |


## Atualização 03/12/2026 (etapas finais independentes)
- 🔒 **IA real: SUSPENSA** nesta etapa (sem credencial utilizável; cota do dia não comprovável). Bateria ampliada pronta (Tábula, recuperação de falha, repetição seletiva `IA_CENARIOS`) e workflow manual `validacao-ia-real`; teto 8.000 neurons/dia UTC.
- ✅ **Pesquisa externa (Tavily)**: adaptador com filtro de dado privado, contador mensal atômico (padrão 800, teto 900), busca básica, sanitização; **desligado**, só simulação. Reconferência oficial parcial (páginas inacessíveis; via buscas) em `PESQUISA_EXTERNA_TAVILY.md`.
- ✅ **Infraestrutura**: alternativa ao erro 6111 via segredo do GitHub + validação de formato do token; workflows manuais `ambiente-teste` e `validacao-ia-real`; procedimento completo em `INFRAESTRUTURA_AMBIENTE_PRIVADO.md`. **Nada executado.**
- ✅ **Pacote de auditoria**: `PACOTE_AUDITORIA_INDEPENDENTE.md`, `INVENTARIO_ROTAS_E_PERMISSOES.md` (gerado e conferido por teste).
- PUB-1: código pronto/testado, execução remota pendente de autorização. PAINEL-1: implementado nesta branch; validação visual final aguarda os materiais.
- Migração local nova: `0022_pesquisa_consumo.sql` (aditiva).

## Rodada de correções da auditoria independente (03/12/2026) — commit inicial `4e1b14a`
| ID | Tarefa | Estado |
|---|---|---|
| B01 | Estado persistente das fases de publicação (D1 de teste, branch/commit/ambiente) | ✅ código e testes (execução remota não feita) |
| B02 | Verificação pública obrigatória da fase D | ✅ |
| B03 | Avaliador de IA por critérios obrigatórios (modelos simulados) | ✅ (bateria real não executada) |
| B04 | Q7 × persona/prompt (decisão registrada em DECISIONS.md) | ✅ (valores de parâmetros pendentes) |
| B05 | Tavily: sem consulta nos registros, filtro, acesso por Guardião | ✅ desligado; ⛔ decisão: quais Guardiões pesquisam |
| B06 | Workflow só na branch, simulação × execução | ✅ |
| B07 | Auditoria dos ativos visuais | ✅ nenhum aprovado ⛔ dependem da proprietária |
Detalhes e evidências: `docs/PACOTE_AUDITORIA_INDEPENDENTE.md` §0. Sem deploy, merge, migração remota nem chamada real a IA/Tavily/Cloudflare.


## Retomada do desenvolvimento integral (03/12/2026) — frentes, sem bateria completa

Nesta etapa a prioridade é implementar; testes completos e auditoria ficam para a etapa final única. Cada frente rodou só os testes do que mudou.

| Frente | Implementado | Falta |
|---|---|---|
| F1 Painel: Metas e Conquistas | Dados reais do servidor (`/api/metas`), só para quem vê o financeiro; sem "Em breve" nem valores inventados. | Selos/mascotes de conquista dependem de arte aprovada pela proprietária. |
| F2 Estoque: alertas de validade | Aba "Alertas de validade" (`/api/alertas`, só `alertas:ler`) com link ao lote. | Inventário guiado (contagem) por tela. |
| F3 Painel: Fechamentos | Lista de fechamentos semanais/mensais gerados pelo servidor, só leitura, só para quem vê o financeiro. | Tela de detalhe do fechamento (snapshot) e revisão; depende de decisão sobre o formato de leitura para a proprietária. |
| F4 Financeiro: Relatório | Já existia na aba "Relatório" (período, caixa, tipos, títulos em aberto). | Lucro líquido do período e conferência das fórmulas (Q7 pendente). |
| F5 Compras: detalhe | Página `/compras/detalhe/<id>` com fornecedor, itens, valores e link ao lote; link na lista. | Cotação/comparação entre fornecedores (sem modelo aprovado). |

| F6 Atalhos de registro | Planner, Compras, Pedidos, Receitas, Metas, Conteúdo e Atendimento ganharam atalhos para o formulário certo do Informar (só aparecem se o perfil puder usar; nada é gravado na tela, tudo passa pela Central). | — |
| F7 Configurações da empresa (RF-06) | Avaliada: o servidor só guarda nome e fuso da empresa; não há modelo nem regra aprovada. Nada foi criado para não inventar regra. | **Decisão da proprietária:** quais dados da empresa configurar e o roteiro do onboarding progressivo. |
| F8 Planner / Precificação | Conferido: Planner já tem lembretes, conclusão e cancelamento via Central; Precificação já tem simulação de promoção. | Lucro líquido (Q7). |

Próximas frentes (sem decisão pendente): inventário guiado de Estoque, detalhe do fechamento, revisão dos comportamentos e ferramentas dos sete Guardiões.

Pendências que dependem da proprietária (não inventadas): valores dos parâmetros e lucro líquido (Q7), uso do Tavily por Guardião, modelo de conteúdo/campanhas/canais de clientes, mascotes e logos finais, e as autorizações das Fases 7.x/8 (remoto, IA real, bateria final, auditoria).

**Inventário guiado de Estoque:** não há modelo de contagem no servidor nem regra aprovada (tolerâncias, quem aprova diferenças). Hoje as diferenças entram por "Perda, descarte ou ajuste de lote" (com evidência e motivo, via Central). Fluxo de contagem guiada fica como **decisão pendente da proprietária**.


## Frente: Fechamento mensal (03/12/2026)

| Item | Estado |
|---|---|
| Preparo, aprovação e histórico por revisão (já existiam no servidor) | ✅ |
| Telas de lista e detalhe dos fechamentos, com versões e pendências legíveis | ✅ |
| Complemento de produção, estoque e compras por permissão (sem zero inventado) | ✅ |
| Orientação para o Conselho e leitura pelos Guardiões via `ver_indicadores` | ✅ (ferramenta `ver_fechamentos` pendente de decisão) |
| Produção/estoque no snapshot imutável; metas no fechamento; Q7 | ⏳ decisões da proprietária |

Detalhes e lista de funcionalidades ainda não integradas: `docs/FECHAMENTO_MENSAL.md`. Próxima frente sugerida: revisão dos comportamentos e ferramentas dos sete Guardiões (e, se decidido, `ver_fechamentos`).

## Frente: Revisão e conclusão funcional dos sete Guardiões (03/12/2026)

| Item | Estado |
|---|---|
| Documento de revisão individual gerado do código e protegido por teste | ✅ |
| Memória entre conversas (resumo das últimas conversas da mesma pessoa/guardião; sem notas duplicadas) | ✅ |
| Tábula: pauta de fechamento (período) preenchida a partir do detalhe do fechamento | ✅ |
| Orientação das personas para mês fechado, pendências e reuniões | ✅ |
| Catálogo de ferramentas ampliado (`ver_fechamentos`, leitura de clientes para o Atendimento) | ⏳ decisão da proprietária |
| Validação com IA real após as calibrações | ⏳ etapa final (IA real bloqueada) |

Próxima frente sugerida: Conteúdo e Atendimento (campanhas, calendário editorial, clientes e canais), dependente de decisões de modelo da proprietária; sem elas, a frente seguinte sem pendência é a preparação do pacote final de validação (roteiro da proprietária e checklist de ponta a ponta).

## Frente: Conteúdo e Atendimento (03/12/2026)

| Item | Estado |
|---|---|
| Levantamento do implementado × faltante, com 9 decisões explicadas com exemplos (`docs/DECISOES_CONTEUDO_ATENDIMENTO.md`) | ✅ |
| Integração Conteúdo × Planner (publicações previstas/atrasadas) | ✅ |
| Conferência de integração com Pedidos, Financeiro, Central, Guardiões e Memória | ✅ (sem lacunas além das decisões) |
| D1–D9 | ⏳ decisões da proprietária |

Próxima frente sem pendência: pacote final de validação (roteiro da proprietária e checklist de ponta a ponta).

### Frente D04 — Métricas e insights (concluída em 03/12/2026)
Registro manual de métricas, consulta por conteúdo/campanha/plataforma/período, ferramenta `ver_metricas_conteudo` do Feiticeiro. Verificada a migração 0023 com dados antigos fictícios. Próximo: D03 (biblioteca de materiais).

### Frente D03 — Biblioteca de materiais (concluída em 03/12/2026)
Catálogo com classificação, pesquisa, visualização, vínculo a conteúdos e conferência de integridade. Próxima frente: D05 e D06 — Clientes e Canais.

### Frentes D05 e D06 — Clientes e Canais (concluídas em 03/12/2026) + Referências técnicas
Vínculo pedido↔cliente, histórico, recompra, duplicidades; canais configuráveis. Referências externas analisadas (docs/REFERENCIAS_TECNICAS.md): 1 melhoria implementada (rastreio de lote), 1 necessária (exibir rastreio no detalhe do lote), 4 futuras. Próxima frente: D07 (troca/desconto/reembolso) e D10/D15 (configuração da empresa e parâmetros financeiros).

### D07 e aproveitamento de repositórios (03/12/2026)
D07 verificado e reforçado (reembolso sem duplicidade). Segunda pesquisa avaliada: 8 repositórios, 0 reaproveitados (licença, stack ou risco), ver `docs/APROVEITAMENTO_OPEN_SOURCE.md`. Próxima: D10+D15, D11, D12, D14, D16.

### D10 + D15 (03/12/2026)
Configuração centralizada e roteiro inicial implementados; D15 conferido (já completo, exceto ponto de equilíbrio por mix — aguardando decisão). Próxima: D11 (inventário guiado).

### D11 (03/12/2026)
Inventário guiado implementado (migração 0030). Próxima: D05+D06 conferência final (RFM/ticket médio, respostas rápidas, variáveis autorizadas, histórico de comunicação), depois D08, D12, D13+D14, D09, D16.

### D05 + D06 complementos (03/12/2026)
RFM/ticket/segmentos e respostas rápidas com variáveis autorizadas implementados. Próxima: D08 (governança do atendimento: mascaramento e prompt injection), D12, D13+D14, D09, D16.

### D08 (03/12/2026)
Mascaramento de dados pessoais e sinalização de instruções escondidas em dados implementados. Próxima: D12.

### D12 (03/12/2026)
Cache, normalização e registro de fontes (migração 0033). Tavily segue desligado. Próxima: D13+D14.

### Retomada técnica — próximos marcos
- Concluído nesta passagem técnica: recontagem D11 e bloqueio de apuração obsoleta; guardas locais D12; apresentação e vínculo de metas D09; atalho de leitura D14; verificação da fronteira entre biblioteca D03 e identidade D16; rastreio de insumo, produção e entrega incorporado ao detalhe do lote.
- Para concluir escopo bloqueado: registrar decisões de corte e revisão das metas em D14 e os parâmetros/regras de D15; confirmar ativos e hierarquia D16. D12 continua desativada sem nova autorização.
- Após implementar o que depende dessas decisões, rodar a bateria completa e solicitar auditoria independente (D01–D16, sete Guardiões, permissões, dados históricos, identidade e responsividade). Só depois da aprovação técnica a proprietária faz o aceite. Produção, IA real, pesquisa real e migrações remotas continuam fora da autorização.

### D13+D14 (03/12/2026)
Comparação determinística de fechamentos e ferramenta de leitura. Próxima: D09 (conferência), D16, revisão das integrações.

### Continuidade interna — D05 a D16
- Novas pesquisas e avaliações de repositórios externos ficam para outra etapa. As melhorias desta rodada usam a arquitetura e as dependências existentes.
- D05/D06: histórico vinculado na tela, preparo manual de respostas rápidas e edição de modelos com versão esperada pela Central. Rascunho não envia nem mistura dados de clientes e pedidos sem vínculo correspondente.
- D12: novas gravações do cache e das fontes guardam só a referência hash da consulta; não reescrevem históricos. O provedor segue desligado.
- Registrar decisões que ainda bloqueiam a entrega em vez de atrasar recortes independentes: corte e revisão de metas no snapshot (D14), parâmetros e cálculo do resultado/mix (D15), originais e hierarquia da marca (D16), e autorização para ativação externa (D12).

### Rodada 03/12/2026 (tarde)
D09 (conferência de campanhas), tela de comparação de fechamentos, integração Conteúdo↔Estoque, estilo de filtros (D16) e revisão D01–D16 concluídos. Restam apenas itens que dependem de decisão/material (ver `REVISAO_INTEGRACOES_D01_D16.md`). Bateria completa e auditoria seguem reservadas para depois.

### Rodada final de desenvolvimento (03/12/2026)
Desenvolvimento independente concluído. Restam apenas itens que dependem da proprietária (`DECISOES_PENDENTES_PROPRIETARIA.md`). Próxima etapa, só com seu sinal: bateria final e auditoria independente.

### Conferência de fechamento da rodada (03/12/2026, noite)
Branch conferida (sem alterações de outra sessão). D15 recebeu o motor de receitas compostas, ponto de equilíbrio e ranking de rentabilidade (`D15_REPOSITORIOS_OPEN_SOURCE.md`). Nada mais independente está desbloqueado; telas de equilíbrio/ranking e cadastro de sub-receita aguardam sua autorização e parâmetros. Próxima etapa, só com seu sinal: bateria final e auditoria independente.


### Retomada de 05/12/2026

Base remota conferida na branch autorizada em `fee302f`. O histórico contém o relatório IA 004, o relatório de autenticação remota e os arquivos de identidade. O objeto `962c446`, citado na tarefa 1.2, não foi localizado no checkout nem pela API do repositório, de modo que a comparação com esse objeto permanece sem evidência.

- D01/D04/D09: disponibilidade conforme a regra alimentar e totais de campanha/métricas sobre todos os registros vigentes.
- D14/D15: guarda do snapshot com resultados de metas, custo histórico ausente explícito e visão de variação por fornecedor.
- G01–G11: implementações e limites registrados na [matriz de capacidades](MATRIZ_CAPACIDADES_GUARDIOES.md). A Tábula avança no Cron e retoma pelo primeiro parecer faltante.
- Verificação intermediária dirigida ao código tocado. A Fase 8 permanece reservada para o encerramento e para a auditoria independente. As decisões da proprietária estão agrupadas em [pendências](DECISOES_PENDENTES_PROPRIETARIA.md).

Commits desta rodada: `b96f872` (continuidade D01–D16) e `837a838` (evolução dos Guardiões).

## 06/12/2026 — D15 e método Ponytail
- D15.1–D15.6 implementadas localmente (commits `ffef3a3`, `0e17edf` e seguintes). D15.7: documentação atualizada. Sem bateria final nem auditoria independente.
- Método Ponytail registrado no `CLAUDE.md` (MIT, commit `ebd8654`).
- M01–M14 (Meta/redes): levantamento e plano em `docs/APROVEITAMENTO_OPEN_SOURCE_META.md`; nada integrado com serviços externos.


## 06/12/2026 — Incorporação de código aberto (OSS-1 a OSS-5)
- OSS-1 Marketing Skills (conhecimento por especialidade), OSS-2 Meta Tools (Instagram/Facebook), OSS-3 WhatsApp (webhook, janela, consentimento, custos), OSS-4 URLs assinadas do R2, OSS-5 seleção de arquivos: implementados localmente, simulados e desativados por padrão. Sem bateria final nem auditoria independente.
- Pendente de desenvolvimento: formato da publicação (reels, story, carrossel) ainda não é registrado pela Central/migração (o cliente já suporta); webhook público do WhatsApp (precisa decisão de rota pública e CSRF); envio real de arquivo ao R2 pela interface; modelos de mensagem do WhatsApp cadastrados/aprovados.


## 06/12/2026 — Incorporação definitiva R01–R09
- R01/R02/R03 (commits `d5efd84`, `3519545`, `06b910b`, `03da6f6`), R04/R08 (`5d571d9`), R05/R06/R07 (`339f957`). Verificação apenas pontual; sem bateria completa nem auditoria (Codex audita depois).

## F01–F06 (2026-12-08)
Concluídos: F01, F02, F04 (webhook isolado, desligado), F05 (origem verificável), F06 (histórico no Planner). Restam: F03 (biblioteca de mídias: organização/recortes/envio real ao R2), F07 (varredura de lacunas), auditoria independente.

## 09/12/2026
D16 fechada (responsividade, contraste, acessibilidade); Ateliê entregue; Caderneta com prévia de lembretes; bateria corrigida. Próximos: escritas da Caderneta e do marketing pela Central, aprovação na Tábula, publicação privada após o token.
