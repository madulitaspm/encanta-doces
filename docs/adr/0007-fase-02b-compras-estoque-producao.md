# ADR 0007 — Fase 02B: compras, estoque, produção e validade

- **Data:** 2026-11-26 · **Status:** implementada localmente, aguardando a Auditoria 009
- **Base:** Auditoria 008 (condicionantes) e decisões da proprietária em DECISIONS.md; PHASE_02_PLAN.md (recorte 02B); ADR 0002–0006.
- **Fora do escopo:** 02C (pedidos, vendas, contas, conciliação), interface, multimodal, V2 avançada, D1 remoto, IA real, deploy.

## Decisões técnicas
1. **Sem motor paralelo.** Todo efeito da 02B passa pela Central da 02A (decisão, revalidação, execução por etapa, retomada, auditoria e outbox). Cada efeito devolve `{guardas, escritas}` (`central/efeitos-estoque.ts`). A revalidação (decisão e antes de cada lote) executa **as mesmas guardas** num lote que nada grava; a execução as repete dentro do lote atômico.
2. **Identidade de compra.**
   - Chave forte: NF-e válida (dígito verificador) **ou** fornecedor + número + série normalizados (`normalizarNumeroDocumento`). Restrições UNIQUE parciais por empresa só sobre essas chaves.
   - Número sem série, hash do documento e fornecedor + data + total são **apenas candidatos** (índice não único). Havendo candidato novo, a proposta fica bloqueada (`COMPRA_A_CONFIRMAR`) até a correção informar `identidade: { tipo: 'distinta', compras_conhecidas }`.
   - A mesma busca roda na proposta (`memoria/identidade-compra.ts`), na decisão e na execução (guarda `compra_sem_novos_candidatos`, excluindo só as conhecidas). Candidato surgido depois → `NOVOS_CANDIDATOS` (reconfirmação).
   - Chave de idempotência presa ao conteúdo: reuso com hash diferente → `409 CHAVE_IDEMPOTENCIA_CONFLITANTE`.
3. **Compra atômica, custo separável.** Fornecedor novo (se houver), compra, itens, lotes, movimentos `entrada_compra`, auditoria e evento formam um conjunto **inseparável**. Os custos (`custo.registrar`, um por item, com `compra_item_id` único) dependem da compra de forma **separável** e retomável; registrá-los dispara o recálculo das fichas, sem mudar preço. Pagamento só **informado**: `status_pagamento` com CHECK `= 'nao_confirmado'`; nenhuma conta a pagar.
4. **Estoque derivado de movimentos.**
   - `lotes.saldo_milesimos` e `reservado_milesimos` com CHECK ≥ 0 e reservado ≤ saldo; sem DELETE; versão +1 obrigatória.
   - `_efeito_movimento` (imutável) define sinal físico/reservado e exigência de evidência por tipo; o trigger `movimentos_coerencia` recusa deltas incoerentes. Teste de paridade com `EFEITO_MOVIMENTO`/`EXIGE_EVIDENCIA` do domínio.
   - Saídas exigem disponível (saldo − reservado) suficiente: reserva de outro destino nunca é consumida.
   - Perda, descarte, ajustes e estornos exigem evidência, motivo e autor. Estorno é movimento compensatório, único por movimento (índice único), e só de `entrada_compra`, `ajuste_positivo` e `ajuste_negativo`; perda, descarte e consumo não devolvem alimento.
   - Descarte que zera o lote o torna `descartado` (irreversível). Reconciliação testada: saldo = Σ deltas.
5. **Validade conservadora (decisão da proprietária).**
   - Bloqueia no dia da validade e depois; validade obrigatória desconhecida bloqueia. Dia local da empresa (`hojeDaEmpresa`, fuso da empresa).
   - "Não aplicável" só para insumo classificado (`insumos.validade_aplicavel = 'nao_aplicavel'`, via `insumo.parametros` aprovado); produto acabado nunca.
   - Conservação inadequada ou a confirmar impede liberação (CHECK em `estado = 'disponivel'`).
   - Aplicada no domínio (`avaliarLote`), nas guardas (`SQL_LOTE_LIBERADO` com `validade > hoje`) e nas consultas (`/api/estoque*` calculam `uso` na hora), sem depender do Cron.
   - Correção de validade/conservação só por `lote.confirmar` aprovado, com evidência e linha em `lote_confirmacoes` para a nova versão (trigger); histórico preservado.
