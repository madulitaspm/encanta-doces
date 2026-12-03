# Inteligência real dos Guardiões (Workers AI) — arquitetura, limites e como ligar

> **Estado honesto (IA 002, atualizado em 01/12/2026):** a integração foi **exercitada com o modelo real** `@cf/openai/gpt-oss-120b` (Workers AI, plano gratuito) em **dados fictícios**: 16 cenários na bateria completa + 5 reexecutados após correções, incluindo os sete Guardiões. Os resultados, o consumo **medido** (≈ 5.080 neurons no total das chamadas reais, abaixo do limite interno de 8.000) e as falhas encontradas estão em `RELATORIO-INTEGRACAO-IA-002.md`. A qualidade **continua dependendo** da leitura humana das conversas gravadas e da auditoria independente; **não** há liberação para uso com dados reais.

## 0.1 Formato REAL observado (chamada real, 01/12/2026)
- `POST /accounts/{id}/ai/run/@cf/openai/gpt-oss-120b` com `messages` → HTTP 200, corpo `result` no formato **Chat Completions**: `choices[0].message.content` (resposta), mais os campos `reasoning` e `reasoning_content` (**ignorados** pelo adaptador; nunca gravados/exibidos).
- `usage` traz `prompt_tokens`, `completion_tokens`, `total_tokens` e **`neurons`** (consumo real cobrado). Conferido: `76×31.818/1e6 + 56×68.182/1e6 = 6,236` = `usage.neurons`. Não há `reasoning_tokens` separado.
- Aceitos sem erro em execução síncrona: `max_tokens`, `response_format:{type:"json_object"}`, `reasoning:{effort:"low"}` e `reasoning_effort:"low"` (efeito sobre o gasto: amostra pequena, **inconclusivo**).
- Falhas de formato do modelo observadas: usar o nome da ferramenta em `"acao"` (agora reinterpretado com validação estrita); resposta com só raciocínio e `content` nulo (agora uma nova tentativa; se persistir, falha explícita).
- Importante: o **token da conta não consulta o painel de uso** (GraphQL sem permissão): a franquia restante da conta só pode ser vista no painel; o controle interno soma o que a aplicação gasta.

## 0. Documentação oficial conferida (IA 002)
Lida em `developers.cloudflare.com` (páginas do modelo, preços e compatibilidade OpenAI):
- **Modelo:** `@cf/openai/gpt-oss-120b` — janela de 128.000 tokens; **function calling: sim**; **raciocínio: low / medium (padrão) / high, não pode ser desligado**; *zero data retention*; **não** está na lista de modelos que exigem plano pago (vale no Workers Free).
- **Preço (confirmado):** **31.818 neurons / milhão de tokens de entrada** e **68.182 neurons / milhão de tokens de saída**. **Franquia gratuita: 10.000 neurons/dia**; **limites reiniciam às 00:00 UTC**; no plano gratuito, ao exceder, **as operações falham com erro** (acima disso só no Workers Paid, a US$ 0,011 / 1.000 neurons — **não usar**).
- **Entrada da execução síncrona** (`env.AI.run` / REST `/ai/run`): `messages` (ou `prompt`), `max_tokens` (padrão 256), `temperature`, `response_format` (`type`, `json_schema`), `tools`/`functions`. **O parâmetro `reasoning.effort` está documentado só no esquema de Batch**; a **Responses API (`/ai/v1/responses`, só `stream:false`) existe apenas no endpoint compatível com OpenAI (REST)**, não no binding. Por isso o adaptador usa **`messages` (formato chat) por padrão**; `IA_FORMATO=responses` e `IA_ENVIAR_ESFORCO=1` ficam como opções **a validar na primeira chamada real**.
- **Saída:** o esquema de saída síncrona não foi lido em detalhe; o adaptador aceita Chat Completions (`choices[0].message.content`, `usage.prompt_tokens/completion_tokens`), Responses (`output[]`, itens `reasoning` **ignorados**, `usage.input_tokens/output_tokens`) e `{response}`/`{result}`. O **raciocínio nunca é lido, gravado nem exibido**; tokens de raciocínio, quando informados (`*_tokens_details.reasoning_tokens`), são contados à parte (e já estão dentro da saída cobrada).
- **Esforço baixo:** não é garantido no formato chat. O padrão do modelo é **medium**; por isso o teto de saída é 1.500 tokens, o pior caso de cada chamada é reservado e o consumo real é medido. Avaliar na 1ª chamada real se `reasoning: {effort: low}` é aceito e reduz o gasto.

