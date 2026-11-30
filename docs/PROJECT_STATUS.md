# Estado do projeto
Fase 00 — fundação documental. Repositório privado criado e acesso verificado. Estes arquivos são uma consolidação inicial das decisões da conversa, não transcrição integral do Documento Mestre de 67 páginas. PDF compactado presente em docs/Documento_Mestre_Encanta_Doces_compressed.pdf; integridade visual e equivalência ao original ainda pendentes. O PDF original anexado no chat tem 67 páginas. Documento Mestre estruturado em docs/documento_mestre.json e schema em docs/documento_mestre.schema.json, ambos enviados e conferidos por leitura após gravação. Ainda é necessário reconciliar os requisitos antes de desenvolver. Nenhuma aplicação, banco, agente ou automação implantados. Próxima etapa: análise do Claude Code em modo planejamento, seguida de auditoria e aprovação humana.

Identidade visual: BRAND_GUIDELINES.md, VISUAL_IDENTITY.json e DESIGN_SYSTEM.md adicionados e conferidos. Paleta comercial documentada conforme prancha enviada. Ativos binários, hierarquia definitiva de logos, tipografia e protótipos ainda pendentes. Nenhuma interface implementada.

## Fase 01 — fundação determinística (2026-11-26) — aguardando auditoria
Branch `claude/brave-dirac-0h6yka`. Sem merge na main, sem deploy, sem recursos remotos, sem serviços pagos, sem API de IA real.

**Entregue:**
- monorepo e CI;
- spike do D1 **local** (rollback, guarda de versão e de existência, concorrência, idempotência, fila com lease e retomada);
- domínio determinístico (custos, preço, rendimento, estoque, lotes, validade, prazos em três domínios, ocorrências);
- configuração dos sete guardiões com regras literais;
- IA simulada e controle de consumo;
- autorização e validação de ambiente fail-closed;
- documentação e rastreabilidade (docs/RASTREABILIDADE.md, docs/adr/).

**Equivalência PDF × JSON:** textual verificada nas 67 páginas; visual **pendente** (ver AUDIT.md).

**Limitações conhecidas:**
- D1 validado só localmente (workerd via Miniflare e `wrangler dev`); o comportamento remoto não foi testado.
- Autenticação de produção inexistente: fora de development/test a API responde 503.
- Parâmetros provisórios (arredondamento, antecedências, oferta no dia da validade) aguardam a proprietária.
- Nenhuma interface de negócio, nenhuma tabela de negócio, nenhum fluxo completo (Fase 02+).
- Backup e restauração (T-15) não testados.
- CI no GitHub Actions: a 1ª execução (commit `39ebbf1`) falhou por lockfile desatualizado; corrigido na Auditoria 003. O resultado no GitHub precisa ser conferido após o push.
- Ativos visuais originais ainda não estão no repositório; a proprietária possui os arquivos.

## Atualização — Auditoria 004 (2026-11-26)
**Fase 01: fundação local aprovada com ressalvas; aguardando autorização de merge.** Esta atualização prevalece sobre os estados anteriores de auditoria e CI pendente.
- Commit de código auditado: `3e99c33f0c96a6d1b3313aaf6a22593ea20bbbdb`. CI #2 [aprovado](https://github.com/madulitaspm/encanta-doces/actions/runs/45859565585), duração 1min10s, confirmado na interface autenticada do GitHub. 177 testes locais e cobertura 99,47% linhas / 95,49% ramos relatados pelo Claude; não reproduzidos pelo auditor.
- Correções da Auditoria 003 verificadas por inspeção seletiva e diff; sete guardiões, regras, Documento Mestre, spike e rastreabilidade preservados.
- IA real permanece bloqueada. Reconciliação após expiração e persistência de violações de limite após interrupção são bloqueios da futura ativação real (ver AUDIT.md).
- D1 remoto, backup/restauração, autenticação de produção e equivalência visual continuam pendentes. Nenhuma interface de negócio ou agente operacional completo foi entregue. Imagens originais estão com a proprietária.
- Próxima etapa: autorização para merge na main; Q10 deve ser decidido antes de iniciar Fase 02 (memória/receitas). Sem autorização de merge, deploy, recurso remoto ou contratação nesta atualização.

## Atualização — merge da Fase 01 e aprovação Q10 (2026-11-26)
Fase 01 integrada à main por PR #1, merge 7600814c4dc9afe06a72e98cff57502a32fd2624, confirmado após operação. CI #4 aprovado: https://github.com/madulitaspm/encanta-doces/actions/runs/45860981108. Os seis princípios da Central foram aprovados pela proprietária; Q10 e Q11 resolvidas. Documentação APPROVAL_CENTER.md e PHASE_02_PLAN.md criada. Próxima etapa: revisão técnica do recorte 02A em modo planejamento, antes da autorização de código. Esta atualização substitui estados anteriores de merge/Q10 pendentes. Nenhuma implantação, IA real, D1 remoto ou contratação autorizada; pendências da Auditoria 004 permanecem.

