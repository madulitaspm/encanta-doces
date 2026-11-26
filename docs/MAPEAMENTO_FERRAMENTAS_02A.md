# Mapeamento semântico das ferramentas — Fase 02A

**Origem:** Auditoria 006, ponto 4. **Status:** documentação. O catálogo (`packages/guardians/src/ferramentas.ts`), as permissões e as 81 regras **não foram alterados**.

O catálogo da Fase 01 não tem ferramentas dedicadas a "propor produto" e "propor custo de insumo". Na Fase 02A, essas propostas usam ferramentas que **já pertencem** ao guardião responsável, pela semântica abaixo. Nenhum guardião ganhou acesso novo: o `ContextoGuardiao` recusa (erro `FerramentaNegadaError`) qualquer ferramenta fora da lista do guardião, e o teste `guardioes.test.ts` garante que as listas continuam idênticas às da Fase 01.

| Proposta (action_type) | Guardião | Ferramentas usadas | Por que é a ferramenta correta | Base documental |
|---|---|---|---|---|
| `produto.criar` (produto do cardápio vinculado à receita) | Precificação (G-01) | `ler_cardapio`, `propor_ficha_tecnica` | O produto do cardápio é a contraparte comercial da ficha técnica: a ficha liga a versão da receita ao produto vendido e ao seu preço. A Precificação já lê o cardápio, e nenhuma outra especialidade da 02A tem esse escopo. | p.25 (produtos têm `receita_id`), p.26 (fichas técnicas), G-01-07 ("Não alterar cardápio sem aprovação"), G-01-11 |
| `custo.registrar` (preço de compra de insumo, com data e fornecedor) | Precificação (G-01) | `ler_custos_insumos`, `converter_unidades`, `propor_ficha_tecnica` | O custo de insumo é o dado de entrada da ficha técnica. Registrá-lo dispara o recálculo das fichas (`custo.atualizado`). A ferramenta de proposta da Precificação cobre "ficha técnica e alteração de preço" e é a única proposta de custo que o catálogo atribui a ela. | G-01-02, G-01-03 ("Manter data e fornecedor do custo"), G-01-08 ("novo preço de insumo"), p.19 passo 04 |
| `parametros.definir` (valor da hora, taxa, tarifa) | Precificação (G-01) | `ler_custos_insumos`, `propor_ficha_tecnica` | São parâmetros do cálculo de custo e de margem da ficha. | G-01-02, p.10 (fórmulas) |
| `preco.alterar` (preço de venda) | Precificação (G-01) | `ler_cardapio`, `avaliar_preco`, `propor_ficha_tecnica` | Coincide com a descrição da ferramenta ("alteração de preço sugerida"). Sempre exige decisão **individual**. | G-01-07, Auditoria 005 (decisão 2) |
| `insumo.criar` (ingrediente ou embalagem) | Produção (G-03) | `ler_receitas`, `converter_unidades`, `propor_receita_versao` | O insumo nasce como componente de uma receita ou de sua versão. Cadastro fora de receita exige `novo_confirmado` e tipo. | G-03-02, G-03-05, p.25 (insumos e embalagens) |
| `receita.criar` / `receita.versionar` | Produção (G-03) | `ler_receitas`, `converter_unidades`, `propor_receita_versao` | Coincide com a descrição da ferramenta ("Nova receita ou versão"). | G-03-02, p.18 |
| `ficha_tecnica.salvar` | Precificação (G-01) | `ler_custos_insumos`, `calcular_custo_receita`, `propor_ficha_tecnica` | Coincide com a descrição. | G-01-04, G-01-11 |
| Grupo de aprovação | Planner (G-07) | `ler_propostas_eventos`, `consolidar_grupo_aprovacao` | Coincide com a descrição. | G-07-02, G-07-08 |

## Limites
- **Escrita:** nenhuma das ferramentas grava. Todas produzem rascunhos, gravados pelo motor da Central só depois da aprovação e da revalidação.
- **Ferramentas específicas no futuro:** criar, por exemplo, `propor_produto_cardapio` ou `propor_custo_insumo` exige alterar o catálogo, o que depende de autorização da proprietária e de nova auditoria. Até lá, o mapeamento acima é a referência.
