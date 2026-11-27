# Mapeamento semântico das ferramentas — Fase 02C

**Origem:** Auditoria 011. **Status:** documentação. Nenhuma ferramenta, escopo de leitura, evento ou regra foi alterado (catálogo de 41 ferramentas, 81 regras; testes `guardioes.test.ts`).

| Proposta (action_type) | Guardião | Ferramentas | Base |
|---|---|---|---|
| `pedido.registrar` | Atendimento (G-04) | `ler_cardapio`, `ler_vendas_pedidos`, `avaliar_duplicidade_venda`, `propor_pedido_venda`, `propor_prazo` | G-04-03, G-04-11, p.21 |
| `venda.registrar` (entrega confirmada) | Atendimento | `ler_vendas_pedidos`, `avaliar_lote`, `propor_pedido_venda` | G-04-12, Q9 |
| `venda.ocorrencia_divergente` | Atendimento | `ler_vendas_pedidos`, `avaliar_duplicidade_venda`, `propor_pedido_venda` | B3 |
| `pedido.cancelar_saldo`, `pedido.devolucao` | Atendimento | `ler_vendas_pedidos`, `propor_pedido_venda` | G-04-06, p.21 |
| `estoque.baixa_venda`, `estoque.reserva_pedido`, `estoque.liberacao_reserva_pedido` | Produção (G-03) | `ler_estoque_lotes`, `avaliar_lote`, `selecionar_lotes_baixa`, `aplicar_movimento_estoque`, `propor_movimento_estoque` | G-03-03, G-03-12, T-09 |
| `preco.acordar_excecao` (individual) | Precificação (G-01) | `ler_cardapio`, `avaliar_preco`, `propor_ficha_tecnica` | G-01-07, G-04-06 |
| `parcela.registrar`, `parcela.ajustar`, `parcela.renegociar` | Financeiro (G-02) | `ler_financeiro`, `propor_lancamento_financeiro` | G-02-05, B2 |
| `lancamento.*`, `conta.registrar`, `conciliacao.registrar`, `estorno.registrar` | Financeiro | `ler_financeiro`, `ler_vendas_pedidos`, `avaliar_duplicidade_compra`/`_venda`, `propor_lancamento_financeiro` | G-02-02..G-02-11, B1 |
| `fechamento.registrar` | Financeiro (+ Planner consolida) | `ler_financeiro`, `ler_vendas_pedidos`, `propor_lancamento_financeiro` | G-02-06, B4 |
| `compromisso.registrar`, `compromisso.concluido`/`cancelado` | Planner (G-07) | `ler_prazos`, `propor_prazo` | p.16, p.17 |
| Simulação de promoção (sem proposta) | Vendas (G-06) | `ler_cardapio`, `ler_custos_insumos`, `simular_promocao` | G-06-05, T-10 |

`ler_clientes` (V2) não é usado: o cliente é apenas o que foi informado no pedido.
