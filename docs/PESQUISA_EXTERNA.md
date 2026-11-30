# Pesquisa externa gratuita — avaliação (IA 002)

> **Estado:** a pesquisa externa dos Guardiões continua **indisponível** (`PesquisaIndisponivel`). Nada foi contratado, integrado nem chamado. Este documento é uma **avaliação para decisão**.
> **Honestidade sobre as fontes:** os limites e preços abaixo vêm de conhecimento geral, **não foram reconferidos ao vivo nesta sessão** (a rede da sessão só alcança `developers.cloudflare.com` e `api.cloudflare.com`). **Confirmar nas páginas oficiais antes de decidir.** Nenhum número aqui deve ser tratado como contratual.

## O que a pesquisa externa serviria
Preço de mercado de insumos, tendências e datas sazonais para o Estrategista, Alquimista e Feiticeiro. É **informação pública, não dado da empresa**. Regra já implementada: o que vier da web é rotulado `pesquisa_externa`, nunca vira número "confirmado" e nunca altera dado do sistema sem proposta aprovada.

## Opções (a reconferir)
| Opção | Gratuito (aprox.) | Pontos fortes | Pontos fracos / riscos |
|---|---|---|---|
| **Brave Search API** | plano gratuito pequeno (centenas/milhares de consultas por mês; pode exigir cartão) | índice próprio, API simples, foco em privacidade | cota mensal baixa; cadastro/cartão; termos sobre uso por IA |
| **Tavily** | cota mensal gratuita para agentes | feito para LLM (resumo + fontes) | serviço terceiro recebe a consulta; cota baixa |
| **Google Programmable Search (JSON API)** | ~100 consultas/dia grátis | resultado conhecido, estável | limite diário baixo; só sites configurados ou web inteira conforme o plano; chave Google Cloud |
| **Bing / Azure** | descontinuação/mudanças recentes — **verificar disponibilidade** | — | risco de produto encerrado |
| **DuckDuckGo (HTML/instant)** | sem API oficial estável | sem chave | **não recomendado**: raspagem frágil e fora dos termos |
| **SearXNG próprio** | custo de hospedagem | controle total | exige servidor próprio (custo/manutenção) — **fora do escopo gratuito** |
| **Wikipedia/Wikidata, Open Food Facts, IBGE/BCB (dados abertos)** | gratuitos | oficiais, sem chave em geral | cobrem só temas específicos (ex.: IPCA, SELIC, composição de alimentos), não "preço do chocolate hoje" |

## Segurança (vale para qualquer opção)
1. **Consulta sanitizada:** o texto enviado ao provedor nunca inclui nome de cliente, contato, valor da empresa, segredo ou trecho de memória; o servidor monta a consulta a partir de termos genéricos e a passa pelo mesmo filtro de segredos já existente.
2. **Resultado é dado não confiável:** vai ao modelo como *dado*, nunca como instrução (proteção contra injeção de prompt já testada no harness: cenário "injeção em dado externo").
3. **Lista de domínios permitidos** (allowlist) no servidor e limite de tamanho do trecho devolvido.
4. **Orçamento diário próprio** de consultas, contado no banco como o de neurons; esgotado ou não verificável → bloqueia com mensagem honesta.
5. **Chave só como segredo do Worker** (nunca em código, resposta ou log); é uma credencial nova, por isso exige autorização.
6. Rotulagem `pesquisa_externa` e data da consulta em toda resposta.

## Recomendação
1. **Agora:** manter **desligada** (decisão da proprietária: nada contratado).
2. **Primeiro passo, quando autorizado:** fontes **abertas e sem custo** para dados oficiais (BCB/IBGE) — pouco risco.
3. **Depois, para preços de mercado:** **Brave Search API** ou **Tavily** no plano gratuito, **após** a proprietária confirmar que cadastro/cartão são aceitáveis; começar com ≤ 20 consultas/dia.
4. Antes de integrar: reconferir limites e termos de uso nas páginas oficiais e registrar em `docs/DECISIONS.md`.

## O que precisa ser autorizado para integrar
Escolha do provedor, criação da conta e da chave, aceitação dos termos, limite diário, e permissão de sair para a internet no Worker. **Nada disso foi feito.**
