# Matriz de requisitos — Documento Mestre × estado

Criada em 02/12/2026 (Fase 1.4). Fonte: `docs/documento_mestre.json` (33 capítulos, 7 Guardiões/81 regras, 6 processos, 15 testes) e `docs/RASTREABILIDADE.md` (RF/RNF detalhados). **Granularidade:** capítulo, processo e teste de aceite individualmente; as 81 regras dos Guardiões herdam o estado do módulo (as regras estão codificadas e testadas em `packages/guardians`; o que falta é tela e prova com IA real). Estados: CONCLUÍDO (local) · PARCIAL · NÃO IMPLEMENTADO · BLOQUEADO · NÃO COMPROVADO. “Concluído (local)” = funciona e há teste automatizado em ambiente local com dados fictícios; **não** significa validado em produção nem por auditoria independente.

## 1. Capítulos

| ID | Tema | Módulo | Estado | Evidência / o que falta |
|---|---|---|---|---|
| CAP-001 (p.1) | Visão | Identidade/Minha Empresa | PARCIAL | Painel em andamento (Fase 2) |
| CAP-002 (p.2) | Hierarquia documental | Documentação | CONCLUÍDO (local) | CLAUDE.md, DECISIONS.md |
| CAP-003 (p.3) | Propósito | Todos | PARCIAL | Depende das Fases 3–6 |
| CAP-004 (p.4) | Identidade | Identidade visual | PARCIAL | Tokens ✅; 7 referências + 2 GIFs de estudo no repositório, **nenhum aprovado como ativo oficial** (`AUDITORIA_ATIVOS_VISUAIS.md`); logos/mascotes finais pendentes (proprietária) |
| CAP-005 (p.5) | Ambientes Planner × Conselho | Navegação/Conselho | CONCLUÍDO (local) | `/planner`, Conselho, Tábula `/tabula` (testes roteirizados) |
| CAP-006 (p.6) | Navegação | Navegação | CONCLUÍDO (local) | Menu lateral por permissão, Conselho expansível (Tábula + nomes curtos), nenhum item “em breve” |
| CAP-007 (p.7) | Dashboard | Minha Empresa | PARCIAL | Indicadores ✅; painel completo em andamento |
| CAP-008 (p.8) | Aprovações | Central de Aprovações | CONCLUÍDO (local) | fluxos-02a/02b/02c, central.test (web) |
| CAP-009 (p.9) | Onboarding | Configurações | NÃO IMPLEMENTADO | RF-06 sem implementação: o servidor só guarda nome e fuso; aguarda decisão da proprietária sobre dados e roteiro do onboarding |
| CAP-010 (p.10) | Precificação | Precificação | CONCLUÍDO (local) | Q7 backend + tela `/precificacao` + parâmetros via Informar→Central |
| CAP-011 (p.11) | Financeiro | Financeiro | PARCIAL | fluxos-02c2/02c3; relatórios/conciliação por tela pendentes |
| CAP-012 (p.12) | Produção | Produção/Estoque | PARCIAL | fluxos-02b; agenda da semana ✅; inventário/alertas de validade por tela pendentes |
| CAP-013 (p.13) | Atendimento | Atendimento | PARCIAL | Tela `/atendimento` ✅ (pedidos em andamento, ocorrências); cadastro de clientes/canais externos sem modelo aprovado |
| CAP-014 (p.14) | Conteúdo | Conteúdo | PARCIAL | Tela `/conteudo` ✅ (cardápio + Criativo); calendário editorial/campanhas/publicação sem modelo nem integração aprovados |
| CAP-015 (p.15) | Vendas | Vendas | PARCIAL | simulação ✅; tela `/vendas` ✅; metas e conquistas pendentes (4.5) |
| CAP-016 (p.16) | Planner | Planner | PARCIAL | Tela `/planner` ✅; concluir/cancelar por tela e lembretes pendentes |
| CAP-017 (p.17) | Reforços e prazos | Alertas | PARCIAL | fluxos-02c3 (alertas/compromissos); tela dedicada pendente |
| CAP-018 (p.18) | Fluxo receita FL-01 | Receitas | CONCLUÍDO (local) | fluxos-02a; formulário de receita (conclusao-fluxos) |
| CAP-019 (p.19) | Fluxo compra FL-02 | Compras/Fornecedores | PARCIAL | compra ✅ por formulário; tela `/compras` (compras e fornecedores) ✅; cotação pendente |
| CAP-020 (p.20) | Fluxo produção FL-03 | Produção | CONCLUÍDO (local) | fluxos-02b |
| CAP-021 (p.21) | Fluxo venda FL-04 | Pedidos/Vendas | CONCLUÍDO (local) | fluxos-02c1 |
| CAP-022 (p.22) | Fluxo financeiro FL-05 (fechar semana e mês) | Financeiro / Fechamentos | PARCIAL | Fechamento semanal e mensal: preparo automático, aprovação na Central, histórico por revisão, telas `/fechamentos` (lista e detalhe), complemento de produção/estoque/compras (`docs/FECHAMENTO_MENSAL.md`). Falta: lucro/margem (Q7), separação pessoal, conciliação por tela |
| CAP-023 (p.23) | Fluxo campanha FL-06 | Conteúdo/Vendas | PARCIAL | sem tela de campanhas |
| CAP-024 (p.24) | Indicadores | Indicadores/Q7 | CONCLUÍDO (local) | indicadores ✅; lucro Q7 com tela |
| CAP-025 (p.25) | Dados de operação | D1 | CONCLUÍDO (local) | 18 migrações locais; remoto não comprovado |
| CAP-026 (p.26) | Dados de gestão | D1 | CONCLUÍDO (local) | idem |
| CAP-027 (p.27) | Arquitetura original | Arquitetura | CONCLUÍDO (local) | substituída por decisões Cloudflare D1 (DECISIONS.md) |
| CAP-028 (p.28) | Eventos | Eventos/outbox | CONCLUÍDO (local) | fluxos + estabilizacao (outbox) |
| CAP-029 (p.29) | Segurança | Segurança | PARCIAL | RBAC/passkey ✅; N4/C6/C7/C10 fechados; auditoria independente pendente |
| CAP-030 (p.30) | Roadmap | Documentação | CONCLUÍDO (local) | ROADMAP.md |
| CAP-031 (p.31) | Testes | Qualidade | PARCIAL | T-15 só ensaiado localmente; bateria final (Fase 8) |
| CAP-032 (p.32) | Prompt mestre | Guardiões/IA | NÃO COMPROVADO | personas existem; real não comprovado |
| CAP-033 (p.33) | Avaliação | Qualidade/IA real | NÃO COMPROVADO | validação real completa pendente (Fase 5.5/8) |

## 2. Guardiões e regras (G-xx-yy)

