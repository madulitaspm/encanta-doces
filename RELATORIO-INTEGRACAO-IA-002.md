# Relatório — Integração IA 002 (Encanta Doces)

> ## ⚠️ INTEGRAÇÃO NÃO CONCLUÍDA
> **Nenhuma chamada generativa real foi comprovada.** A credencial da Cloudflare salva na sessão é **recusada** pela API (`Invalid request headers` / código 6111 *Invalid format for Authorization header*, reproduzido de novo na última verificação). Nada foi simulado como se fosse real. Tudo o que está testado foi testado com **modelo roteirizado de teste**.

## 1. Referência
- Repositório `madulitaspm/encanta-doces`; base `claude/conclusao-operacional` (`b320353`, 1.174 testes, 97,23 %).
- Branch de trabalho: **`claude/integracao-ia-002`**; commit final dos documentos: **`6255ba3`** (este relatório entra em commit seguinte, no mesmo branch).
- Sem merge, deploy, migração remota, serviço contratado, dado real, ampliação de permissões ou alteração de outros projetos. Controles bloqueados (C10, leitura de terceiros, portões do front-end) continuam bloqueados. **Nenhum controle é declarado auditado.**

## 2. Documentação oficial conferida (developers.cloudflare.com)
`@cf/openai/gpt-oss-120b`: 128 k de contexto; function calling sim; raciocínio low/medium(padrão)/high, **não desligável**; **31.818 / 68.182 neurons por milhão de tokens (entrada/saída)**; **10.000 neurons/dia grátis, reinício 00:00 UTC**; acima disso, no Workers Free, as operações falham. Execução síncrona usa `messages`, `max_tokens`, `temperature`, `response_format`, `tools`; `reasoning.effort` só está documentado no esquema de Batch; Responses API só no endpoint compatível com OpenAI (REST). **Premissa corrigida:** o padrão do adaptador passou de Responses para **chat**.

## 3. O que mudou (resumo)
| Área | Mudança |
|---|---|
| Adaptador | Formatos chat e Responses, saída em vários formatos aceitos, **raciocínio nunca lido/gravado/exibido**, tokens de raciocínio contados, timeout (`TEMPO_ESGOTADO`), uso ausente → pior caso |
| Consumo | Limite **global** da aplicação (`IA_LIMITE_NEURONS_DIA`, recomendado 8.000) + limite por empresa; **dia UTC**; reserva atômica dupla antes da chamada; compensação; erro de banco → `ORCAMENTO_INDETERMINADO` (bloqueia); migração aditiva **0016** |
| Confiabilidade | Números citados (`numeros`) conferidos contra resultados das ferramentas — sem prova viram "estimado"; glossário financeiro (faturamento ≠ recebimento ≠ saldo ≠ margem; margem/lucro líquido indisponíveis, Q7); proposto ≠ aprovado ≠ executado (situação lida da Central); redação de segredos; teto de prompt 24.000 caracteres |
| Front-end | Conselho mostra números e sua natureza, situação real da proposta e novos motivos de indisponibilidade; sem cálculo no front |
| Harness real | `apps/api/ia-real/` (fora do CI): sete Guardiões individualmente + cenários transversais (informação insuficiente, proposta válida, memória, entre Guardiões, segurança, injeção em instrução e em dado, pesquisa externa, estimado × confirmado); orçamento global da avaliação (8.000 neurons / 60 chamadas); só roda com `IA_REAL_CONFIRMA=1` |
| Documentos | `docs/IA_GUARDIOES.md` (§0 e §11), `docs/PESQUISA_EXTERNA.md`, `docs/AMBIENTE_REMOTO_TESTES.md`, `DECISIONS.md`, `PROJECT_STATUS.md` |

## 4. Resultados de testes (head `6255ba3`, `pnpm verificar` completo: lint, formatação, tipos, testes, cobertura, build)
- **71 arquivos, 1.204 testes passaram, 1 ignorado (o harness real), 0 falhas.** Saída `exit=0`; build do front-end concluído.
- **Cobertura: linhas 97,27 %; statements 97,27 %; funções 97,38 %; ramos 87,21 %.**
- Log completo: `verificar-ia002.log`.
- Verificação adicional: o harness real roda como "ignorado" sem confirmação explícita (18 cenários ignorados) — não gasta nada por engano.

