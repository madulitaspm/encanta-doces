# Estabilização e preparação da primeira versão funcional (2026-11-30)

Branch `claude/estabilizacao-primeira-versao`, a partir de `8fbf6cd` (Fase 03E). **Sem merge, deploy, serviço contratado, IA real, dado real ou ampliação de permissões.** Nenhum controle é registrado aqui como **auditado**: a aprovação independente é do ChatGPT. "Implementado" significa que existe no código desta branch; "testado" significa que há teste automatizado e/ou evidência reproduzível com dados fictícios.

## 1. Decisões recebidas da proprietária (esta etapa)

- **C1:** preservar o acesso aos custos **estritamente necessários à ficha técnica de Produção**, sem liberar informação financeira indevida. A exceção é **específica por operação** (`ficha_tecnica`), não uma autorização genérica para outros guardiões ou escopos.
- **Atendimento:** restrições atuais mantidas temporariamente.
- **C10:** permanece bloqueado. **Leitura de terceiros:** permanece bloqueada até aprovação independente. **Portões de segurança** fechados para dados reais. **IA real:** desativada.
- **Fase 03F:** não está definida nos documentos originais do projeto (`ROADMAP.md` só prevê a Fase 03 — Planner, Conselho, Central única — e a Fase 04 — texto com IA simulada). O nome "03F" apareceu apenas no relatório da 03E como "próxima fase". Fica **adiada para depois da primeira versão funcional**; nada dela foi implementado.

## 2. Auditoria 018: correções

| Item | O que foi feito | Evidência |
|---|---|---|
| **A018-01** valores e procedência | Cada chave textual tem **classe** (identificador, código, data, cadastro, sistema, estruturado) e o **valor** é conferido contra a forma da classe; fora da forma, o campo é descartado. Números têm classificação por chave **e por perfil** (telefone, CPF, valores de pedido e custos só passam onde a regra permite; chave numérica desconhecida é descartada). `proximo_cursor` passou a ser classificado (a nova regra o descartava para perfis restritos). | `estabilizacao-a018-01.test.ts` (33), `auditoria-017.test.ts`, `protecao-n4n6.test.ts`; Worker real: colunas novas de texto, número e preço não chegam a Produção/Atendimento (`resultado-a018-real.json`). **Limite:** a forma do valor **não prova a procedência** do dado (ver 6.2). |
| **A018-02** vínculo sala × guardião × mensagem × entrada × proposta | Migração aditiva **0014**: uma entrada só pode estar ligada a **uma** mensagem; a mensagem só pode ser da autora/autor da conversa; a entrada ligada só pode ser da mesma autora/autor. A entrada de conversa só segue o fluxo se o **tipo for compatível com a sala** (`SALA_INCOMPATIVEL`, sem proposta). Planner aceita todos os tipos. | `estabilizacao-conversas.test.ts`, `migracoes-estabilizacao.test.ts`; Worker real (`resultado-a018-real.json`): receita na sala Financeiro falha sem propor nada; gatilho do banco recusa mensagem de outra pessoa. |
| **A018-03** concorrência e idempotência | A mensagem e a entrada nascem **na mesma transação** (sem entrada órfã se a gravação falhar); reenvio com a mesma chave devolve a mesma mensagem; conflito de concorrência é repetido; entrada gravada por interrupção antiga é **religada** ao reenviar; mesma chave com outro texto → 409. | 6 envios simultâneos → 1 mensagem e 1 entrada (teste e Worker real, 8 envios); falha simulada de gravação não deixa entrada nem tarefa. |
| **A018-04** histórico paginado | `GET /api/conversas/:id` devolve as mensagens **mais recentes** (padrão 50, máximo 100) em ordem cronológica, com `total_mensagens` e `proximo_cursor` (ordem estável `criado_em`, `id`). Antes, só as 200 mais antigas eram acessíveis. Interface: **"Carregar mensagens anteriores"**, sem repetir nem apagar o que já está na tela. | testes de servidor e de interface; Worker real: 13 mensagens reconstruídas por páginas de 5. |
| **A018-05** acesso a custos da ficha técnica | **C1 estrito** para todos os guardiões com contexto de perfil. Única exceção cadastrada em `EXCECOES_DE_OPERACAO`: perfil Produção + guardião Precificação + operação `ficha_tecnica` + escopo `custos`, limitada a duas leituras (`precoMaisRecente` e `parametrosDaFicha`, só o valor da hora). Não libera histórico de preços, taxa/tarifa de venda, financeiro, cardápio, outros guardiões nem outros perfis. | `estabilizacao-c1.test.ts` (9); Worker real: receita enviada por Produção calcula a ficha e propõe `ficha_tecnica.salvar` sem `ESCOPO_NEGADO`. |