| Guardião | Regras | Módulo | Estado | Observação |
|---|---|---|---|---|
| G-01 Alquimista do Lucro | G-01-01…G-01-11 (11) | Precificação | PARCIAL | Q7 aprovada; IA real parcialmente provada |
| G-02 Protetor do Tesouro | G-02-01…G-02-11 (11) | Financeiro | PARCIAL | Q7 afeta lucro; IA real parcial |
| G-03 Mestre das Receitas | G-03-01…G-03-12 (12) | Produção/Estoque | PARCIAL | IA real 2/3 cenários |
| G-04 Mensageiro dos Encantos | G-04-01…G-04-12 (12) | Atendimento | PARCIAL | IA real não repetida após calibração |
| G-05 Feiticeiro da Criatividade | G-05-01…G-05-12 (12) | Conteúdo | PARCIAL | idem; pesquisa externa pendente |
| G-06 Estrategista das Conquistas | G-06-01…G-06-12 (12) | Vendas | PARCIAL | IA real fraca (pede dados) |
| G-07 Sábio do Tempo e da Memória | G-07-01…G-07-11 (11) | Planner | PARCIAL | IA real não repetida |

## 3. Processos

| ID | Processo | Etapas | Estado |
|---|---|---|---|
| FL-01 | receita | 6 | CONCLUÍDO (local) |
| FL-02 | compra | 11 | PARCIAL |
| FL-03 | producao | 7 | CONCLUÍDO (local) |
| FL-04 | venda | 7 | CONCLUÍDO (local) |
| FL-05 | financeiro | 6 | PARCIAL |
| FL-06 | campanha | 6 | PARCIAL |

## 4. Testes de aceite

| ID | Teste | Estado | Evidência |
|---|---|---|---|
| T-01 | Receita repetida | CONCLUÍDO (local) | fluxos-02a |
| T-02 | Custo faltante | CONCLUÍDO (local) | fluxos-02a |
| T-03 | Mudança de rendimento | CONCLUÍDO (local) | fluxos-02a |
| T-04 | Nota repetida / fatura | CONCLUÍDO (local) | fluxos-02b/02c2 |
| T-05 | Venda e Pix | CONCLUÍDO (local) | fluxos-02c2 |
| T-06 | Pedido não entregue | CONCLUÍDO (local) | fluxos-02c1 |
| T-07 | Produção planejada | CONCLUÍDO (local) | fluxos-02b |
| T-08 | Estoque negativo | CONCLUÍDO (local) | fluxos-02b |
| T-09 | Lote vencido | CONCLUÍDO (local) | fluxos-02b |
| T-10 | Promoção abaixo do custo | CONCLUÍDO (local) | fluxos-02c3 |
| T-11 | Aprovação antiga | CONCLUÍDO (local) | fluxos-02a/02b |
| T-12 | Falha de execução | CONCLUÍDO (local) | fluxos-02a/estabilizacao |
| T-13 | Usuário sem permissão | CONCLUÍDO (local) | auditoria-003, protecao-n4n6, estabilizacao-c1 |
| T-14 | IA indisponível | CONCLUÍDO (local) | agentes-ia (falha do modelo) |
| T-15 | Backup / restauração | NÃO COMPROVADO | ensaio local (`ambiente.mjs backup/restaurar`); D1 remoto não testado → Fase 7.3 |

## 5. Itens fora dos capítulos (requisitos do pedido de conclusão)

| Item | Estado | Fase |
|---|---|---|
| Tábula coletiva | IMPLEMENTADO (testes roteirizados); prova com IA real pendente (5.5) | 5.1 |
| Metas e conquistas | CONCLUÍDO (local): migração 0019, Central, apuração no servidor, tela `/metas`, formulário `meta`, leitura `ver_metas`. Pendente: formulário de `meta_registro` (progresso de meta personalizada; hoje só pelo Conselho/Estrategista) e alteração de meta por tela | 4.5 |
| Gestão de usuários (tela) | CONCLUÍDO (local): `GET /api/acesso/usuarios` com `configuracoes:alterar` (existente, só proprietária), tela `/usuarios` com convite e revogação pelas rotas existentes. Sem permissão nova | 6.1 |
| Calendário editorial/campanhas | CONCLUÍDO (local): `conteudos` + histórico versionado, Central, tela `/conteudo`, formulário, `ver_conteudos`. Sem publicação em redes. Pendente: alterar item existente por formulário | 4.4 |
| Clientes e atendimento (cadastro, canais, rascunhos) | BLOQUEADO POR DECISÃO: exige `propor_cliente` no catálogo do Mensageiro (ampliação de ferramenta) — ver relatório | 4.3 |
| Configurações (parâmetros Q7, limites) | PARCIAL (parâmetros Q7 por Informar→Central ✅; tela central de Configurações implementada (D10)) | 6.2 |
| Pesquisa externa | AVALIADA (Tavily, `docs/PESQUISA_EXTERNA_TAVILY.md`); arquitetura desenhada, desligada; sem conta nem chamadas | 5.4 |
| Mascotes e animações finais | BLOQUEADO (arquivos da proprietária) | 2.3 |
| Q7 custo médio ponderado, reposição, custo histórico, lucro estimado, alerta 5% | CONCLUÍDO (local) — C1 estendida por 1 leitura interna: sujeita a auditoria independente | 4.1 |
| Planner completo | PARCIAL: tela de leitura ✅; concluir/cancelar compromisso por Informar→Central ✅; lembretes/alertas por tela dedicada ⬜ | 3.x |
| Tela de Precificação | PARCIAL: lucro/margens por produto (leitura) ✅; edição de preço só via Central ✅; simulação interativa por tela ⬜ | 4.1 |
| Inventário de estoque | PARCIAL: contagem por Informar→Central ✅; tela de inventário guiado ⬜ | 3.x |
| Planejamento completo de produção | PARCIAL: agenda da semana ✅; planejar produção por tela ⬜ | 3.x |
| Conciliação financeira e relatórios financeiros | NÃO IMPLEMENTADO (só leitura de títulos/movimentos) | 4.2 |
| Identidade visual definitiva | BLOQUEADO (logos/tipografia/ativos binários da proprietária) | 2.x |
| Memória persistente e gestão | PARCIAL: memória no D1 com leitura pelos guardiões ✅; tela de gestão ⬜ | 5.x |
| Tábula: limites, isolamento, falhas, síntese | PRESERVADA: máx. 7 participantes (um por Guardião), sequencial, sem recursão, cada fala na sala/perfil do guardião (isolamento e consumo global do Conselho), síntese opcional do Sábio, falha individual tolerada, histórico por conversa persistida; resumo compartilhado limitado a 600 caracteres por fala | 5.1 |
| Ambiente privado de testes (remoto) | BLOQUEADO (credencial) | 7 |


