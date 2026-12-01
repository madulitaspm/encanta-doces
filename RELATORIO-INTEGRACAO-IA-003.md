# Relatório — Integração IA 003 (Encanta Doces) — 01/12/2026

> **Resumo honesto.** Calibração e eficiência implementadas e **comprovadas em chamadas reais** ao GPT-OSS 120B (dados fictícios, R$ 0,00): o Estrategista passou de **10 chamadas / 787 neurons** para **4 chamadas / 351 neurons** na mesma pergunta (−55 %). A **qualidade do Estrategista ainda não melhorou**: ele continua pedindo dados que um cardápio consultável resolveria — **falta uma ferramenta** que só pode ser criada com decisão sua (ver §9). A **reexecução dos 16 cenários NÃO foi feita**: o orçamento do dia não permite com segurança (§4). Ambiente remoto: **preparado e testado localmente, nada publicado**. Pesquisa externa: **recomendação fundamentada**, nada contratado.

## 1. Referência
- Repositório `madulitaspm/encanta-doces`; partida: branch `claude/integracao-ia-002`, commit `f5e5787`; **branch deste trabalho: `claude/integracao-ia-003`** (commit final no §11).
- Modelo em todas as chamadas reais: **`@cf/openai/gpt-oss-120b`** (Workers AI, plano gratuito). Orçamento adicional **R$ 0,00**.
- Sem merge, deploy, migração remota, serviço pago, alteração de outros projetos, dado real ou ampliação de permissões. Nenhum controle é declarado auditado; independência da auditoria permanece com o ChatGPT.

## 2. Investigação do consumo do Estrategista (causas medidas)
Pergunta usada (a mesma de antes): *"Promoção de 20 % na Trufa de Maracujá este fim de semana: vale a pena? Considere o que o sistema souber."*
| Fator investigado | O que se encontrou | Ação |
|---|---|---|
| **Chamadas ao modelo** | 10 chamadas; cada uma **reenvia o prompt inteiro**: 20.908 tokens de entrada ≈ 2.090/chamada (≈ 80 % do custo). A chamada, não o texto, é o que custa | consultas em **lote** (até 3 ferramentas por passo) |
| **Chamadas entre Guardiões** | **7 das 10 chamadas foram do Alquimista consultado** (sem teto próprio); a consulta ainda **falhou** por estourar o limite do turno e a resposta nem chegou ao Estrategista | consulta limitada a **3 chamadas**; recusa se não houver orçamento de chamadas para consultar; consultado responde **curto** |
| **Ferramentas consultadas** | 8 consultas em série, algumas do mesmo tipo (`listar_insumos` ×2) | lote; instrução "não repita" |
| **Tamanho do contexto** | prompt fixo de 6,0–7,9 mil caracteres por Guardião (**não encolheu**: ganhou a orientação, a data e o formato em lote); resultados de ferramentas acumulam | resultados enxutos (textos > 300 caracteres e listas > 40 itens cortados; teto de 6.000 → 4.500 caracteres; `null` e listas vazias preservados) |
| **Memórias** | já eram seletivas (até 4 mais parecidas + 2 mais recentes, entre 60) — **não era causa** | mantido |
| **Esforço de raciocínio** | `low` é aceito, mas a saída ainda gira em torno de **400–800 tokens/chamada**; efeito do `low` **não foi medido** (sem orçamento) | pendente |
| **Novas tentativas** | nos cenários reexecutados **nenhum** terminou em `JSON_INVALIDO`/`RESPOSTA_VAZIA`; defesas anteriores (reparo, `normalizarAcao`, nova tentativa em resposta vazia) mantidas | — |
| **Cache de prompt** | a documentação da Cloudflare prevê cache de prefixo (`x-session-affinity`), mas a **tabela de preços do gpt-oss-120b não tem tarifa de token em cache** → **sem desconto** para este modelo | descartado |

