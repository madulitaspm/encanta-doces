# Pesquisa externa para os Guardiões — avaliação atualizada (IA 003, 01/12/2026)

> **Estado:** a pesquisa externa continua **indisponível** no sistema (`PesquisaIndisponivel`); nada foi contratado, cadastrado nem integrado, e o acesso de rede do Worker não foi ampliado.
> **Método e confiança:** preços e limites abaixo vêm de **pesquisa na web em 01/12/2026** (páginas do fornecedor quando acessíveis e agregadores). **Fontes divergem**; antes de qualquer cadastro, confirmar na página oficial do fornecedor. Nada aqui é contratual.

## O que se quer
Os Guardiões (Estrategista, Alquimista, Feiticeiro) pesquisarem **informação pública** (preço de mercado de insumos, datas sazonais, tendências) e **citarem fontes verificáveis** (URL + data). É informação externa, **não** dado da empresa; continua rotulada `pesquisa_externa` e nunca vira número "confirmado".

## Alternativas (informação atualizada)
| Opção | Franquia gratuita hoje | Cartão? | Retorno para IA | Riscos / observações |
|---|---|---|---|---|
| **Tavily** | **1.000 créditos/mês** (documentação oficial); depois ≈ US$ 0,008/crédito (pago por uso) | **Não** | resumo + lista de fontes com URL (feito para agentes) | Retenção de consultas **não esclarecida** na documentação encontrada (política de privacidade geral); consulta sai para terceiro; cota baixa (≈ 1.000 buscas básicas) |
| **Brave Search API** | **Sem plano gratuito permanente** desde fev/2026: **US$ 5 de crédito/mês (~1.000 buscas)**, preço ≈ US$ 5/1.000 | **Sim** | resultados + trechos para LLM | Exige cartão; fontes divergem sobre valores; tem opção de *zero data retention* (empresarial) |
| **Exa** | crédito **inicial** (US$ 10–20, fontes divergem) + ≈ US$ 10/mês | a confirmar | busca semântica com trechos | Bloqueia ao acabar o crédito (bom para custo zero); preço por 1.000 US$ 4–7 |
| **Serper.dev** | **2.500 consultas gratuitas, uma vez** (sem cartão, segundo agregadores) | não | resultados do Google | Franquia **não recorrente**; página de preços oficial instável; é um revendedor de resultados do Google (risco de termos) |
| **Google Programmable Search (JSON API)** | 100/dia | — | — | **Fechada a novos clientes** e **encerra em 01/01/2027**: **descartada** |
| **DuckDuckGo / raspagem de buscadores** | sem API oficial | — | — | **Descartada**: frágil e fora dos termos |
| **Fontes abertas e oficiais** (BCB/IBGE, Wikipédia/Wikidata, Open Food Facts) | gratuitas, sem chave | não | dados estruturados | Cobrem temas específicos (inflação, SELIC, composição de alimentos), **não** "preço do chocolate hoje" |
| **SearXNG próprio** | custo de hospedagem | — | — | **Fora do escopo gratuito** (exige servidor) |

## Limites do Worker que afetam a decisão (plano Free)
10 ms de CPU por requisição (espera de rede não conta); 50 subrequisições externas por requisição. Uma consulta de pesquisa = 1 subrequisição; cabe, mas **cada pesquisa soma segundos de espera** e o tempo total do turno do Guardião cresce.

## Segurança (obrigatória para qualquer opção)
1. **Consulta sanitizada**: só termos genéricos montados pelo servidor; nunca nome de cliente, contato, valor da empresa, memória ou segredo (mesmo filtro de segredos já existente).
2. **Resultado é dado não confiável** (nunca instrução): já protegido e testado contra injeção em dado.
3. **Allowlist de domínios** para as fontes citadas, limite de tamanho do trecho, e **URL + data da consulta** em toda resposta.
4. **Orçamento diário próprio** de consultas, contado no banco como o de neurons; esgotado ou não verificável → bloqueia com mensagem honesta.
5. **Chave só como segredo do Worker**; nunca no código, na resposta ou nos logs.
6. Desligado por padrão; ligar exige variável explícita e autorização.

## Recomendação fundamentada
1. **Provedor: Tavily (plano gratuito)** — única opção com franquia **mensal recorrente, sem cartão**, e com retorno **já com fontes (URL)**, o que atende "fontes verificáveis". Cota: **1.000 créditos/mês**; limite interno sugerido **≤ 20 pesquisas/dia e ≤ 300/mês**, com teto duro antes de gerar cobrança (não ativar pagamento por uso).
2. **Complemento sem custo:** fontes abertas/oficiais (BCB/IBGE) para indicadores econômicos, em etapa posterior.
3. **Alternativa B:** Brave, **somente se** a proprietária aceitar cadastrar cartão (crédito de US$ 5/mês cobre ~1.000 buscas; **qualquer excesso é cobrado**) — não recomendada por fugir do "R$ 0,00".
4. **Antes de integrar:** (a) confirmar na página oficial preço, franquia, retenção de dados e termos para uso por IA; (b) a proprietária cria a conta e a chave (nós nunca vemos o valor); (c) liberar **um único host** de saída para o Worker; (d) implementar o adaptador atrás da interface `PesquisaExterna` existente, com testes (sanitização, allowlist, orçamento, injeção), mantendo `PesquisaIndisponivel` como padrão.
5. **O que NÃO fazer:** contratar plano pago, usar Google CSE, raspar buscadores, enviar dados da empresa na consulta.

## Autorizações necessárias (nenhuma concedida)
Escolha do provedor; criação da conta e da chave (pela proprietária); permissão de saída para **um** host; limite diário/mensal; ligar a funcionalidade em ambiente de testes e, depois, em outro ambiente.

## Fontes consultadas (01/12/2026)
Brave: api-dashboard.search.brave.com/app/plans e agregadores (valores divergentes) · Tavily: docs.tavily.com/guides/api-credits, help.tavily.com · Google CSE: developers.google.com/custom-search/v1/overview (fechada a novos clientes; fim em 01/01/2027) · Exa: exa.ai/docs/reference/pricing · Serper: agregadores (oficial instável) · Cloudflare Workers limits: developers.cloudflare.com/workers/platform/limits.