## Atualização 03/12/2026 (autorização de `propor_cliente` e push)
- ✅ Clientes e atendimento: ferramenta `propor_cliente` exclusiva do Mensageiro dos Encantos (propor, sem escrita direta, sem leitura nova); telas e formulários; leitura só com `clientes:ler`.
- ✅ Edição de conteúdos, campanhas e metas (formulários com versão esperada) e registro do progresso de metas personalizadas.
- ✅ Tábula: registro persistente próprio (rodada, participantes, respostas, falhas e síntese), com isolamento por pessoa e sem compartilhamento entre Guardiões (migração 0021).
- ✅ Planner completo: ações por compromisso e lembretes.
- ✅ Precificação interativa: simulador de promoção (sem gravar) e proposta de novo preço pela Central.
- ✅ Inventário de estoque e planejamento de produção: formulários `estoque_inicial` e `producao_planejada` e atalhos nas telas Estoque e Produção.
- ✅ Financeiro: formulários de conta a pagar/receber, saldo inicial, transferência e conciliação (botão por parcela); relatório do período calculado no servidor (`GET /api/financeiro/relatorio`).
- ✅ Gestão da memória: tela "Memória dos Guardiões" (`/memoria`), só as notas da própria pessoa; apagar não altera dados da empresa.
- ✅ Configurações da empresa: área na tela Configurações (usuários, parâmetros de custo/lucro, contas, metas), só com `configuracoes:alterar`.
- 🔒 Tavily continua DESATIVADO até autorização específica. IA real, deploy, migrações remotas e Cloudflare seguem bloqueados.
- 🎨 Identidade visual: lista única dos arquivos necessários em `docs/MATERIAIS_VISUAIS_NECESSARIOS.md`; não bloqueia as demais entregas.
- Push autorizado somente para `claude/conclusao-integral`; sem merge na main.


## Atualização 03/12/2026 (etapas finais independentes)
- 🔒 **IA real: SUSPENSA** nesta etapa (sem credencial utilizável; cota do dia não comprovável). Bateria ampliada pronta (Tábula, recuperação de falha, repetição seletiva `IA_CENARIOS`) e workflow manual `validacao-ia-real`; teto 8.000 neurons/dia UTC.
- ✅ **Pesquisa externa (Tavily)**: adaptador com filtro de dado privado, contador mensal atômico (padrão 800, teto 900), busca básica, sanitização; **desligado**, só simulação. Reconferência oficial parcial (páginas inacessíveis; via buscas) em `PESQUISA_EXTERNA_TAVILY.md`.
- ✅ **Infraestrutura**: alternativa ao erro 6111 via segredo do GitHub + validação de formato do token; workflows manuais `ambiente-teste` e `validacao-ia-real`; procedimento completo em `INFRAESTRUTURA_AMBIENTE_PRIVADO.md`. **Nada executado.**
- ✅ **Pacote de auditoria**: `PACOTE_AUDITORIA_INDEPENDENTE.md`, `INVENTARIO_ROTAS_E_PERMISSOES.md` (gerado e conferido por teste).
- PUB-1: código pronto/testado, execução remota pendente de autorização. PAINEL-1: implementado nesta branch; validação visual final aguarda os materiais.
- Migração local nova: `0022_pesquisa_consumo.sql` (aditiva).

## Atualização 03/12/2026 — rodada de correções da auditoria independente (B01–B07)
Detalhe por controle (problema, correção, arquivos, testes, pendência): `docs/PACOTE_AUDITORIA_INDEPENDENTE.md` §0.
- ✅ **B01/B02 (PUB-1):** estado das fases no D1 de teste, vinculado a branch/commit/ambiente (24 h, sem segredos); fumaça da fase D obrigatória e estrita. Código pronto e testado com a API simulada; **execução remota continua NÃO executada**.
- ✅ **B03 (IA real):** avaliador por critérios obrigatórios, classes de falha e teto 8.000 neurons, testado só com modelos roteirizados; **bateria real não executada** (suspensa).
- ✅ **B04 (Q7):** prompt e personas coerentes com a decisão Q7 de 02/12/2026; **pendentes** os valores dos parâmetros, o lucro líquido do período e a conferência das fórmulas.
- ✅ **B05 (Tavily):** consulta nunca gravada, filtro ampliado, ferramenta indisponível aos sete Guardiões até decisão da proprietária; **segue desligado**.
- ✅ **B06 (workflow):** só a branch `claude/conclusao-integral`; simulação sem segredo separada da execução.
- ✅ **B07 (identidade visual):** arquivos inventariados com hash; **nenhum é ativo oficial aprovado**; CAP-004 continua PARCIAL.



## Fechamento mensal (03/12/2026)

| Item | Estado | Evidência |
|---|---|---|
| RF-44 Fechamento semanal/mensal gerencial com snapshot aprovado e histórico versionado (B4) | CONCLUÍDO (local) | `fechamentos/servico.ts`, `fluxos-02c3`, `auditoria-012`; telas `/fechamentos` e `/fechamentos/detalhe/<id>` |
| Produção, estoque e compras no fechamento | CONCLUÍDO (local), como complemento calculado sob demanda; não altera o snapshot aprovado | `GET /api/fechamentos/:id/operacao`, `fechamentos/operacao.ts`, `fechamento-operacional.test.ts` |
| Dado ausente ≠ zero | CONCLUÍDO (local) | pendências `PRODUCAO_SEM_PERDAS_INFORMADAS`, `ESTOQUE_VALIDADE_A_CONFIRMAR` etc.; saldo desconhecido segue "sem informação" |
| Leitura pelos Guardiões | IMPLEMENTADO | `ver_fechamentos` (D13): projeção por Guardião e permissão, com fechamento aprovado separado do complemento operacional. |
| Lucro e margem do período | PENDENTE | Q7 |
| Separação de finanças pessoais no fechamento | PENDENTE (decisão B1: só razão empresarial) | — |

## Revisão e conclusão funcional dos sete Guardiões (03/12/2026)

