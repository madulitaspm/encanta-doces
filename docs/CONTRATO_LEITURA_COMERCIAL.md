# Contrato de leitura comercial para o Estrategista (proposta — sem ampliar permissões)

Estado: **proposta para decisão da proprietária**. Nada foi alterado no catálogo de ferramentas nem nas 81 regras.

- Fonte: `GET /api/comercial/inteligencia` (permissão `financeiro:ler`, somente leitura, determinístico, sem IA).
- Campos: co-ocorrência/combos, venda cruzada, recompra/retenção, ritmo × meta, estoque × margem, campanhas.
- Rotulagem obrigatória: **comprovado** (pedido com origem registrada: cupom, referência ou link rastreado), **estimativa** e **correlação** (coincidência de datas, nunca conversão provada).
- Preço de venda e margem só para perfis com `politicaDoPerfil(perfil).precoDeVenda`.
- **Aprovada pela proprietária em 08/12/2026:** a ferramenta de leitura `ver_inteligencia_comercial` entrou no catálogo autorizado (agora 40 ferramentas), **somente para o Estrategista** (`soGuardioes: ['vendas']`), com o escopo de leitura que ele já tinha e sem nenhuma permissão nova. Usa a rota `GET /api/comercial/inteligencia`; a permissão `financeiro:ler` da pessoa continua valendo no servidor (403 vira 'negada'). Testes: `apps/api/test/ver-inteligencia-comercial.test.ts`.