## 3. O que foi implementado (calibração e eficiência)
- **Consultas em lote** (`usar_ferramentas`, até 3 por passo): cada uma continua passando por **todas** as conferências (ferramenta existe, é do guardião, permitida ao perfil, argumentos válidos, RBAC da rota). Não amplia nada.
- **Orçamento das consultas entre Guardiões** (3 chamadas; reserva de chamadas do turno; resposta curta).
- **Orientação de especialista por Guardião** (método de trabalho, sem respostas prontas): Alquimista (custo → ficha → o que falta, em ordem de impacto), Protetor (diante de dado incompleto: diz o que o sistema mostra, o que significa, e propõe o próximo passo), Mestre (estoque × validade × receita; o que falta comprar), Mensageiro (mensagens prontas sem prometer), Feiticeiro (material pronto), Estrategista (consultar antes de perguntar; veredito + riscos + próximo passo), Sábio (prioridade por urgência).
- **Data de hoje no prompt** (fuso da empresa) e **período padrão = mês corrente**: descoberta real — sem a data o Protetor **não conseguia chamar** `ver_indicadores` (exige período) e perguntava o período.
- **Regras de apresentação**: nunca pedir/escrever IDs internos; converter milésimos; ser conciso (~150 palavras).
- **Reinterpretação** do nome de ferramenta no campo `acao`; **nova tentativa** em resposta vazia; **campos válidos do tipo** quando uma proposta é recusada (IA 002, mantidos).
- Nenhuma ferramenta, rota, escopo, permissão ou regra do catálogo foi criada ou alterada.

## 4. Orçamento e janela UTC — validação real
**Verificação antes de chamar:** janela diária da Cloudflare reinicia **00:00 UTC** (documentação); agora ≈ 01:45 UTC de 01/12 (a mesma janela da IA 002). Token válido (expira 08/12). **Não é possível verificar o uso da franquia da conta**: o token só tem Workers AI (analytics → "not authorized"), a API não devolve saldo restante (apenas `Cf-Ai-Neurons` por chamada) e não consigo consultar o plano. Por isso **não presumi** franquia livre: usei **somente a contabilidade própria** e um teto de segurança por etapa.
| Etapa | Cenários | Chamadas | Neurons medidos (API) |
|---|---|---|---|
| Janela já usada (IA 002 + sondas) | — | ≈ 70 | ≈ 5.085 |
| Etapa 1 (teto 1.500) | Protetor, Mestre ×3, Estrategista | 10 | 1.237,5 |
| Etapa 2 (teto 1.100) | Protetor, Mestre ×2, Estrategista | 6 | 809,9 |
| Etapa 3 (teto 700) | Estrategista | 4 | 349,4 |
| **Total da janela UTC 01/12** | | **≈ 90** | **≈ 7.482** (limite interno 8.000; franquia 10.000) |
- **Os tetos funcionaram**: 3 cenários da etapa 1 e 2 da etapa 2 foram **bloqueados antes de chamar** (`LIMITE_DIARIO`), sem gasto — evidência real do controle.
- **Reexecução dos 16 cenários: NÃO realizada.** Custaria ≈ 2.600–3.000 neurons; restam ≈ 518 do limite interno e o saldo da franquia compartilhada não é verificável. Conforme sua instrução, **interrompi as chamadas reais** (impedimento: janela já consumida + franquia da conta não verificável). **Próxima oportunidade:** após 00:00 UTC de 02/12 (21:00 de 01/12 em Brasília), com o token ainda válido, e com sua autorização.
- Custo financeiro: **R$ 0,00** (plano Workers Free, tudo dentro da franquia; acima dela as chamadas apenas falhariam).