| Item | Estado | Evidência |
|---|---|---|
| Revisão individual (identidade, responsabilidades, ferramentas por perfil, leitura, propostas, restrições, memória, ausência de dados, interação) | CONCLUÍDO (local) | `docs/REVISAO_GUARDIOES.md`, gerado do código; teste `revisao-guardioes.test.ts` falha se ficar desatualizado |
| Memória entre conversas (notas + resumo das 2 últimas conversas da mesma pessoa com o mesmo guardião; sem duplicar notas) | CONCLUÍDO (local) | `recuperarConversasAnteriores`, `memoria-entre-conversas.test.ts`; isolamento por pessoa e por guardião |
| Tábula × fechamento mensal (pauta preenchida pelo período, sem números, confirmação antes de enviar) | CONCLUÍDO (local) | `/tabula?tipo=…&periodo=…`, `tabula.test.tsx`; botão no detalhe do fechamento |
| Orientação aos Guardiões sobre mês fechado, pendências e reuniões | CONCLUÍDO (local) | `persona.ts` (Financeiro e Planner) |
| Interação entre Guardiões sem perder isolamento | JÁ EXISTIA, revisado | `consultar_guardiao` executa como a mesma pessoa; só salas permitidas ao perfil |
| Ferramenta de leitura de clientes para o Atendimento (escopo `clientes` existe, sem ferramenta) | PENDENTE DE DECISÃO | ampliar catálogo exige autorização |
| Metas no fechamento e regras de Q7 | PENDENTE DE DECISÃO | ver `FECHAMENTO_MENSAL.md` |
| IA real dos sete Guardiões após calibração | NÃO COMPROVADO | bloqueada nesta etapa; na validação final |

## Conteúdo e Atendimento (03/12/2026)

| Item | Estado | Evidência |
|---|---|---|
| Calendário editorial, campanhas, histórico versionado, Central, Feiticeiro (leitura e proposta) | CONCLUÍDO (local), já existia | `/conteudo`, `conteudos` + histórico |
| Publicações previstas no Planner | CONCLUÍDO (local) | `planner.test.tsx` |
| Clientes, atendimentos, ocorrências, acompanhamento de pedidos, Mensageiro (`propor_cliente`) | CONCLUÍDO (local), já existia | `/atendimento` |
| Cruzamento com estoque/capacidade/margem; situações do Mestre; biblioteca/briefing; métricas; histórico por cliente; troca/desconto/reembolso; respostas prontas; leitura de clientes pelo Guardião; campanha × meta | PENDENTE DE DECISÃO (D1–D9) | `docs/DECISOES_CONTEUDO_ATENDIMENTO.md` |

## Frente Conteúdo — D13/D08, D02, D01, D09 (implementado)
- **D13/D08**: `ver_fechamentos` (projeção por Guardião, aprovado × complemento operacional) e `listar_clientes`/`listar_atendimentos` (só Mensageiro com `clientes:ler`). Sem ampliação de permissões.
- **D02**: calendário com Ideia, Rascunho, Revisão, Aprovado, Programado, Publicado (+ Cancelado, mantido para não perder histórico). Migração 0023 converte os registros antigos (planejado/em produção→rascunho; aguardando aprovação→revisão; publicado manualmente→publicado) e não toca o histórico imutável. “Programado” e “Publicado” são anotações da proprietária; nada é publicado ou agendado pelo sistema.
- **D01**: `produto_id` opcional em conteúdo/campanha (guarda de existência na aprovação); o Feiticeiro liga ao produto e consulta o Guardião responsável para margem/capacidade.
- **D09**: `meta_id` opcional em campanha; a tela mostra o progresso da meta (só registros existentes), sem atribuir vendas à campanha.
- Pendente nesta frente: D04 (métricas manuais) e D03 (biblioteca de materiais).

## D04 — Métricas e insights (implementado)
- Registro MANUAL de alcance, visualizações, curtidas, comentários, compartilhamentos e conversões por conteúdo/campanha e período (formulário “Registrar métricas…” no Informar → Central de Aprovações; migração 0024, tabela imutável).
- Campo em branco = “não informado” (nunca zero). Evidência da fonte obrigatória; **conversões só com evidência própria de atribuição**. Correção = novo registro que substitui o anterior (original preservado). Nada é importado nem estimado; sem integração externa.
- Consulta `GET /api/metricas-conteudo` (`conteudo:ler`) por conteúdo, campanha, plataforma e período (somas calculadas no servidor, sem IA); tela “Resultados” em Conteúdo.
- Feiticeiro: ferramenta de leitura `ver_metricas_conteudo` (escopo `conteudo`, mesmas permissões; Produção/Financeiro não a recebem). Proposta usa a ferramenta já existente `propor_conteudo` (catálogo inalterado).
- Verificação pontual: migração 0023 com registros antigos fictícios (`migracao-0023.test.ts`) — estados convertidos, campos e histórico preservados.

## D03 — Biblioteca de materiais (implementado)
- Catálogo (migração 0025) de logotipos, fotografias, artes, identidade visual, referências, briefings, materiais de campanha e mascotes oficiais. Cadastro/alteração e vínculo com conteúdo/campanha só pela Central de Aprovações (formulários no Informar).
- **Integridade dos originais:** o sistema NÃO guarda, converte nem altera arquivos; registra onde está o original e seu hash SHA-256. A tela “Conferir integridade” compara o arquivo da pasta oficial de identidade visual com o hash (somente leitura). Localizações fora dessa pasta (URL externa, `..`) nunca são carregadas.
- **Referência × ativo aprovado:** naturezas distintas; ativo aprovado exige localização + hash (validado no schema e no banco); promoção, troca de hash e rebaixamento são destacados na proposta; histórico imutável de versões.
- Pesquisa por texto, categoria, tipo e conteúdo vinculado (`GET /api/materiais`, `conteudo:ler`); detalhe com vínculos e histórico.
- Feiticeiro: `listar_materiais` (só catálogo: sem localização nem hash — sem acesso a arquivos). Biblioteca começa **vazia**: nenhum ativo oficial foi inventado; Potinho/Coxinha e demais artes serão cadastrados pela proprietária (as imagens definitivas continuam pendentes).

## D05 e D06 — Clientes e Canais (implementados)
- **D05:** vínculo pedido↔cliente por identificador único (migração 0026, tabela `pedido_clientes` imutável; nasce com o pedido via `cliente_id` ou por proposta “vincular pedido a cliente”, uma vez só). Nunca por semelhança de nome. Histórico do cliente (`/api/clientes/:id/historico`), análise de recorrência/recompra e **possíveis duplicidades como sinais** (mesmo contato ou mesmo nome normalizado; nenhuma união automática) em `/api/clientes/analise` e na tela Atendimento. Ferramenta `ver_historico_cliente` (só Mensageiro, `clientes:ler`). Critério de “recorrente” é aritmético (2+ pedidos, ajustável por `?min=`).
- **D06:** configuração de WhatsApp, Instagram e E-mail (tom, horário, mensagens padrão, orientações) por proposta na Central (migração 0027, histórico imutável). Começa vazia; nada inventado. Ferramenta `ver_canais` (só Mensageiro). Nenhum envio automático.

## Referências técnicas (docs/REFERENCIAS_TECNICAS.md)
- **Implementado:** rastreio de lote ponta a ponta (insumo → produção → lote de produto → entrega), leitura.
- **Necessário (próximo):** exibir o rastreio no detalhe do lote.
- **Futuro:** limites de valor por ferramenta; classe de risco por proposta; alerta de variação de custo; validade de notas de memória.
- **Não incorporar:** código/dependências dos repositórios, NeMo como biblioteca, AGPL.