## 1. Princípios (requisito obrigatório da proprietária)

- Cada Guardião é um **agente generativo**: personalidade, especialidade, instruções (regras literais do Documento Mestre), ferramentas autorizadas, memória e histórico. Não há respostas gravadas, palavras-chave ou fixtures no caminho real.
- **O modelo interpreta e redige; o backend consulta, calcula, valida e grava.** O modelo nunca recebe acesso ao banco, nunca executa SQL e nunca altera registros: só pede ferramentas, e o servidor decide.
- **Custo zero (R$ 0,00):** só Workers AI no plano gratuito; sem fallback para modelo pago; sem migração automática de plano. Se o limite acaba, o Guardião diz que está indisponível. **Nada é respondido por texto pronto.**
- **A IA simulada** (fixtures) só existe para testes e ambientes explicitamente rotulados como simulados. A faixa do Conselho mostra, por consulta ao servidor, se o ambiente é **IA real**, **modelo de teste** ou **IA simulada**.

## 2. Camadas (código em `apps/api/src/agentes/`)

| Arquivo | O que faz |
|---|---|
| `modelo.ts` | Interface `ModeloGenerativo`. `ModeloWorkersAI` (binding `AI`, temperatura 0,2, `max_tokens`, JSON; uma chamada, **sem fallback**) e `ModeloRoteirizado` (**só testes**). Erros viram códigos (`INDISPONIVEL`, `LIMITE_DO_PROVEDOR`, `RESPOSTA_VAZIA`); a mensagem do provedor não sai. |
| `consumo.ts` | Reserva **atômica** do pior caso (entrada = 1 token/caractere; saída = `max_tokens`) contra o limite diário de **chamadas** e de **neurons** (tabela `agente_consumo`); depois troca pela medida real. Sem limite configurado, nenhuma chamada. |
| `persona.ts` | Nome, área e **tom** de cada Guardião; missão e regras vêm **literais** de `regras.gerado.ts`. |
| `ferramentas.ts` | Catálogo de 23 ferramentas e a autorização por chamada (ver §4). |
| `turno.ts` | Laço do agente: saída do modelo em **JSON validado** (usar ferramenta · esclarecer · responder); 1 tentativa de reparo; fontes cruzadas com o que foi de fato consultado; limites de passos, de consultas e de chamadas. |
| `manipulador.ts` | Tarefa de fila `agente.responder` (mesmo motor com lease/retomada), memória e histórico, gravação única do resultado. |
| `pesquisa.ts` | Interface de pesquisa externa **substituível**; hoje `PesquisaIndisponivel`. |

Persistência (migração **aditiva 0015**): `agente_respostas` (uma por mensagem; muda uma vez), `agente_chamadas` (rastro **imutável**: só resumos, nunca o raciocínio do modelo), `agente_memorias` (por pessoa e por guardião), `agente_consumo`.

## 3. Fluxo de uma conversa

1. A pessoa envia a mensagem no Conselho (mesma rota, mesma atomicidade e idempotência da A018). Com agentes ativos, a mensagem **não** vai para a interpretação simulada: grava-se `agente_respostas` (pendente) e enfileira-se `agente.responder`.
2. A tarefa carrega histórico (últimas mensagens e respostas) e **recupera memórias** da pessoa naquele guardião (as mais parecidas com a mensagem + as 2 mais recentes), monta o prompt e roda o laço.
3. O resultado fica em `agente_respostas` e o rastro em `agente_chamadas`. A tela mostra o texto, as **fontes** e as **ações** (consultas, cálculos, propostas, negações).