**Efeito colateral de C1 estrito (decisão pendente):** na receita de Produção, a Precificação **não resolve o produto** do cardápio (escopo `cardapio` não faz parte da exceção). O produto fica **sem vínculo** e a proprietária confirma na Central. Uma segunda exceção (`resolver_produto`) **não foi criada**, pois ampliaria o acesso além do autorizado.

## 3. Situação individual dos controles C1–C11

| Controle | Implementado | Testado | Pendente / ressalvas |
|---|---|---|---|
| **C1** interseção guardião × perfil | Sim, **estrito para todos os guardiões**, com a única exceção por operação acima | Sim (tabela, negações por guardião/perfil/escopo, fluxo real) | Confirmação independente da exceção; decisão sobre `resolver_produto` |
| **C2** remoção de campos protegidos no contexto do guardião | Sim | Sim | Propostas de Produção carregam `antes` sem texto livre N6 |
| **C3** projeção nas rotas, inventário, falha fechada | Sim, agora com valor/forma e números (A018-01) | Sim, incluindo Worker real | Procedência dos dados (6.2); reprodução independente (C8/V5) |
| **C4** ocultação nas telas de Produção | Sim | Sim | **Portão fechado** (`PROTECAO_N4_NO_SERVIDOR = false`) |
| **C5** conversas por autoria, 404 uniforme, no-store | Sim, com vínculo/atomicidade/paginação (A018-02/03/04) | Sim | Anexos (D7) seguem negados |
| **C6** trilha de leitura imutável gravada antes da entrega | Sim | **Só em ambiente de teste isolado** (`APP_ENV=test`) | **Portão de leitura de terceiros FECHADO**: a trilha nunca é exercida em uso real |
| **C7** bloqueio de entradas de terceiros | Sim (inclusive para a proprietária) | Sim | Reabrir só após aprovação de C6 |
| **C8** pacote de verificação V1–V5 | Pacote atualizado e reproduzível (o `REPRODUZIR-C8.md` citado antes nunca existiu; usar `docs/PACOTE_AUDITORIA_INDEPENDENTE.md` §2) | Sim | **V5 (reprodução) é do auditor** |
| **C9** isolamento no front-end | Sim | Sim (storage vazio, 3 larguras) | Outros navegadores e leitor de tela |
| **C10** exceção de nome/contato de cliente | **Não — bloqueado por decisão** | — | Permanece bloqueado |
| **C11** Atendimento/Marketing negados nas salas | Sim (RBAC não ampliado) | Sim | Atendimento segue restrito temporariamente |

Nenhum controle está marcado como auditado ou concluído.

## 4. Revisão consolidada das fases 00–03E

| Área | Situação | Evidência desta etapa |
|---|---|---|
| Fluxos completos | Entrada → Central → decisão → execução funcionam de ponta a ponta nas rotas reais (compra, produção, pedido, recebimento, entrega, devolução, compromissos). **Pela interface, só alguns tipos têm formulário** (ver 5). | `semear.mjs` percorre o fluxo pelas rotas reais; jornada no Chromium |
| Segurança e isolamento | Isolamento por empresa e por perfil com testes; proteção N4/N6 no servidor; portões do front-end fechados | 33 verificações de isolamento + 23 de A018 no Worker real |
| Consistência financeira e de estoque | Invariantes por gatilho e por conferência (`ambiente.mjs verificar`: saldo do lote = soma dos movimentos, reserva, parcelas, conversas) | 11 conferências OK no banco de exemplo e após restauração |
| Aprovações e execução | Aprovar ≠ executar; lote; versões; dependências | testes e jornada (aprovação de proposta e execução concluída na tela) |
| Persistência e recuperação de falhas | Fila com lease e retomada; atomicidade de mensagem+entrada | testes de spike e de A018-03 |
| Migrações | 14 migrações aplicam do zero (105 instruções) e a 0014 foi aplicada sobre uma base 0013 com dados; 0013 e 0014 são **aditivas** (teste proíbe `DROP`, `DELETE`, `UPDATE` e `ALTER ... DROP/RENAME`) | `migracoes-estabilizacao.test.ts`; aplicação real sobre D1 local existente |
| Backup e restauração | **Ensaiados localmente** (cópia consistente do SQLite, restauração, verificação). **Não testados no D1 remoto** | `ambiente.mjs backup/restaurar/verificar` |
| Responsividade e acessibilidade | 11 telas em celular (390), tablet (820) e computador (1280): sem rolagem horizontal, axe (WCAG 2.2 AA + boas práticas) e alvos ≥ 24 px verificados | `resultado-jornada.json` |
| Navegação | Menu, rotas com parâmetro, foco e voltar testados | testes web existentes + jornada |
| Autenticação para uso real | **Inexistente**: só identidade DEV por cabeçalho; fora de ambiente local a API responde 503 | `config.ts` |