## D07 — Trocas, descontos e reembolsos (verificado e reforçado)
Fluxos existentes: devolução, cancelamento, estorno, reembolso (limitado ao excedente) e desconto como preço diferente (decisão individual). **Reforço:** reembolso não pode ser duplicado nem ultrapassar o excedente, inclusive com duas propostas pendentes (migração 0028 + guarda). Troca = devolução + novo pedido, sempre por proposta. Nenhuma execução direta. Detalhes e comparação de repositórios: `docs/APROVEITAMENTO_OPEN_SOURCE.md`.

## D10 + D15 — Configuração da empresa e motor financeiro
- **D10 (implementado):** `GET /api/empresa/configuracao` reúne por domínio: identificação, horários e comunicação (novos, migração 0029, versionados e com histórico imutável, só por proposta do Planner na Central), canais (D06), parâmetros financeiros Q7 (somente leitura, só `financeiro:ler`), regras aprovadas de estoque/produção (leitura) e Guardiões; roteiro inicial derivado de dados reais (nenhum valor padrão inventado). Tela em Configurações (só proprietária) + formulário "Configurar a empresa". Testes: `apps/api/test/empresa-d10.test.ts`, `Preferencias.test.tsx`.
- **D15 (conferido):** custo médio ponderado, reposição, custo histórico, rateio, imposto, taxa, margem de contribuição, lucro estimado, markup, preço de equilíbrio, cenários de margem, simulador de promoção e alerta de variação de custo já existem (`packages/domain/src/lucro.ts`, `precificacao.ts`). Nada reconstruído.
- **D15 (03/12/2026, integração Open-Source):** adicionados motor de receitas compostas, ponto de equilíbrio e ranking de rentabilidade (histórico). Detalhes e classificação A/B/C/D em `docs/D15_REPOSITORIOS_OPEN_SOURCE.md`. Sem validação final; telas e parâmetros pendentes.
- **D15 (06/12/2026, conclusão local):** (1) sub-receitas: migração aditiva 0038, formulário "Receita composta" em Informar, proposta do Precificador, ciclo bloqueado, rendimento em milésimos, custo propagado em cascata para receitas-pai e `custo.atualizado`; (2) ponto de equilíbrio em duas modalidades: HIPOTÉTICO por produto (em `/api/precificacao/lucro`) e EMPRESARIAL por mix (`POST /api/simulacoes/equilibrio-mix`, só leitura; mix do histórico de vendas ou cenário informado; despesas fixas contadas uma vez; sem mix/parâmetro = indisponível com motivos); (3) ranking de rentabilidade com filtro de período, quantidade, faturamento, custo histórico, margem de contribuição e variação do custo atual; (4) histórico de preços com preço por unidade-base calculado no servidor, variação por fornecedor/dimensão e aviso de unidades incompatíveis; (5) painel dos parâmetros Q7 (`parametros_situacao`: configurado/não configurado + link ao formulário; critério de rateio por despesa); (6) os Guardiões leem o mesmo cálculo por `ver_lucro_produtos`, sem nova permissão. **Limites:** valores Q7 seguem não configurados (decisão da proprietária); o formulário de receita ainda exige ≥1 insumo próprio; sem bateria final nem auditoria independente.
- **Pendências/decisões da proprietária:** valores dos parâmetros (valor da hora, taxas, imposto, despesas fixas, critério de rateio); apuração do lucro líquido do período; modalidade de referência do ponto de equilíbrio (já implementado por produto e por mix).

## D11 — Inventário físico guiado (implementado)
Abertura (retrato imutável do estoque; um aberto por vez), contagem por lote (recontagem = nova linha; zero é contagem válida; unidade convertida na mesma dimensão, sem conversão massa↔volume), apuração determinística **sem tolerâncias** (qualquer diferença é divergência), justificativa e evidência obrigatórias para divergência, lote não contado nunca vira zero, lote movimentado após a abertura exige recontagem, e cada divergência vira **proposta de movimento própria** (ajuste/perda/descarte) decidida na Central — o estoque só muda após aprovação. Ordem de contagem FEFO (vence primeiro). Migração 0030 (aditiva, imutável). Leitura: `/api/estoque/inventarios[/:id]`, ferramenta `ver_inventario` (só Produção), aba "Inventário" em Estoque, 3 formulários em Informar. Testes: `inventario-d11.test.ts`, `inventario.test.tsx`.
Pendência: tolerâncias (não aprovadas; não inventadas) e lotes de produto sem validade seguem o rótulo "sem validade informada".

## D05 + D06 — complementos (RFM, respostas rápidas)
- **D05:** o histórico individual aparece a partir da lista de clientes, com atendimentos registrados, pedidos vinculados e referência de recompra. Os dados de pedidos e seus links exigem a permissão de leitura de pedidos já existente; o painel não inclui valores ou texto livre do histórico.
- **D05:** RFM (recência, frequência, valor), ticket médio (centavos inteiros) e segmentos (melhores, novos, em risco, dormentes, regulares) por **tercil da própria base** (sem limites inventados; sem notas com menos de 3 clientes com pedido; valor só para quem tem `pedidos:valores`; "valor" = soma combinada dos pedidos, não faturamento). `apps/api/src/clientes/rfm.test.ts`.
- **D06:** respostas rápidas (migração 0031, por proposta; variáveis autorizadas: nome_cliente, nome_empresa, produto, data_entrega, horario_atendimento; qualquer outra é recusada), preparação determinística `/api/respostas-rapidas/:id/preparar` (variável sem dado fica visível, nunca vazia), ferramenta `ver_respostas_rapidas` (só Mensageiro), histórico de comunicação = atendimentos por cliente (já existente). **Nada é enviado.** A tela Atendimento permite preparar e revisar rascunhos de modelos ativos. Em Informar, é possível criar, alterar ou desativar modelos por proposta versionada na Central. Quando há pedido e cliente no rascunho, o vínculo registrado deve corresponder; nenhuma combinação é inferida.

## D08 — governança do atendimento (Mensageiro)
- **Feito:** `agentes/privacidade.ts` — tudo que vai ao modelo passa por mascaramento (CPF, cartão com verificação Luhn, e-mail e telefone parciais; nome e valores continuam) e por detector de "ordens escondidas" em dados de terceiros (aviso ao modelo + registro no rastro). Na resposta ao usuário, CPF/cartão também são ocultados. Já existiam e foram conferidos: consulta de clientes só no escopo `clientes` (Mensageiro), histórico por cliente, propostas estruturadas por esquema, IA nunca aprova (Central), nenhum acesso direto ao banco pelo modelo (só ferramentas por rotas com permissão). Testes: `agentes/privacidade.test.ts` + suítes de agentes (118 ok).
- **Limite honesto:** detector é por padrões (camada extra); a defesa real é "IA só propõe, proprietária aprova".