6. **Produção.**
   - Planejada não movimenta estoque (T-07); necessidades são estimativas informativas.
   - Realizada exige evidência e consumo **real** por insumo. Lotes informados são validados; sem lotes, a seleção por validade mais próxima é **sugestão** registrada nas premissas ("aprovar confirma uso"). Na execução nada é realocado: mudança material falha a guarda → `OBSOLETA` (T-11).
   - Reservas próprias consumidas primeiro (`consumo_producao_reservado` baixa físico e reservado juntos); sobra liberada no **mesmo** lote.
   - Lote acabado, movimentos, `producao_consumos` (vínculos lote acabado ↔ lotes consumidos), atualização da produção, auditoria e evento num único lote atômico. Perdas e rendimento real separados; a receita não muda.
   - Alergênicos do lote acabado derivados com proveniência (`derivarAlergenicos`); insumos não confirmados → `incertos`; contaminação cruzada "não avaliada"; ausência nunca afirmada.
7. **Alertas.** `alertas/servico.ts` gera alertas de validade (antecedência PROVISÓRIA de 2 dias) e de estoque mínimo (só com mínimo aprovado), deduplicados por `UNIQUE(empresa_id, chave_dedupe)` com chave domínio + item + janela; resolve os que deixam de valer. Informativos: o bloqueio já está nas guardas.
8. **Ressalva pré-0005.** A 0006 recria os triggers de imutabilidade da versão permitindo apenas `assinatura NULL → valor` com todo o resto igual. `manutencao/assinaturas.ts` preenche de forma determinística (`assinaturaItens`), idempotente, com auditoria só quando efetiva. Testado sobre base migrada até a 0005 com registro existente.
9. **Ferramentas.** Exceção única ao catálogo: `propor_compra` (Financeiro) e `propor_fornecedor` (Produção e Precificação), de proposta, sem escrita, sem novos escopos de leitura; 81 regras intactas. Teste de allowlist exata. Mapeamento semântico em MAPEAMENTO_FERRAMENTAS_02B.md.
10. **Acesso.** Novas permissões `compras:ler` e `alertas:ler` (proprietária e produção). Dados de pagamento só com `financeiro:ler`. Isolamento por empresa em todo SQL (verificação estática das novas pastas) e chaves estrangeiras compostas.

## Consequências e riscos
- Antecedência de alertas, Q7 e Q9 seguem provisórias/pendentes.
- O Cron do Worker passa a rodar backfill e alertas; nada foi implantado.
- Multietapas: a compra tem duas etapas (documento+estoque; custos). Falha no custo deixa a compra concluída e o custo `falhou`, retomável.

## Adendo — Auditoria 009 (correções pontuais)
1. **Dimensão.** Todo movimento (perda, descarte, ajustes, estorno) carrega a dimensão do item do lote; o guardião bloqueia unidade incompatível e a guarda atômica compara com a dimensão do insumo (produto acabado = unidade). Dimensão ausente → guarda falha (fail-closed).
2. **Versão esperada do lote.** `movimento.registrar`, `reserva.criar` e os consumos de `producao.realizar` guardam `versao = esperada`. A mesma guarda roda na revalidação da decisão (aprovação recusada com `409 OBSOLETA`, proposta permanece pendente, nada aplicado — comportamento da Central 02A) e no lote atômico da execução (invalidada/falhou, nada aplicado). Uma reserva não pode repetir o mesmo lote.
3. **Alertas recorrentes** (migração 0007): `chave_base` (domínio + item + janela) com índice único parcial só sobre alertas abertos; `chave_dedupe` passa a identificar a ocorrência. Resolvido → nova ocorrência cria novo alerta. Histórico imutável (só aberto → resolvido; sem DELETE).
4. **"Não aplicável".** Só para **embalagem** classificada (guardião, guarda e triggers da 0007); alimento nunca. Dispensa apenas a validade: a conservação continua obrigatória. A liberação (`SQL_LOTE_LIBERADO`), as consultas e os alertas usam a classificação **vigente**: revogada, o lote deixa de ser usável na hora e entra em alerta "a confirmar". Reclassificação entre proposta, decisão e execução invalida compra, confirmação e reserva.
5. **Defeito encontrado pelos novos testes:** bloqueios vindos só do fornecedor ou dos itens eram anexados à compra depois da saída p.28, que era recusada e deixava a entrada presa. Agora entram antes.