## 5. Impedimentos de publicação (bloqueiam uso real)

1. **Autenticação de produção inexistente** (decisão e implementação pendentes).
2. **Aprovação independente** das fases 03A–03E e desta estabilização (Auditorias 018 em diante) e **reprodução do C8/V5**.
3. **Portões fechados** (`PROTECAO_N4_NO_SERVIDOR`, leitura de terceiros, C6/C7 reais, C10) — abertura só com aprovação independente.
4. **D1 remoto** não criado nem testado; **T-15** (backup/restauração) não testado no remoto; migrações só aplicadas localmente.
5. **IA real bloqueada** (P1 da Auditoria 004: reconciliação após expiração e persistência de violações de limite).
6. **Q7** decidida em 02/12/2026 (política de custo; ver DECISIONS.md) — seguem pendentes os valores dos parâmetros e a apuração do lucro líquido do período; parâmetros provisórios (arredondamento, antecedências, oferta no dia da validade).
7. **Formulários ausentes** para pedido, compra, produção realizada, entrega, devolução, recebimento e pagamento: sem IA real, esses registros só entram hoje por entrada estruturada via API (no ambiente de teste, pelo roteiro de exemplo). **Decisão da proprietária necessária** para desenhar esses formulários antes do uso real.
8. **Ativos visuais originais** (mascotes, logos, tipografia final) não estão no repositório; a interface usa molduras reservadas, nunca imagens genéricas.
9. Dados reais: **não** foram feitas análise de privacidade (LGPD), política de retenção nem plano de resposta a incidentes.
10. Publicação: sem pipeline de deploy, sem observabilidade/registro operacional e sem política de migração em produção (por instrução, nada disso foi tocado).

## 6. Melhorias adiáveis e limites conhecidos

1. Atendimento sem acesso a **Informar**; Marketing sem telas (permanece restrito por decisão).
2. **Procedência de dados (A018-01):** a validação confere nome, forma e perfil — não consegue provar que um valor com a forma de um identificador é de fato um identificador. Colunas **novas** só chegam a perfis restritos se alguém as classificar.
3. **Histórico de preços de insumo:** `GET /api/memoria/insumos/:id` devolve `historico_precos` a Produção (já era assim desde a 02A, tem a regra D5 de custo visível). A decisão C1 trata de **leituras dos guardiões**; **se a rota deve continuar entregando o histórico a Produção é uma decisão pendente**. Nada foi alterado.
4. A trilha de leitura (C6) é testada, mas inativa em uso real enquanto a leitura de terceiros estiver fechada.
5. Outros navegadores, leitor de tela real e ampliação de texto não foram exercitados.
6. A IA é simulada: só o texto de teste conhecido é interpretado.
7. Verificar a conclusão do backfill de assinaturas pré-0005 antes de dados reais (ressalva da 010).
8. Fase 03F (indefinida) e Fase 04 em diante.

## 7. Ambiente de teste da proprietária

Ver `docs/TESTES_PROPRIETARIA.md` (roteiro em português e instruções para computador, celular e tablet **sem deploy**). Dados fictícios, IA simulada, banco local em `.teste-proprietaria/` (fora do Git).

**Por que a interface roda no servidor de desenvolvimento do Vite:** a identidade de teste e o seletor de perfil **só existem fora do build de produção**, por desenho (verificado por teste sobre o build real). O ambiente de teste respeita isso: a API fica só no próprio computador e **apenas a interface** é aberta à rede, protegida por um **código de acesso** (cookie `HttpOnly`) exigido em **toda** requisição à API (o cabeçalho `Host` é controlado por quem chama, então não isenta ninguém). Isto **não** é autenticação de produção.