## Atualização — Auditoria 005 (2026-11-26)
Planejamento 02A revisado com condicionantes. Proprietária aprovou recálculo automático de fichas, preços com aprovação individual, sem expiração padrão (revalidar) e nova branch. Decisões/condicionantes registradas em DECISIONS.md, APPROVAL_CENTER.md, AUDIT.md e PHASE_02_PLAN.md. Próxima etapa: Claude recebe autorização restrita de implementação 02A em branch nova; nenhum código 02A implementado nesta atualização. Sem merge automático, deploy, dados reais, D1 remoto, IA real ou contratação. Q7/Q9, autenticação produtiva, T-15 e bloqueios da Auditoria 004 permanecem.

## Fase 02A — implementação local (2026-11-26) — aguardando auditoria
Branch `claude/fase-02a-memoria-receitas`, criada a partir da main `8bfb6ae`; a branch anterior foi preservada. Sem merge, deploy, recursos remotos, gastos ou IA real.

**Entregue:**
- memória empresarial compartilhada, isolada por empresa;
- insumos, embalagens e aliases;
- histórico de custos;
- parâmetros de custo provisórios;
- produtos e preço com decisão individual;
- receitas versionadas e imutáveis;
- fichas técnicas derivadas com recálculo automático;
- núcleo da Central (Q10) com lote, correção, cascata, retomada e revalidação;
- Produção, Precificação e Planner integrados; os outros quatro guardiões preservados e roteados.

**Testes:** 233 locais (177 anteriores + 56 novos). Detalhes em ADR 0006 e RASTREABILIDADE.md.

**Pendências:** Q7 (fichas ficam no máximo provisórias), Q9, D1 remoto, T-15, autenticação de produção, IA real (P1 da Auditoria 004), interface (Fase 03), 02B/02C.

## Atualização — Auditoria 007 (2026-11-26)
02A aprovada com ressalvas para desenvolvimento local; proprietária autorizou integração à main condicionada à conferência final do CI. Código auditado 413c6d3b4a433a13f3ef483c3c74e0425612a39f; CI #7 aprovado (https://github.com/madulitaspm/encanta-doces/actions/runs/45879362452). 247 testes e cobertura 98,07% linhas/90,25% ramos relatados pelo Claude; CI confirmado independentemente, testes não reproduzidos pelo auditor. Três guardiões integrados aos serviços 02A (Produção, Precificação, Planner); demais quatro configurados, sem IA real; regras preservadas. Ressalvas da Auditoria 007: lease até 60 s, assinaturas pré-0005 a tratar antes de dados reais, acompanhamento de execução multietapas e retomada. Q7/Q9, D1 remoto, backup/T-15, autenticação de produção e bloqueios de IA real permanecem. Próximo gate após merge: planejamento 02B, sem início automático de implementação. Consultar AUDIT.md e o PR de integração para confirmação do merge.

## Atualização — merge 02A e Auditoria 008 (2026-11-26)
Fase 02A integrada à main por PR #2, commit 677ae7e91d148f71f1a2506158a2184aa632fdaa, verificado após merge. CI final aprovado https://github.com/madulitaspm/encanta-doces/actions/runs/45888606862. Dez commits integrados, 54 arquivos. Auditoria 008 aprovou o planejamento 02B com condicionantes; proprietária aprovou `propor_compra` (Financeiro), `propor_fornecedor` (Produção e Precificação) e política conservadora de validade alimentar. Próxima etapa: implementação local 02B pelo Claude, em nova branch, conforme AUDIT.md e PHASE_02_PLAN.md; ainda não implementada pelo auditor. Preservar os sete guardiões, as 81 regras, 247 testes e decisões anteriores. A exceção autorizada ao catálogo não autoriza novas leituras ou escrita direta. Tratar backfill de assinaturas antigas nesta fase; manter demais ressalvas da Auditoria 007. Sem merge automático, produção, dados reais, D1 remoto, IA real ou gastos.

## Fase 02B — implementação local (2026-11-26) — aguardando Auditoria 009
Branch `claude/fase-02b-compras-estoque`, criada a partir da main `870a5e8`. Sem merge, deploy, recursos remotos, gastos ou IA real.

**Entregue:** fornecedores mínimos; compras como documento (identidade forte/fraca, idempotência presa ao conteúdo, pagamento não confirmado); lotes e movimentos derivados com guardas; perdas, descartes, ajustes e estornos com evidência; reservas; produção planejada e realizada com consumo real e rastreabilidade; validade conservadora, conservação e alergênicos; alertas de validade e estoque mínimo; backfill das assinaturas pré-0005; rotas de leitura; `propor_compra` e `propor_fornecedor`.