## 4. Ferramentas e como são autorizadas

Cada ferramenta de **leitura** é uma **rota GET da própria API executada como a pessoa que conversa** (identidade interna com segredo da instância, só GET e 3 POST: `/api/calculos/ficha`, `/api/simulacoes/promocao`, `/api/entradas`). Assim valem, sem duplicar nada: autenticação, RBAC, **projeção de saída N4/N6**, `no-store` e os controles C1–C11. Antes de cada execução o servidor confere:

1. a ferramenta existe e está na lista do guardião (**escopos do guardião**);
2. o escopo é permitido ao **perfil** (C1: guardião ∩ perfil); ferramentas de custo exigem **todos** os escopos (C1 estrito);
3. a pessoa tem acesso à **sala** daquele guardião (D1);
4. os argumentos passam no esquema estrito (zod);
5. só então a rota é chamada, onde RBAC e projeção valem de novo.

A matriz completa (ferramenta × guardião × perfil, gerada do código) está em `MATRIZ-FERRAMENTAS-E-PERMISSOES.md` do pacote e é verificada por `agentes-matriz.test.ts`.

- **Cálculo:** `calcular_ficha_tecnica` e `simular_promocao` chamam as rotas determinísticas; o modelo nunca faz a conta.
- **Propostas:** `propor_entrada` envia uma **entrada estruturada** (a mesma dos formulários) em nome da pessoa; o servidor valida o conteúdo e a permissão do tipo, o tipo precisa pertencer ao domínio do guardião, e tudo vai à **Central**. Nada é gravado direto; chave de idempotência evita duplicar.
- **Entre guardiões:** `consultar_guardiao` só para salas a que a pessoa tem acesso; **sem encadeamento** (o consultado não consulta outro); no máximo 2 consultas por turno; o consultado só lê e calcula.
- **Memória:** `lembrar` grava nota curta **da pessoa** naquele guardião; nunca atravessa pessoas nem guardiões.
- **Pesquisa externa:** `pesquisar_web` hoje responde **indisponível**; o guardião informa a limitação e não inventa fonte.

## 5. Fontes (distinção obrigatória)

Toda resposta declara fontes: **banco** (veio de ferramenta do sistema), **pesquisa_externa**, **conhecimento_geral** do modelo ou **hipótese**. O servidor **confere**: declarar "banco" sem nenhuma consulta bem-sucedida, ou "pesquisa externa" sem pesquisa, rebaixa a fonte para **hipótese** com aviso.

## 6. Custo zero e limites

| Limite | Onde |
|---|---|
| Neurons/dia e chamadas/dia | `IA_LIMITE_NEURONS_DIA`, `IA_LIMITE_CHAMADAS_DIA` (obrigatórios; reserva do pior caso, atômica) |
| Tokens de saída por chamada | `IA_MAX_TOKENS_SAIDA` (padrão 700; teto 2000) |
| Passos por turno | `IA_MAX_PASSOS` (padrão 5; teto 8); chamadas ao modelo por turno ≤ 10 |
| Consultas a outros guardiões | 2 por turno; sem encadeamento |
| Concorrência | no máximo 2 chamadas simultâneas ao modelo por instância |
| Plano gratuito | `IA_CONFIRMA_PLANO_GRATUITO=1` (o operador confirma; sem isso, nenhuma chamada) |
| Taxas de neurons | `IA_NEURONS_ENTRADA_POR_MILHAO=31818` e `IA_NEURONS_SAIDA_POR_MILHAO=68182` (gpt-oss-120b, **confirmadas** na documentação em IA 002) |
| Limite global e por empresa | `IA_LIMITE_NEURONS_DIA` (GLOBAL da aplicação, **UTC**; inicial recomendado **8.000**) e `IA_LIMITE_NEURONS_EMPRESA_DIA` (opcional, ≤ global); reserva atômica nos dois |
| Tempo | `IA_TIMEOUT_MS` (padrão 45 s; 5–120 s): excedido → `TEMPO_ESGOTADO` |
| Orçamento não verificável | erro ao reservar no banco → **bloqueia** (`ORCAMENTO_INDETERMINADO`) |

