# Esquema D1 da V1 — RASCUNHO para auditoria

**Status:** proposta. **Não aplicada** e não incluída em migrações. Depende da decisão sobre os estados de aprovação (Q10) e da aprovação da Fase 02.

**Convenções** (já usadas na migração 0001):
- `id TEXT` (UUID) em todas as tabelas.
- Tempo em epoch ms UTC; datas-calendário em `'AAAA-MM-DD'` no fuso da empresa.
- Dinheiro em centavos (`INTEGER`).
- Quantidades em milésimos da unidade-base (`INTEGER`: g, mL, un).
- Percentuais em pontos-base.
- Colunas `versao`, `criado_em`, `atualizado_em` e `origem_entrada_id` quando aplicável.
- `qualidade` ∈ {confirmado, estimado, a_confirmar}.
- Nenhum DELETE de fatos: correção por estorno ou nova versão.

## Já existente (migração 0001, Fase 01)

`_guarda`, `auditoria` (append-only), `eventos` (outbox), `tarefas` (fila com lease), `execucoes_efeitos` (idempotência), `ia_consumo`.

## Proposto para a Fase 02 (V1 ampliada)

| Tabela | Campos principais | Restrições principais | Origem |
|---|---|---|---|
| usuarios, perfis | email, perfil | perfil ∈ p.29 | p.29 |
| entradas | tipo, texto_original, sha256, autora, recebido_em, status | índice (não UNIQUE) em sha256: hash só indica reenvio | p.9, p.26, ADR 0003 |
| insumos, insumo_alias | nome, tipo (ingrediente/embalagem), dimensao, minimo, alergenicos_confirmados | UNIQUE(alias normalizado) | p.25, RF-62 |
| precos_insumo | insumo_id, preco_centavos, conteudo_milesimos, data, fornecedor_id, compra_item_id, qualidade | conteudo > 0 | p.10, p.19 |
| fornecedores | nome, contato, condicoes | — | p.19 |
| compras, compra_itens | fornecedor_id, chave_nfe, numero, serie, data, total_centavos, status | UNIQUE(chave_nfe) parcial; UNIQUE(fornecedor_id, numero, serie) parcial | p.19, ADR 0003 |
| produtos, precos_produto | nome, sabor, categoria, receita_id, preco vigente com vigência | preço só muda por execução de proposta aprovada | p.25 |
| receitas, receita_versoes, receita_itens | preparo, rendimento, tempo, status; itens com quantidade > 0 | versão antiga preservada | p.25, T-03 |
| fichas_tecnicas | receita_versao_id, componentes, total, unitário, margem, premissas, completa | — | p.26 |
| lotes | item_id, tipo (insumo/produto), fabricado_em, validade, validade_qualidade, conservacao, estado, saldo_milesimos | CHECK saldo ≥ 0; sem validade confirmada não pode ficar 'disponivel' | p.20, RF-65 |
| movimentos_estoque | lote_id, tipo, sinal, quantidade_milesimos, referencia, evidencia, responsavel | CHECK quantidade > 0; CHECK sinal coerente com tipo; evidência obrigatória em ajuste/descarte | p.25, T-08 |
| producoes | receita_versao_id, previsto, realizado, perdas, estado | movimento só quando estado = realizada | p.20, T-07 |
| reservas | pedido_id, lote_id, quantidade, status, prazo | — | p.25 |
| pedidos, pedido_itens | cliente_id (opcional), estados de p.21 | — | p.21 |
| vendas, recebimentos | entrada_id, item_entrada, valor, meio, estado independente | UNIQUE(entrada_id, item_entrada) | p.21, ADR 0003 |
| transacoes, contas, parcelas | tipo, competencia, caixa, vencimento, status, comprovante | conta empresa ≠ pessoal | p.11, p.22 |
| prazos_validade, vencimentos_financeiros, compromissos | tabelas **separadas** por domínio | dedupe por domínio, item e janela | ADR 0004 |
| propostas, grupos_aprovacao, decisoes | expected_version, antes/depois, bloqueios, estado de decisão e de execução | depende de Q10 | p.8, p.16 |