**Testes:** 289 locais (247 anteriores preservados + 42 novos). Detalhes em ADR 0007 e RASTREABILIDADE.md.

**Pendências:** Q7, Q9, antecedências de alerta provisórias, 02C, interface, D1 remoto, T-15, autenticação de produção, IA real (P1 da Auditoria 004).

## Auditoria 009 — correções pontuais (2026-11-26) — aguardando Auditoria 010
Correções de dimensão, versão esperada do lote, alertas recorrentes e "não aplicável" aplicadas na mesma branch, com migração aditiva 0007. Testes: 309 (289 preservados + 20 novos). Sem merge, deploy, IA real ou 02C.

## Atualização — Auditoria 010 (2026-11-26)
Fase 02B aprovada com ressalvas para desenvolvimento local; proprietária autorizou integração à main condicionada ao CI final. Código auditado 7dc79b76258d92a3eebc3c35667b6c9fee6dbc5a, CI #13 confirmado https://github.com/madulitaspm/encanta-doces/actions/runs/45907822994. 309 testes e cobertura 97,38% linhas/88,45% ramos relatados pelo Claude; CI verificado independentemente, testes não reproduzidos pelo auditor. Quatro guardiões integrados aos serviços (Produção, Precificação, Financeiro e Planner); sete preservados com 81 regras e duas novas ferramentas autorizadas na Auditoria 008. Ressalvas registradas em AUDIT.md: proposta obsoleta pendente após 409, alertas provisórios, não aplicável restrito a embalagem e conservação não aplicável a validar antes de dados reais, cobertura complementar, T-09 venda na 02C, lease e retomada. Backfill pré-0005 implementado; verificar conclusão antes de dados reais. Q7/Q9, D1 remoto, T-15, autenticação produtiva e bloqueios de IA real permanecem. Próximo gate após merge: planejamento 02C e decisão Q9 antes de reconhecimento definitivo; sem implementação automática. Consultar PR de integração para confirmação do merge.

## Atualização — merge 02B e planejamento 02C (2026-11-26)
PR #3 integrado à main, merge 37f50e0900fc85ba86c138cf8f1691a0674e4686 confirmado após operação; CI final #16 aprovado https://github.com/madulitaspm/encanta-doces/actions/runs/45912370320. 14 commits, 41 arquivos. Q9 (faturamento gerencial na entrega) e separação financeira com aportes/retiradas aprovadas. PHASE_02C_PLAN.md incorporado à main. Auditoria 011 em revisão; B1–B4 aguardam decisão, programação ainda não autorizada. Q7, ressalvas 007/010, D1 remoto, T-15, autenticação produtiva e IA real continuam pendentes.

## Atualização — Auditoria 011 (2026-11-26)
Planejamento 02C aprovado com condicionantes; proprietária aprovou B1 somente financeiro empresarial, B2 título a receber na confirmação, B3 ocorrência real divergente registrada e regularizada, B4 fechamentos semanais/mensais. Q9 já aprovada, Q7 pendente. Próxima etapa: implementação 02C pelo Claude em branch nova da main atualizada, recortes 1/2/3 e relatório para Auditoria 012. Nenhum código 02C implementado pelo auditor. Meta: seis guardiões integrados a serviços, Conteúdo preservado; sete identidades, 81 regras, ferramentas autorizadas e 309 testes anteriores preservados. Ressalvas anteriores, D1 remoto, T-15, autenticação de produção e IA real continuam pendentes. Sem merge automático, produção, dados reais ou gastos.

## Fase 02C — implementação local (2026-11-27) — aguardando Auditoria 012
Branch `claude/fase-02c-pedidos-financeiro`, da main `91aaad0`. Recortes 02C-1 (pedidos, entregas, reservas, vendas, faturamento), 02C-2 (financeiro empresarial, conciliação, aportes, retiradas, transferências) e 02C-3 (indicadores, compromissos, alertas, fechamentos). Sem merge, deploy, IA real, dados reais ou Fase 03. Q7 pendente. Detalhes em ADR 0008.

## Auditoria 012 — correções (2026-11-27) — aguardando Auditoria 013
Apuração temporal, identificação canônica dos fechamentos, revisão de períodos antigos e isolamento financeiro corrigidos na mesma branch, com migração aditiva 0011. Sem merge, deploy, IA real ou Fase 03. Q7 pendente.

## Auditoria 013 — ajustes finais (2026-11-27) — aguardando Auditoria 014
Parcelas com data de origem, seleção temporal do saldo inicial (correção × nova referência) e identificação canônica restrita aos fatos relevantes, com data local das contas; migração aditiva 0012. Sem merge, deploy, IA real ou Fase 03.