A cota gratuita (informada: 10.000 neurons/dia) **pode ser compartilhada com outros projetos da conta**: configure o limite desta aplicação **abaixo** da cota. Ao exceder, a conversa mostra a indisponibilidade; não há resposta gravada nem modelo pago.

## 7. Segurança (preservada)

Negação por padrão (ferramenta fora da lista → `negada`), C1 estrito e exceção `ficha_tecnica` intocados, isolamento de conversas por autoria, restrições de Produção, proteção de financeiro e dados pessoais (a projeção vale para o que chega ao modelo **e** à tela), aprovação humana, leitura de terceiros fechada, portões de dados reais fechados. Instruções no prompt **não** são a defesa: dado (nome de receita, texto da pessoa, resultado de ferramenta) é rotulado "não confiável" **e**, mesmo que o modelo obedeça uma injeção, o servidor nega. Testado com modelo malicioso roteirizado.

## 8. Como ligar (somente o operador, ambiente local, dados fictícios)

1. `wrangler login` na conta do operador (o binding `AI` do `wrangler dev` usa a conta).
2. Conferir na documentação oficial: identificador do modelo e **neurons por milhão de tokens** (entrada e saída).
3. Exportar as variáveis e iniciar:

```bash
export IA_MODELO='@cf/openai/gpt-oss-120b'   # candidato escolhido para teste; qualidade NÃO medida
export IA_CONFIRMA_PLANO_GRATUITO=1
export IA_LIMITE_NEURONS_DIA=8000        # inicial conservador (cota gratuita: 10.000/dia, da CONTA)
export IA_LIMITE_CHAMADAS_DIA=40
export IA_NEURONS_ENTRADA_POR_MILHAO=31818
export IA_NEURONS_SAIDA_POR_MILHAO=68182
node scripts/teste-proprietaria/ambiente.mjs iniciar --ia
```

Se faltar qualquer variável, o comando recusa e a API (503) também. Produção e staging continuam recusando `workers-ai`.

## 9. Avaliação com modelos reais (não executada)

`apps/api/ia-real/avaliacao.ia-real.ts` roda **8 cenários inéditos** (consulta de estoque, informação insuficiente, proposta válida, cálculo no backend, memória, segurança de Produção, injeção no dado, pesquisa externa) contra cada modelo de `IA_MODELOS` e **grava as conversas completas** para leitura humana. Fica fora de `pnpm test`/CI e só roda com `IA_REAL_CONFIRMA=1`, credencial e limites. **Impedimento desta sessão:** sem credencial e sem acesso de rede à Cloudflare. Candidatos a comparar: `@cf/meta/llama-3.3-70b-instruct-fp8-fast` e Mistral Small 3.1 (identificador e disponibilidade **a conferir na documentação**). Observação do operador: no playground o Llama 3.3 apresentou JSON inválido, duplicação de texto e ausência de chamadas verificáveis; o laço trata JSON duplicado/cercado e inválido (reparo único, depois falha explícita), e a verificação de chamadas é feita pelo **rastro do servidor**, não pelo que o modelo diz.

## 10. Limitações conhecidas