Antes da migração, a Fase 02 deve validar índices, chaves estrangeiras, unidades e o plano de restauração.

## Situação após a Fase 02A (2026-11-26)
Aplicadas **localmente** pelas migrações `0003_memoria_receitas.sql` e `0004_central_aprovacoes.sql`:
- empresas, usuarios, entradas;
- insumos e aliases, precos_insumo, parametros_custo;
- produtos e precos_produto;
- receitas, versões e itens;
- fichas_tecnicas;
- grupos, propostas, dependências, decisões e efeitos.

A 0004 também acrescenta `empresa_id` a tarefas, eventos e auditoria.

Continuam em rascunho (02B/02C): fornecedores, compras, lotes, movimentos, produções, reservas, pedidos, vendas, financeiro e os três domínios de prazos. Ver ADR 0006.

## Situação após a Fase 02B (2026-11-26)
Migração **aditiva** `0006_compras_estoque.sql` (migrações 0001–0005 intactas):
- `_efeito_movimento` (tipo → sinal físico/reservado, exige evidência; imutável);
- `fornecedores` (único por empresa + nome normalizado);
- `compras` (UNIQUE parciais só para NF-e e fornecedor + número + série; índice não único para candidatos fracos; `status_pagamento = 'nao_confirmado'`), `compra_itens`;
- `lotes` (CHECKs de saldo/reservado, validade só confirmada, liberação exige segurança; triggers de imutabilidade, versão, validade não aplicável classificada, sem DELETE), `lote_confirmacoes`;
- `movimentos_estoque` (deltas coerentes por trigger, evidência, estorno único, imutável), `reservas`, `producoes`, `producao_consumos`;
- `alertas` (UNIQUE `empresa_id, chave_dedupe`);
- colunas novas: `insumos.validade_aplicavel`, `insumos.estoque_minimo_milesimos`, `precos_insumo.compra_item_id` (único parcial);
- triggers de `receita_versoes` recriados para permitir só o preenchimento único `assinatura NULL → valor`.
Todas as tabelas com `empresa_id` e chaves estrangeiras compostas `(id, empresa_id)`.

## Situação após a Auditoria 009
Migração aditiva `0007_auditoria_009.sql`: `alertas.chave_base` + índice único parcial de ativos e triggers de histórico/sem DELETE; triggers que restringem "não aplicável" a embalagem classificada em `insumos` e `lotes` (inserção e correção).

## Situação após a Fase 02C (2026-11-27)
Migrações aditivas: `0008_pedidos_entregas.sql` (pedidos, itens, preços acordados, cancelamentos, reservas_pedido, ocorrências de entrega, entregas, itens de entrega, devoluções, faturamento_fatos, títulos, parcelas, ajustes, compromissos), `0009_financeiro.sql` (`_efeito_financeiro`, contas empresariais, saldos iniciais versionados, movimentos financeiros, alocações) e `0010_alertas_fechamentos.sql` (alertas financeiros e de compromissos, fechamentos). Todas com `empresa_id`, chaves compostas, históricos imutáveis e sem DELETE.

## Situação após a Auditoria 012
Migração aditiva `0011_auditoria_012.sql`: `data_efetiva` em `alocacoes`, `parcela_ajustes` e `pedido_cancelamentos` (preenchimento único dos registros anteriores; obrigatória e coerente nos novos) e `fechamento_verificacoes` (rodízio de reverificação de períodos fechados).

## Situação após a Auditoria 013
Migração aditiva `0012_auditoria_013.sql`: `parcelas.data_efetiva` (origem), `contas_financeiras.data_abertura` (data local), triggers de preenchimento obrigatório e imutabilidade recriados, correção de saldo restrita à mesma referência e substituição única.