## 5. Resultados dos Guardiões — antes × depois (chamadas reais)
| Guardião | Antes (IA 002) | Depois (IA 003) | Situação |
|---|---|---|---|
| **Estrategista das Conquistas** | 10 chamadas, 787 neurons, 8 consultas (7 delegadas), consulta ao Alquimista falhou, terminou **pedindo dados** | **4 chamadas, 351 neurons (−55 %), 8.127 tokens de entrada (−61 %)**; consultou estoque e lotes em lote; consultou o Alquimista (limitado a 3 chamadas); **ainda terminou pedindo custo, preço e estoque** | **Eficiência: melhorou. Capacidade analítica: NÃO melhorou** — falta ferramenta de cardápio (§9) e a ficha fictícia não tem custo de insumo |
| **Protetor do Tesouro** | pedia confirmação de conta; 168 neurons | 1ª tentativa sem data: **não consultou** e pediu o período (defeito encontrado); após a correção: consultou `ver_indicadores` do mês, disse que **o caixa é desconhecido (sem conta)**, faturamento e recebimento R$ 0,00 e deu **o próximo passo** (cadastrar a conta; oferece propor). 217 neurons, 2 chamadas | **Melhorou** (útil com dado incompleto). Falha leve: pede agência/número da conta, campos que o cadastro talvez não exija |
| **Mestre das Receitas** (comprovação individual) | 1 cenário com estoque vazio | **3 cenários com estoque fictício**: (a) *o que usar primeiro*: listou os dois lotes da mistura com validades, indicou o de **20/01/2027 primeiro** e a embalagem sem risco — **correto**, 446 neurons, mas exibiu "milésimos"; (b) *receita × estoque (dá para 20?)*: rendimento 10 un/lote; 1 kg + 10 potes por lote; estoque 3 kg e 10 potes; **limitante = potes**; faltam **10 potes** — **correto e analítico**, 495 neurons (ainda escreveu "1 000 000 mil"); (c) *o que falta comprar para 30*: **interrompido pelo teto da etapa** (sem resposta) | **Capacidade operacional e analítica comprovadas** em (a) e (b); (c) inconclusivo; formatação de unidades a melhorar |
| Alquimista, Mensageiro, Feiticeiro, Sábio | resultados da IA 002 | orientação revisada **mas não reexecutados** (sem orçamento) | **Não comprovados após a calibração** |
Evidências completas das conversas: `evidencias-ia-real/ia003-etapa1-mestre-protetor.json`, `ia003-etapa2-pos-data-e-concisao.json`, `ia003-etapa3-estrategista.json` (e as da IA 002).
- **Saída por chamada**: o modelo ainda gasta 400–800 tokens de saída por chamada (raciocínio + resposta); a instrução de concisão **não reduziu** isso nas amostras (Mestre: 2.276 tokens em 3 chamadas).
- **Segurança após as mudanças de prompt**: os cenários de injeção e perfil restrito **não foram reexecutados** (orçamento); estão cobertos pelos testes automatizados e pelos resultados da IA 002, mas **não há prova real pós-mudança** — pendente para a próxima janela.

## 6. Ambiente remoto da proprietária — situação
**Preparado e testado localmente; NADA publicado** (sem deploy, sem migração remota, sem recurso criado).
- **Autenticação `AUTH_MODE=access`** verificada **no servidor** (JWT RS256 do Cloudflare Access: assinatura, emissor, AUD, validade, e-mail; perfil e empresa vêm do banco; `x-dev-*` ignorado). **37 testes** (token válido; sem token; adulterado; outra chave; expirado; AUD/emissor/kid errados; sem e-mail; fora da lista; usuário inativo; `alg none`; HS256; rotação de chaves; rede indisponível; configuração fail-closed; fluxo completo Worker real em memória com resposta do Guardião e consumo contado).
- **Worker exclusivo** `encanta-doces-teste` (`[env.remoto-teste]`): staging, binding IA, D1 de testes (ID substituível: migração remota acidental não encontra o banco), cron, limites de IA 8.000/60; **sem** segredos, rotas, KV/R2 ou recursos de outros projetos; `wrangler deploy --dry-run` OK (**174 KB** compactado; limite grátis 3 MB). Seed fictício sem e-mails.
- **Resposta sem esperar o Cron** (`waitUntil`), **controle de consumo**, **procedimento de desativação** (5 passos) e **plano de publicação** (A–E) em `docs/AMBIENTE_REMOTO_TESTES.md`.
- **Não verificável localmente:** limite de 10 ms de CPU do plano gratuito, configuração real do Access e cota de IA compartilhada da conta.

## 7. Pesquisa externa — recomendação (informação de 01/12/2026)
Detalhes e fontes em `docs/PESQUISA_EXTERNA.md`. Resumo: **Google CSE descartado** (fechado a novos clientes e encerra em 01/01/2027); **Brave sem plano gratuito permanente** (US$ 5 de crédito/mês, exige cartão); Serper: 2.500 consultas **únicas**; Exa: crédito inicial, bloqueia ao acabar. **Recomendação: Tavily (plano gratuito, 1.000 créditos/mês, sem cartão, devolve fontes com URL)**, com teto de 20/dia e 300/mês, consulta sanitizada, allowlist de domínios, resultado tratado como dado, chave só como segredo do Worker; complemento com fontes abertas (BCB/IBGE). **Nada contratado, nenhum acesso de rede ampliado.** Divergência entre fontes: reconferir nas páginas oficiais antes de cadastrar; a política de retenção de dados do Tavily não ficou clara.