## D12 — pesquisa externa segura
- **Já existia:** Tavily DESLIGADO por padrão (3 chaves obrigatórias); filtro que recusa dado privado (e-mail, telefone, CPF/CNPJ, valores, identificadores, nomes de clientes/fornecedores, "meu faturamento"…); cota mensal atômica (800 de 1.000); sanitização (texto puro, https, 5 resultados); falha vira "indisponível".
- **Novo (migração 0033, aditiva):** normalização da consulta + **cache de 7 dias** (pergunta repetida não gasta crédito nem sai para a internet); **registro de fontes** imutável (consulta, endereço, domínio, título, data); resultados também passam pelo mascaramento e pelo alerta de "ordens escondidas" (D08) antes de chegar ao modelo. Testes: `pesquisa-tavily.test.ts` (37).
- **Pendente (decisão da proprietária):** ligar Tavily e quais Guardiões podem pesquisar — nada foi ligado nem autorizado.

## Retomada técnica — integrações e critérios pendentes

| Frente | Situação verificada | Evidência ou decisão ainda necessária |
|---|---|---|
| D01 / rastreio transversal | Consulta incorporada ao detalhe de lote | Produções consumidoras, lotes gerados e entregas lidos do servidor. Links de produção/pedido respeitam as permissões atuais e não exibem dados de cliente. |
| D09 | Ajuste de apresentação implementado | A campanha usa a unidade da meta; metas monetárias exibidas em reais sob `financeiro:ler`. Vínculo não implica atribuir vendas à campanha. |
| D11 | Recontagem corrigida | Nova contagem guarda saldo e versão do lote, sem reescrever a abertura. Guardas da Central impedem aplicar contagens ou decisões vencidas. Contagens legadas mantêm a referência de abertura. |
| D12 | Adaptador local reforçado, desativado | Limites inválidos não consomem crédito. A visita aos nomes cadastrados é limitada e bloqueia envio se não puder ser concluída. Ativação, segredo, alcance da retenção e Guardiões permitidos exigem decisões próprias. |
| D13 | Leitura autorizada confirmada | Histórico aprovado e complemento sob demanda permanecem separados. Nenhuma alteração de escopo. |
| D14 | Atalho de consulta implementado; fechamento histórico pendente | Progresso atual não integra a versão aprovada. Proprietária precisa decidir quais metas entram, qual data de corte e como tratar revisões. |
| D16 | Integridade e contraste verificados por testes | Planner e Conselho preservados. A biblioteca D03 pode validar caminhos de prévia, mas não instala arte oficial. Arquivos individuais, correspondência e hierarquia oficiais exigem material e aprovação. |

A preparação da bateria final é separada dos testes pontuais. Não executar a suíte integral antes de completar os recortes bloqueados; não acionar deploy, serviços reais ou migrações remotas.

## D13 + D14 — fechamentos: comparação e explicação
- **Feito:** `fechamentos/comparacao.ts` + `GET /api/fechamentos-comparar?base=&atual=` (só lê snapshots aprovados; diferença, variação %, sentido; dado ausente = "sem comparação", nunca zero; avisos de períodos de tamanho diferente, revisões do mesmo período e fechamento incompleto; grupos vendas/financeiro por permissão) e `ver_fechamentos` com `comparar_com` (Financeiro/Vendas/Planner; Produção negada). A IA só explica o que o servidor calculou. Tábula × fechamento já existia. Testes: `comparacao.test.ts`.
- **Pendente:** tela de comparação (hoje via conversa com Guardião); metas dentro do fechamento aprovado e data de corte dependem de decisão da proprietária (D14, já registrado).

## D09 — conferência de campanhas (concluído, local)
`conteudo/conferencia.ts` + `GET /api/campanhas/conferencia` (`conteudo:ler`): por campanha, sinais de meta ausente/inexistente/encerrada/fora do período, resultados não informados, conversões sem evidência; conversões somam só o informado (com evidência), nunca zero; `atribuicao_de_vendas: nao_calculada`. Tela: seção "Conferência das campanhas" em Conteúdo. Testes: `conferencia-d09.test.ts`, `conteudo.test.tsx`.

## D13/D14 — tela de comparação de fechamentos (concluída, local)
Em `/fechamentos` (perfis com `financeiro:ler`, com 2+ fechamentos): seção "Comparar dois fechamentos" — escolhe referência e comparado; tabela com valores, diferença, variação % e sentido; dado ausente = "Sem informação"; observações do servidor (períodos de tamanhos diferentes, revisões, incompleto). Nenhuma consulta antes de escolher os dois. Teste: `fechamentos.test.tsx`.

## D16 — situação nesta rodada
Sem redesenhar nem instalar arte: estilo único para filtros/seletores (`.grupo-filtros`: tokens, alvo de toque 44px, foco do tema, largura total em tela estreita), componentes novos (conferência, comparação, respostas rápidas, inventário) usam apenas componentes e tokens existentes. Arte oficial segue pendente de aprovação/arquivos (ver `AUDITORIA_ATIVOS_VISUAIS.md`). Revisão das integrações: `docs/REVISAO_INTEGRACOES_D01_D16.md`.

## Rodada final de desenvolvimento (03/12/2026)
- **D16:** universo medieval do Conselho aplicado a Conselho e Tábula (`UniversoConselho`), emblema do Planner, lugares reservados para emblema/brasão/Tábula Redonda (`ativos.json`, pasta `assets/brand/emblemas/`); nenhuma arte inventada. Teste: `conselho/universo.test.tsx`.
- **Guardiões:** `ver_conferencia_campanhas` (Conteúdo e Vendas); 37 ferramentas; sem ampliação de permissões.
- **Decisões e materiais pendentes:** `docs/DECISOES_PENDENTES_PROPRIETARIA.md` (D14, D15/Q7, D12, IA real, arte).

## D14 — metas no snapshot do fechamento (implementado, local)
Regras aprovadas em 03/12/2026 aplicadas: todas as metas do período (ativas, encerradas e canceladas, com a situação) entram em `snapshot.metas`; corte = último dia do período no fuso da empresa; exclusão por meta (`fora_do_fechamento`, migração 0034); sem resultado registrado = `null`; mudança posterior = nova revisão, snapshot anterior intacto; guarda de execução `fechamento_metas_identicas`. Tela: seção "Metas no corte do fechamento". Guardião de Vendas lê a seção `metas` (sem ampliar permissão). Testes: `fluxos-02c3.test.ts` (2), `fechamentos.test.tsx`.


## Estado atualizado das frentes D01–D16 em 05/12/2026