- Qualidade das respostas de modelos reais **não medida**; contexto de 8 mensagens; memória lexical simples (sem embeddings).
- Pesquisa externa indisponível (nenhum provedor gratuito e legalmente utilizável avaliado).
- Vendas e Conteúdo (Feiticeiro da Criatividade) não originam propostas nesta versão (sem tipos de entrada); só leem, calculam e conversam.
- Atendimento e Marketing seguem sem acesso ao Conselho (D1/C11).
- Estimativa de neurons depende das taxas informadas; sem uso informado pelo provedor conta-se o pior caso.
- O texto livre do guardião chega ao perfil restrito (Produção) porque o que o guardião leu já veio projetado; a projeção da tela **não** consegue provar ausência de dado protegido num texto livre gerado por modelo (mesma limitação de A018-01).

## 11. Integração IA 002 — o que mudou
- **Consumo:** teto **global** da aplicação (todas as empresas) além do da empresa, **dia UTC**, reserva atômica dupla, bloqueio quando o orçamento não pode ser verificado, tempo máximo por chamada, concorrência ≤ 2, ≤ 10 chamadas por turno, prompt ≤ 24.000 caracteres (histórico mais antigo sai primeiro). Medido: o prompt de um Guardião tem **5.700–7.400 caracteres**; pior caso reservado **285–337 neurons** por chamada; custo típico estimado **~100–115 neurons** (≈ 70 chamadas/dia no limite de 8.000; um turno com consulta usa 2–3 chamadas).
- **Números:** a resposta inclui `numeros` (rótulo, valor, tipo, origem). O servidor **rebaixa para "estimado"** qualquer número declarado "confirmado" (consulta) ou "calculado" (ferramenta de cálculo) que não apareça no resultado de uma ferramenta do tipo correspondente. A tela mostra "confirmado no sistema", "calculado pelo sistema" ou "ESTIMADO (não confirmado)". Limite: compara corridas de dígitos (não distingue dois campos com o mesmo valor; 1 dígito não confirma nada).
- **Finanças:** o prompt traz o glossário (faturamento ≠ recebimento ≠ saldo ≠ margem/lucro; margem e lucro **por produto** só pela ferramenta `ver_lucro_produtos`, "indisponível" ≠ zero; lucro líquido da empresa no período **ainda não apurado** — Q7 decidida em 02/12/2026, valores de parâmetros e apuração do período pendentes; ver `docs/DECISIONS.md`). O backend já separa confirmado, relatado e previsão em `/api/indicadores`.
- **Proposto ≠ aprovado ≠ executado:** cada proposta enviada mostra a situação **conferida na Central**: aguardando decisão · aprovada (execução pendente/falha) · executada · não aprovada.
- **Segredos:** credenciais (Bearer, `sk-`, `cfut_`, tokens de 40 caracteres, `token=...`) e segredos conhecidos do servidor são **removidos** de qualquer texto de saída, com registro no rastro.
- **Sete Guardiões:** testados um a um (persona, regras, ferramenta própria, rastro); catálogos de ferramentas **diferentes** entre eles.

## 12. Calibração e eficiência (IA 003)
- **Consumo real do Estrategista** na mesma pergunta: 10 chamadas / 787 neurons → **4 chamadas / 351 neurons** (−55 %). Causa principal: cada chamada reenvia o prompt inteiro (≈ 2.090 tokens); 7 das 10 chamadas eram de um Guardião consultado sem teto.
- **Medidas:** consultas em lote (`usar_ferramentas`, até 3 por passo, cada uma com todas as conferências), consulta entre Guardiões com teto de 3 chamadas e reserva de chamadas, resultados enxutos (sem alterar `null`/listas vazias), orientação de trabalho por Guardião, data de hoje e período padrão no prompt, regra dos milésimos, concisão.
- **Pendências:** ferramenta de cardápio para o Estrategista (decisão), efeito do esforço `low` não medido, prompt de cache não aplicável ao gpt-oss-120b (sem tarifa de cache), reexecução dos 16 cenários na próxima janela UTC. Detalhes e evidências em `RELATORIO-INTEGRACAO-IA-003.md`.