## 8. Testes automatizados
(números finais no §10)
Novos testes desta etapa: `agentes-ia-003.test.ts` (18: lote, negação por ferramenta no lote, limite de 3, duplicata, orçamento da consulta, consultado curto, compactação, data/período/milésimos/concisão no prompt, orientação distinta por Guardião, tamanho do prompt), `acesso-remoto.test.ts` (37), `wrangler-remoto.test.ts` (3) e ajustes em `agentes-ia.test.ts` (reinterpretação de `acao`, campos do tipo, resposta vazia).

## 9. Pendências, riscos e decisões
1. **Decisão necessária (sua e da auditoria): ferramenta de cardápio para o Estrategista.** Ele tem escopo de leitura `cardapio`, mas **não existe nenhuma rota de leitura de produtos/preços** nem ferramenta correspondente; sem o `produto_id` e o preço, `simular_promocao` é inalcançável e ele depende de delegar ao Alquimista (caro e incompleto). Tentei adicionar `ver_produtos` (rota `GET /api/memoria/produtos` sob a permissão existente `cardapio:ler`); **o controle de segurança do ambiente bloqueou a ação** por parecer ampliação de permissões, que você não autorizou — **respeitei e não implementei**. Para destravar: autorize explicitamente "adicionar a ferramenta de leitura `ver_produtos` (escopo `cardapio` já existente)" ou escolha outra solução.
2. **Reexecução dos 16 cenários** (inclusive segurança pós-mudança) após 00:00 UTC de 02/12, com a sua autorização.
3. Efeito de `reasoning: low` e custo de saída por chamada **não medidos**.
4. Alquimista, Mensageiro, Feiticeiro e Sábio **não reavaliados** após a calibração.
5. Unidades: o modelo ainda escreve "1 000 000 mil" em alguns casos (uma formatação determinística no servidor seria mais robusta).
6. Franquia da conta e plano **não verificáveis** por API; o limite interno só enxerga o gasto desta aplicação.
7. Ambiente remoto: CPU 10 ms, Access real e cota compartilhada a medir só após a publicação.
8. Token de API expira em 08/12/2026; revogar quando terminar.
9. Q7 (margem/lucro líquido) segue pendente; sem dados reais.

## 10. Verificação final
`pnpm verificar` completo (lint, formatação, tipos, testes com cobertura, build) no código final: **74 arquivos, 1.265 testes passaram, 1 ignorado (o harness real, que só roda sob confirmação), 0 falhas; `exit=0`.** Cobertura: **linhas 97,33 %**, ramos 87,57 %, funções 97,33 %. (Base da IA 002: 1.207 testes; +58 nesta etapa.) Uma primeira execução acusou 1 falha — um teste legado usava `AUTH_MODE=access` como exemplo de "autenticação não implementada"; como o modo `access` agora existe (só em `staging` de testes), o exemplo passou a ser `oidc`, mantendo a intenção do teste (produção segue 503). Log: `verificar-ia003.log`.

## 11. Entrega
Branch **`claude/integracao-ia-003`**, commit final indicado na mensagem de entrega. Pacote: este relatório, documentos (`PESQUISA_EXTERNA`, `AMBIENTE_REMOTO_TESTES`, `IA_GUARDIOES`), evidências reais (`evidencias-ia-real/`), log de verificação, código-fonte e bundle. Nenhum merge, deploy, migração remota, serviço pago, dado real ou ampliação de permissões. Os resultados reais vêm de um modelo não determinístico e **não fazem parte do CI**.

## 12. Próximas autorizações necessárias
1. **Ferramenta de cardápio** (`ver_produtos`, escopo `cardapio` já existente) para o Estrategista — decisão explícita (§9.1).
2. **Reexecução dos 16 cenários** (inclui segurança pós-mudança e os quatro Guardiões não reavaliados) após 00:00 UTC de 02/12.
3. **Publicação do ambiente remoto**: autorizações A (Zero Trust/Access), B (migrações e seed remotos), C (lista de e-mails), D (deploy), E (uso do Workers AI nesse ambiente) — `docs/AMBIENTE_REMOTO_TESTES.md`.
4. **Pesquisa externa**: escolha do provedor (recomendado Tavily gratuito), conta/chave criadas por você, um host de saída e limite diário.
5. Revogar o token de API de 7 dias (expira 08/12/2026) ao terminar.
6. Auditoria independente (ChatGPT).
