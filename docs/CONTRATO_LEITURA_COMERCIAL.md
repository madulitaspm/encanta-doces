# Contrato de leitura comercial para o Estrategista (proposta — sem ampliar permissões)

Estado: **proposta para decisão da proprietária**. Nada foi alterado no catálogo de ferramentas nem nas 81 regras.

- Fonte: `GET /api/comercial/inteligencia` (permissão `financeiro:ler`, somente leitura, determinístico, sem IA).
- Campos: co-ocorrência/combos, venda cruzada, recompra/retenção, ritmo × meta, estoque × margem, campanhas.
- Rotulagem obrigatória: **comprovado** (pedido com origem registrada: cupom, referência ou link rastreado), **estimativa** e **correlação** (coincidência de datas, nunca conversão provada).
- Preço de venda e margem só para perfis com `politicaDoPerfil(perfil).precoDeVenda`.
- Para o Estrategista consumir isso seria necessária uma ferramenta de leitura nova (ex.: `ver_inteligencia_comercial`) com o mesmo escopo `financeiro:ler` que ele já tem. **Foi preparada, mas NÃO autorizada**: `FERRAMENTA_PREPARADA_INTELIGENCIA_COMERCIAL` (`apps/api/src/agentes/ferramentas.ts`) existe, tem testes (`ver-inteligencia-comercial.test.ts`) e fica fora de `FERRAMENTAS` (catálogo de 39). Para autorizar: decisão expressa da proprietária em `docs/DECISIONS.md`, incluir a definição em `FERRAMENTAS` com `soGuardioes` e atualizar os testes de catálogo.
