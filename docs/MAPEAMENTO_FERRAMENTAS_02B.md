# Mapeamento semântico das ferramentas — Fase 02B

**Origem:** Auditoria 008. **Status:** documentação. Única alteração no catálogo: `propor_compra` e `propor_fornecedor` (proposta, sem escrita). Escopos de leitura e as 81 regras **inalterados** (teste `guardioes.test.ts`, "allowlist EXATA").

| Proposta (action_type) | Guardião | Ferramentas usadas | Base documental |
|---|---|---|---|
| `fornecedor.criar` | Produção (G-03) | `propor_fornecedor` | p.17, p.19, Auditoria 008 |
| `compra.registrar` | Financeiro (G-02) | `ler_financeiro`, `avaliar_duplicidade_compra`, `propor_compra` | G-02-02, G-02-03, G-02-09, p.19 passo 02 |
| `estoque.entrada_compra` (lotes da compra) | Produção (G-03) | `ler_estoque_lotes`, `converter_unidades`, `propor_movimento_estoque` | G-03-03, G-03-06, p.19 passo 03 |
| `custo.registrar` por item de compra | Precificação (G-01) | `ler_custos_insumos`, `converter_unidades`, `propor_ficha_tecnica` | G-01-03, G-01-08, p.19 passo 04 |
| `estoque.contagem` (estoque inicial) | Produção (G-03) | `ler_estoque_lotes`, `converter_unidades`, `propor_movimento_estoque` | G-03-07, p.12 |
| `estoque.perda` / `descarte` / `ajuste_*` | Produção (G-03) | `ler_estoque_lotes`, `aplicar_movimento_estoque`, `propor_movimento_estoque` | G-03-07, T-08 |
| `estoque.estorno` | Produção (G-03) | `ler_estoque_lotes`, `propor_movimento_estoque` | G-03-07, G-03-12 |
| `estoque.reserva` / `estoque.liberacao_reserva` | Produção (G-03) | `ler_estoque_lotes`, `avaliar_lote`, `propor_movimento_estoque` | G-03-03, T-09 |
| `lote.confirmar` (validade/conservação) | Produção (G-03) | `ler_estoque_lotes`, `avaliar_lote`, `propor_lote_producao` | G-03-06, p.20 |
| `insumo.parametros` (validade aplicável, mínimo, alergênicos) | Produção (G-03) | `ler_receitas`, `converter_unidades`, `propor_receita_versao` | G-03-05, G-03-06 |
| `producao.planejar` | Produção (G-03) | `ler_receitas`, `ler_estoque_lotes`, `calcular_rendimento`, `propor_plano_producao` | G-03-04, T-07 |
| `producao.realizar` | Produção (G-03) | `ler_receitas`, `ler_estoque_lotes`, `avaliar_lote`, `selecionar_lotes_baixa`, `divergencia_rendimento`, `propor_lote_producao` | G-03-11, G-03-12, p.20 |

O `ContextoGuardiao` recusa (`FerramentaNegadaError`) qualquer ferramenta fora da lista do guardião, e a memória recusa (`AcessoNegadoError`) escopos de leitura fora da configuração.
