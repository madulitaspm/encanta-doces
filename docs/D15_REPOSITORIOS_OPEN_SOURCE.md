# D15 — Aproveitamento de repositórios Open-Source (classificação)

Leitura feita em 03/12/2026 (clones rasos somente-leitura, fora do projeto). **Nenhum código foi copiado**:
as ideias foram reescritas em TypeScript, com aritmética exata (fração/BigInt), e as regras aprovadas
(custo desconhecido nunca é zero; histórico imutável; sem IA calculando valores) prevalecem sobre os repositórios.

| Repositório | Licença verificada | Classe | O que foi aproveitado |
|---|---|---|---|
| clawnify/OpenKitchen | MIT, arquivo LICENSE (© 2026 Clawnify) | **B** | Ideia da soma recursiva da lista de materiais (`food-cost.ts`), consumo teórico (`usage.ts`) e histórico de preço de fornecedor. Reescrito em `packages/domain/src/subreceitas.ts`. O original trata custo ausente e ciclo como **zero** — aqui viram "indisponível". |
| rasaichimori/costra | README declara MIT; **sem arquivo LICENSE** | **C** | Só o conceito de receitas compostas e CMV% (`calculateFoodCostPercent`). Sem cópia, por falta de arquivo de licença; fórmulas triviais reimplementadas. |
| Lautarocuello98/Inventory-sales-manager | MIT, arquivo LICENSE | **C** (algoritmo já existente) | Custo médio ponderado `(estoque×custo + qtd×custo novo)/(estoque+qtd)` e custo preservado na venda — já implementados antes (`custoMedioPonderado`, `custo_venda_historico`), agora por lotes e em fração exata (o original usa float). |
| witejackel-eng/pricepilot | README declara MIT; **sem arquivo LICENSE** | **D** | É um monitor de preços de concorrentes (Next.js), não formação de preço com custos/taxas. Nada aproveitado; a formação de preço (`precificacao.ts`) já é própria. |
| ZawHlaingPhyoTsuki/Break-Even-Calculator | README declara MIT; **sem arquivo LICENSE** | **C** | Só a fórmula (unidades = fixas ÷ contribuição; faturamento = unidades × preço). Reescrita em `equilibrio.ts` com teto de unidades e bloqueios. O original lança erro e usa float. |

Obrigação MIT: se algum dia código for copiado, preservar o aviso de copyright e a licença. Hoje não há cópia.

## O que foi desenvolvido internamente nesta etapa
- `subreceitas.ts`: receita composta, propagação de custo, detecção de ciclo, `receitasAfetadas` (reprocessamento quando muda um preço).
- `equilibrio.ts`: ponto de equilíbrio (unidades e faturamento) e margem de segurança.
- `rentabilidade.ts`: ranking por lucro bruto e variação de custo em pontos-base.
- `apps/api/src/lucro/rentabilidade.ts`: ranking com custo histórico das entregas; entra em `/api/precificacao/lucro`
  (mesma rota e mesmo escopo já usados pelo Guardião `ver_lucro_produtos`; nenhuma permissão nova).
- Em cada produto: `ponto_equilibrio` (hipotético "só este produto"), **bloqueado** sem preço, custo, taxa/tarifa/imposto ou despesas fixas.
- Correção de tipo (`exactOptionalPropertyTypes`) em `DespesaFixa.criterioRateio`.

## Invariantes a conferir na etapa final de testes
1. Custo/ingrediente/rendimento desconhecido ⇒ resultado "indisponível", jamais 0.
2. Ciclo de sub-receitas ⇒ indisponível; rendimento ≤ 0 ⇒ indisponível.
3. Equilíbrio: unidades sempre arredondadas para cima; contribuição ≤ 0 ⇒ erro explícito.
4. Ranking: produto sem custo histórico vai para "sem informação"; ranking não é lucro líquido.
5. Custo da venda nunca é reescrito (trigger de imutabilidade); alterar preço não muda histórico.

## Ainda não feito / depende da proprietária
- Telas web de ranking, equilíbrio e receitas compostas; cadastro de sub-receita na ficha técnica (hoje só o motor de domínio).
- Critério de equilíbrio (por produto × mix), valor da hora, taxas, impostos, despesas fixas e bases de rateio.
- Entregue em 05/12/2026: histórico de preço por fornecedor em Precificação. A variação compara compras confirmadas do mesmo fornecedor e dimensão pelo preço por quantidade. Referências manuais conservam a origem e não são atribuídas por nome.
- Testes finais e auditoria independente — **D15 não está declarado validado**.