| Frente | Estado neste checkout | Evidência ou dependência |
|---|---|---|
| D01 · Conteúdo e produto | Aprimorada | Vínculo e sinal de disponibilidade usam fuso da empresa, saldo livre e a regra de liberação já aprovada. Capacidade e margem seguem as consultas permitidas aos especialistas. |
| D02 · Situações editoriais | Implementada localmente | Conversão preserva histórico. Programação e publicação são registros manuais. |
| D03 · Materiais | Implementada para catálogo | Busca, vínculo, versões e integridade. Arquivos oficiais dependem da proprietária. |
| D04 · Métricas | Aprimorada | Totais por filtro usam a base íntegra de registros vigentes. Só entram conversões com evidência. |
| D05 · Clientes e pedidos | Implementada localmente | Vínculo explícito, histórico, RFM e referências determinísticas de recompra. |
| D06 · Canais e respostas | Implementada localmente | Canais e modelos versionados, rascunho manual. Envio externo depende de autorização. |
| D07 · Troca, desconto e reembolso | Implementada no fluxo aprovado | Operações pela Central com proteção de excedente e duplicidade. |
| D08 · Governança | Aprimorada | Dados de ferramenta, histórico e pareceres tratados como dados. Rastro novo sem argumentos brutos. |
| D09 · Campanhas e metas | Aprimorada | Conferência agrega todos os registros das campanhas retornadas. Mantém desconhecidos e ausência de atribuição automática. |
| D10 · Configuração | Implementada localmente | Identificação, comunicação e horários por versão. Fontes aprovadas consultáveis dentro do escopo. |
| D11 · Inventário | Implementada localmente | Contagem, recontagem e ajuste por proposta. Tolerâncias dependem da proprietária. |
| D12 · Pesquisa externa | Desligada | Código local de guarda, cota, cache e fontes. Ativação e Guardiões permitidos dependem de autorização. |
| D13 · Fechamentos | Implementada localmente | Histórico, comparação e projeções do complemento operacional. Inclusão dos dados operacionais no snapshot depende de decisão. |
| D14 · Metas no fechamento | Aprimorada | Guarda por metas e resultados do período, com corte local, revisão imutável e período com metas mesmo sem fato financeiro. |
| D15 · Precificação e lucro | Aprimorada em recorte independente | Histórico por fornecedor, variação unitária comparável e ranking que identifica entregas legadas sem custo. Sub-receitas, equilíbrio por produto e por mix, ranking e painel Q7 implementados localmente. Dependem da proprietária: valores dos parâmetros, modalidade de referência do equilíbrio e a decisão sobre receita 100% composta. |
| D16 · Identidade | Parcial | Identidade existente e sete Guardiões preservados. Arquivos finais oficiais dependem da proprietária. |

G01–G11 são acompanhadas na [matriz de capacidades dos Guardiões](MATRIZ_CAPACIDADES_GUARDIOES.md). As mudanças locais não alteram os critérios de aceite final das frentes.

## M01–M14 — Meta/redes sociais e atendimento (06/12/2026, conclusão local)
| Item | Situação |
|---|---|
| M01 Conectores Instagram/Facebook/WhatsApp | Implementado em modo simulado (adaptador simulado + cliente Graph escrito, nunca instanciado; modo real recusado pela configuração). |
| M02 Calendário editorial no Planner | Implementado (FullCalendar gratuito: mês, semana, dia). |
| M03 Caixa unificada | Implementada (redes + atendimento, busca FTS5). |
| M04 Agendamento/publicação/reconciliação | Implementado: migração 0039, versão aprovada imutável, uma só tentativa, incerto → consulta somente leitura → intervenção da proprietária. |
| M05 Biblioteca de mídias | Integrada por hash da mídia aprovada (troca bloqueia a publicação). |
| M06 Copy estruturada | Implementada determinística (sem inventar preço/promoção); provedor de IA simulado. |
| M07 Estrategista | Parcial: lê painel social e sugestões (`ver_social`) e a conferência de campanhas existente; sem nova permissão. |
| M08 Métricas | Coleta preparada; só origem real entra nos totais; sem atribuição de vendas. |
| M09/M10 Automações | Sugestões diárias via fila D1 + Cron (migração 0040); sem envio. |
| M10 Tendências | Controles Tavily existentes; indisponível, nunca chama. |
| M11 Guardiões | Ferramenta `ver_social` (escopo conteudo); permissões preservadas. |
| M12 FTS5 no atendimento | Implementado (migração 0039). |
| Pendências técnicas | Prompts <9.000 caracteres (concluído); timeout gpt-oss (causa: um banco por chamada; corrigido); receita composta (registrada para decisão). |
| Falta | Bateria completa e auditoria independente; ativação real depende de autorização específica. Sem tela web própria para sugestões/copy (rotas prontas). |


## Incorporação de código aberto (06/12/2026)
| Frente | Situação |
|---|---|
| Marketing Skills → Guardiões | Implementada: 12 especialidades em pt-BR, ferramenta `consultar_metodo` (Feiticeiro/Estrategista/Mensageiro), sem novos agentes, até 3 cartões por consulta. |
| Meta Tools → Instagram/Facebook | Cliente Graph completo testado com `fetch` falso: imagem, carrossel, story, reels, vídeo, métricas, comentários, mensagens, contas, confirmação e reconciliação. Não instanciado em produção. Faltam: registrar o formato na Central (hoje só imagem) e confirmar contratos na documentação oficial. |
| WhatsApp SDK → Mensageiro | Assinatura de webhook, janela de 24 h, consentimento (parar), atendimento humano, entrega e custos informados (migração 0041, rota simulada assinada). Faltam: rota pública do webhook, cadastro de modelos aprovados, envio real. |
| aws4fetch → R2 | URLs temporárias assinadas (envio com hash validado; leitura só de ativo aprovado). Sem bucket criado nem cobrança. |
| react-dropzone → mídias | Seleção múltipla com validação, prévia e conferência de hash na Biblioteca e no calendário. Envio ao R2 pela interface pendente (depende de ativação). |
Licenças e origens: `docs/LICENCAS_TERCEIROS.md`.

