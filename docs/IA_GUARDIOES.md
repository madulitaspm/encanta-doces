# Inteligência real dos Guardiões (Workers AI) — arquitetura, limites e como ligar

> **Estado honesto:** a integração está **implementada e testada com modelo roteirizado de teste** (`simulado: true`). **Nenhuma chamada a modelo real foi feita** nesta sessão: não havia credencial, e a rede da sessão não alcança a Cloudflare. A qualidade de qualquer modelo real **não foi medida** e precisa ser validada pela auditoria independente e pela proprietária. O modelo definitivo **não foi escolhido**.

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
| Taxas de neurons | `IA_NEURONS_ENTRADA_POR_MILHAO` e `IA_NEURONS_SAIDA_POR_MILHAO`: **informadas pelo operador a partir da documentação oficial** (esta sessão não conseguiu lê-la; nenhum número foi presumido) |

A cota gratuita (informada: 10.000 neurons/dia) **pode ser compartilhada com outros projetos da conta**: configure o limite desta aplicação **abaixo** da cota. Ao exceder, a conversa mostra a indisponibilidade; não há resposta gravada nem modelo pago.

## 7. Segurança (preservada)

Negação por padrão (ferramenta fora da lista → `negada`), C1 estrito e exceção `ficha_tecnica` intocados, isolamento de conversas por autoria, restrições de Produção, proteção de financeiro e dados pessoais (a projeção vale para o que chega ao modelo **e** à tela), aprovação humana, leitura de terceiros fechada, portões de dados reais fechados. Instruções no prompt **não** são a defesa: dado (nome de receita, texto da pessoa, resultado de ferramenta) é rotulado "não confiável" **e**, mesmo que o modelo obedeça uma injeção, o servidor nega. Testado com modelo malicioso roteirizado.

## 8. Como ligar (somente o operador, ambiente local, dados fictícios)

1. `wrangler login` na conta do operador (o binding `AI` do `wrangler dev` usa a conta).
2. Conferir na documentação oficial: identificador do modelo e **neurons por milhão de tokens** (entrada e saída).
3. Exportar as variáveis e iniciar:

```bash
export IA_MODELO='@cf/meta/llama-3.3-70b-instruct-fp8-fast'   # candidato; NÃO aprovado
export IA_CONFIRMA_PLANO_GRATUITO=1
export IA_LIMITE_NEURONS_DIA=3000        # exemplo: abaixo da cota da conta
export IA_LIMITE_CHAMADAS_DIA=40
export IA_NEURONS_ENTRADA_POR_MILHAO=<valor da documentação>
export IA_NEURONS_SAIDA_POR_MILHAO=<valor da documentação>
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