## 5. Evidência de chamadas reais
**Nenhuma.** Verificação de token: `GET /client/v4/user/tokens/verify` → erro 6111. Nenhum neuron consumido por esta integração.
- **Modelo realmente usado em chamadas reais:** nenhum. Em testes: `ModeloRoteirizado` (simulado). Alvo: `@cf/openai/gpt-oss-120b`.
- **Consumo medido:** nenhum (o painel Cloudflare permanece em 0/10.000 pelo que a proprietária informou; não verifiquei).
- **Consumo estimado (não medido):** prompt de um Guardião 5.700–7.400 caracteres; pior caso reservado ≈ **285–337 neurons/chamada**; típico ≈ **100–115**; um turno com consulta ≈ 2–3 chamadas → ~70 chamadas/dia dentro de 8.000. Se o raciocínio *medium* encher o teto de 1.500 tokens de saída, o custo se aproxima do pior caso (~15–25 chamadas/dia por esse cálculo).

## 6. Situação individual dos sete Guardiões
Todos: persona, regras, catálogo de ferramentas próprio e rastro **testados no backend com modelo roteirizado**; **qualidade com modelo real: não medida**.
| Guardião | Testado (roteirizado) | Real |
|---|---|---|
| Alquimista do Lucro | sim | não comprovado |
| Protetor do Tesouro | sim | não comprovado |
| Mestre das Receitas | sim | não comprovado |
| Mensageiro dos Encantos | sim | não comprovado |
| Feiticeiro da Criatividade | sim | não comprovado |
| Estrategista das Conquistas | sim | não comprovado |
| Sábio do Tempo e da Memória | sim | não comprovado |

Os testes reais exigidos (conversa natural, raciocínio financeiro apoiado em backend, memória persistente, consulta de contexto, JSON estruturado válido, chamadas de ferramenta reais, comunicação entre Guardiões, segurança/permissões, criação de proposta, limites de consumo, falhas, cada Guardião) **estão preparados e não executados**.

## 7. Problemas encontrados e corrigidos
Premissa errada de formato (Responses → chat); limite apenas por empresa (agora global); dia local vs UTC; ausência de bloqueio quando o orçamento não é verificável; números sem prova apresentados como confirmados; segredos possíveis em texto de saída; proposta mostrada sem a situação real; chave `crypto.randomUUID()` no escopo global (inviável em Workers) → segredo preguiçoso.

## 8. Limitações restantes
- **Nenhuma validação com modelo real**: formato de saída real, aceitação de `reasoning.effort` em execução síncrona, consumo real, qualidade em pt-BR, taxa de JSON válido — tudo **a medir**.
- Raciocínio padrão *medium* não desligável; pode consumir muito da saída.
- Conferência de números compara sequências de dígitos (não distingue campos de mesmo valor).
- Cota gratuita é da **conta**: o limite interno não enxerga consumo de outros projetos.
- Pesquisa externa: indisponível (só avaliada). Ambiente remoto: só planejado. Q7 (margem/lucro líquido) pendente.
- Sem autenticação de produção; seletor de perfil continua só de teste.

## 9. Pesquisa externa e ambiente remoto
`docs/PESQUISA_EXTERNA.md`: opções, limites (a reconferir — sem acesso à rede aberta), segurança, recomendação (manter desligada; depois fontes oficiais abertas; depois Brave/Tavily gratuitos com autorização). `docs/AMBIENTE_REMOTO_TESTES.md`: Worker exclusivo + assets + D1 `encanta-doces-test` (05c31b44-c748-426e-a47a-3d6591482aaa) + Cloudflare Access por e-mail; exige código novo (validação de JWT do Access), medir CPU de 10 ms, e autorizações específicas.

## 10. Próxima ação necessária da proprietária
1. **Criar um novo token de API da Cloudflare** com permissão *Workers AI* (Read/Edit) e salvá-lo no formulário de credencial para `api.cloudflare.com` **colando somente o texto do token** — sem "Bearer", sem aspas, sem espaço ou quebra de linha. (Alternativa: informar o ID da conta e usar um token com escopo mínimo.)
2. Autorizar a **bateria real limitada** (≤ 8.000 neurons/dia, dados fictícios). Comando: `IA_REAL_CONFIRMA=1 IA_LIMITE_NEURONS_DIA=8000 IA_NEURONS_ENTRADA_POR_MILHAO=31818 IA_NEURONS_SAIDA_POR_MILHAO=68182 pnpm exec vitest run --config apps/api/ia-real/vitest.config.ts`.
3. **Separadamente**, autorizar (ou não) deploy, migração remota e acesso remoto.
Auditoria independente continua sendo responsabilidade do ChatGPT.