## Atualização — Auditoria 014 (2026-11-27)
Fase 02C aprovada com ressalvas para desenvolvimento local. Head auditado 3ee8b9d3de291d0c29bdf002e88f3fa18b273133; CI #23 aprovado e verificado https://github.com/madulitaspm/encanta-doces/actions/runs/45954494280. 376 testes e cobertura 96,65% linhas/86,84% ramos relatados; 15 commits e 51 arquivos confirmados antes do registro documental. Migração 0012 aditiva, correções temporais verificadas seletivamente. Proprietária autorizou integração após CI final do PR; confirmar merge pelo PR, não presumir concluído. Seis guardiões integrados a serviços conforme relatório; Conteúdo preservado, sete identidades, 81 regras e catálogo intactos. Q9/B1–B4 aprovadas, Q7 pendente. Ressalvas completas em AUDIT.md (014 e anteriores), incluindo tamanho da identificação, backfill UTC, propostas obsoletas, saldo de abertura do período desconhecido, D1 remoto, T-15, autenticação de produção, validade/conservação, lease/retomadas e IA real. Após merge, próximo gate é planejamento da Fase 03 (Planner, Conselho, Central única); nenhuma implementação automática, deploy, dados reais ou gastos autorizados.

## Fases 03A–03E e estabilização — situação real (2026-11-30) — aguardando auditoria independente
Branch `claude/estabilizacao-primeira-versao`, a partir de `8fbf6cd`. Sem merge, deploy, serviço contratado, IA real, dado real ou ampliação de permissões.

**Existe no código (local, dados fictícios):** interface (Minha empresa, Central de Aprovações, Pedidos, Financeiro, Receitas, Produção, Estoque, Informar, Conselho dos Guardiões); proteção de saída por perfil (N4/N6, A017/A018); conversas com vínculo à entrada, envio atômico e idempotente, histórico paginado (migração 0014); C1 estrito com exceção única por operação (`ficha_tecnica`); ambiente de testes da proprietária (`docs/TESTES_PROPRIETARIA.md`).

**Não está pronto para uso real:** autenticação de produção, D1 remoto e backup remoto, IA real, formulários de pedido/compra/produção/entrega/recebimento, artes originais, aprovação independente das fases 03A–03E. Portões fechados: `PROTECAO_N4_NO_SERVIDOR`, leitura de terceiros, C10. Nenhum controle é registrado como auditado. Ver `docs/ESTABILIZACAO.md` (controles C1–C11, impedimentos de publicação e melhorias adiáveis).

## Conclusão operacional e integração de IA — situação real (2026-11-30) — aguardando auditoria independente
Branch `claude/conclusao-operacional`, a partir de `6d02dfb`. Sem merge, deploy, migração remota, serviço contratado, dado real ou ampliação de permissões.

**Existe no código (local, dados fictícios):** formulários de receita, compra, produção, pedido, entrega e recebimento (Informar → Central → execução, com reflexos em estoque, pedidos, entregas e financeiro); histórico de preços de insumo restrito à proprietária; **camada de agentes generativos** dos sete Guardiões (modelo substituível, Workers AI, ferramentas por rotas internas com C1, memória, rastro verificável, consumo custo zero; migração aditiva 0015) testada **com modelo roteirizado de teste**.

**Não foi feito / não comprovado:** nenhuma chamada a modelo real (sem credencial e sem rede para a Cloudflare nesta sessão); qualidade dos modelos não medida; modelo não escolhido; pesquisa externa indisponível. Impedimentos de publicação anteriores permanecem (autenticação de produção, D1 remoto, aprovação independente, portões fechados, Q7, artes originais). Ver `docs/IA_GUARDIOES.md`.


## Integração IA 002 — situação real (2026-11-30) — aguardando auditoria independente
Branch `claude/integracao-ia-002`. Sem merge, deploy, migração remota, serviço contratado, dado real ou ampliação de permissões; controles bloqueados continuam bloqueados.

**Existe (local, testado com modelo roteirizado):** adaptador para o formato real do gpt-oss-120b (chat/Responses, raciocínio nunca lido), consumo **global** UTC com reserva atômica e bloqueio por orçamento indeterminado, tempo máximo, números conferidos contra as ferramentas, redação de segredos, teto do prompt, situação real das propostas na tela, migração aditiva 0016, harness real dos sete Guardiões fora do CI.

**Não comprovado:** **nenhuma chamada generativa real** (credencial rejeitada pela Cloudflare, erro 6111); consumo real **não medido** (só estimativas: pior caso ~285–337 neurons/chamada, típico ~100–115); qualidade do modelo, esforço de raciocínio `low` e formato real de saída **a validar na 1ª chamada**; pesquisa externa e ambiente remoto apenas **planejados**.