## Incorporação definitiva R01–R09 (06/12/2026)
| Frente | Situação |
|---|---|
| R01 Marketing Skills | 13 cartões por especialidade (incl. marketing de produto), consulta sob demanda `consultar_metodo` (Feiticeiro, Estrategista, Mensageiro, Sábio), até 3 cartões, prompts <9.000. |
| R02 Meta Tools | Cliente Graph completo; validade de tokens (válido / expirando / expirado), escopos faltantes/proibidos (sem `ads_*`); sem MCP e sem anúncios pagos. Contratos não confirmados na documentação oficial (acesso bloqueado aqui). |
| R02 WhatsApp | Envio simulado com consentimento, janela de 24 h, modelos tarifados bloqueados sem autorização, histórico e atendimento humano; tela da conversa. |
| R03 Mídias | Validação no servidor (bytes, tamanho, SHA-256), binding R2 privado, confirmação e URL temporária; interface com validação nos dois lados. |
| R04/R08 Inteligência comercial | Determinística (SQL + TS): co-ocorrência, combos, venda cruzada, upsell, recompra/retenção, ritmo × meta, estoque × margem, campanhas como correlação. `GET /api/comercial/inteligencia` + tela `/comercial`. |
| R05 Recharts 3.11.3 | Gráficos só com números do servidor, tabela equivalente acessível; testes axe. |
| R06 Pragmatic DnD 4.0.0 | Quadro de publicações no Planner; soltar só prepara a proposta (Central); botão equivalente para teclado. |
| R07 Automação | Fila D1 + Cron com lease, idempotência e reconciliação já existentes; novo histórico `GET /api/automacao/historico` (sem payload nem texto de erro, aponta execuções interrompidas). Sem retry cego de publicação/mensagem. |
| F01 Copywriting | Estúdio `/copy` + `POST /api/social/copy/estudio` (determinístico: legenda, Reels, Stories, carrossel, venda, WhatsApp, objeção; AIDA/PAS/BAB/FAB; variar/revisar); preço só se informado e permitido; rascunho segue para a Central. |
| F02 Publicação | Formatos imagem/carrossel/Reels/Story/vídeo; mídias com SHA-256 na versão aprovada (migração 0043); prévia por formato; fila/Cron e modo simulado preservados. |
| F03 Mídias | Filtro por campanha/produto (via vínculo com conteúdo), seleção e ordem das mídias, recorte REAL 1:1/4:5/9:16 com `react-image-crop` + Canvas (gera arquivo novo; o original não muda; o novo segue SHA-256 → servidor → Central), ampliação/carrossel de imagens e vídeos com `yet-another-react-lightbox`, upload com `guardar` (R2 só se ativado), prévia por URL temporária, cadastro a partir do arquivo conferido (SHA-256), histórico e vínculo com conteúdo/campanha/publicação. |
| F04 WhatsApp | Caixa unificada, consentimento, janela de 24 h, tarifadas bloqueadas, histórico e atendimento humano (R-B) + webhook PÚBLICO isolado em `/webhooks/whatsapp` (`social/webhook-publico.ts`): desligado por padrão (404), HMAC sobre o corpo original, empresa/conta fixas por ambiente, limite de corpo, sem duplicidade; nenhuma exceção de autenticação/CSRF em `/api/*`. **Ativação exige autorização específica.** |
| F05 Comercial e metas | Inteligência + origem verificável do pedido (cupom/referência/link rastreado, migração 0044): venda só é atribuída à campanha com evidência; coincidência de datas segue como correlação. Contrato de leitura do Estrategista: `docs/CONTRATO_LEITURA_COMERCIAL.md`; ferramenta `ver_inteligencia_comercial` **aprovada em 08/12/2026** e incluída no catálogo (40 ferramentas), só para o Estrategista. |
| F06 Automações | Histórico de execuções e tarefas interrompidas visível no Planner (perfil com `auditoria:ler`); recuperação automática pelo Cron (lease). **Rotinas recorrentes** (tarefa/lembrete; migração 0045; entrada `rotina` pela Central; `GET /api/rotinas`): frequência diária, semanal, mensal e personalizada, intervalo, dias, início, encerramento e antecedência são SEMPRE informados pela proprietária (sem padrão de negócio); ocorrências calculadas pelo servidor com `rrule` 2.8.0 (`planner/rotinas.ts`), alertas gerados pelo Cron dentro de `gerarAlertas` (migração 0046, idempotentes, com histórico; sem segundo motor), conclusão com evidência, dispensa com motivo, pausa/retomada/encerramento. Pendente: sugestões automáticas por limiar (cliente sem resposta, recompra, meta perto do prazo, conteúdo sem data) — dependem de limiares que a proprietária ainda não definiu. |
| Falta | F03 concluída até onde o ambiente simulado permite (envio real ao R2 depende de ativação); F06: sugestões por limiar dependem de definição da proprietária; F07: varredura de lacunas (botões sem ação, rotas sem tela) não concluída; ferramenta de Guardião para inteligência comercial (decisão); bateria completa e auditoria independente. |

| F07 Lacunas | Fechadas (08/12/2026): histórico de atividades (`/api/auditoria`, `auditoria:ler`, só campos estruturais) no Planner; detalhe da entrega (`/api/entregas/:id`) no pedido, com evidência só para quem vê texto livre e valores/faturamento só para quem vê valores; resumo do WhatsApp no Atendimento; limites das sugestões automáticas configuráveis pela Central (inativas sem configuração); varredura rota×tela concluída (sobram só rotas internas/escrita sem tela própria: `/api/tarefas`, `/api/saude`, rotas de decisão da Central e da Tábula). `ver_rotinas` preparada fora do catálogo. Dependem da proprietária: receita 100% composta, ativação R2/webhook, Q7. Pendências técnicas: recorte real de imagens a validar em navegador; falha preexistente `ver_fechamentos` do teste B03 era defeito do teste (corrigido). |

## D16 — front-end incorporado (status)
| Item | Situação | Evidência |
|---|---|---|
| D16.1 tokens, fontes, ativos | feito | commits e360802, f8c1ca5; testes de tokens/ativos |
| D16.2/3 casca, menu, telas | feito (varredura 25 rotas × 6 larguras sem rolagem horizontal) | script de varredura, capturas |
| D16.4 Salão, sala 3 colunas, carta | feito | `carta-guardiao.test.tsx`, teste de deriva da API |
| D16.5 Tábula | feito | `cena-tabula.test.tsx` |
| D16.7/8 polimento, auditoria independente | parcial; auditoria pelo Codex | — |

## Atualização 09/12/2026 (rodada final)
| Item | Situação |
|---|---|
| D16 responsividade/contraste | feito: axe WCAG A/AA sem violações; sem rolagem horizontal (320–1366 px nas rotas principais) |
| Ateliê dos Encantos | feito (editor + exportação); pendente: envio à Central/agendamento e modelos salvos |
| Caderneta | leitura, extrato, vencidos, Pix/QR e prévia de lembretes; pendente: escritas (venda na caderneta, vencimento por cliente, chave Pix persistida) via Central |
| Lembretes WhatsApp | prévia pronta; envio desativado (credenciais Meta e fila de enviados pendentes) |
| Marketing (versão exata, lote, métricas) | pendente de aprovação vinculada à versão; base existente (Social, Copy, FullCalendar) preservada |
| Tábula: aprovar na reunião | pendente |
| Publicação Cloudflare | bloqueada: falta `CLOUDFLARE_API_TOKEN` (ver `ENTREGA_ACESSO_PROPRIETARIA.md`) |
