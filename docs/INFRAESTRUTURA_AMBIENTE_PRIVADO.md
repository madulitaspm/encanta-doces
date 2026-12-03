# Infraestrutura do ambiente privado de testes — alternativa definitiva via GitHub Actions

> **Estado (03/12/2026): PREPARADO, NADA EXECUTADO.** Nenhum deploy, migração remota, alteração na Cloudflare ou chamada de IA real foi feita nesta etapa. Cada fase exige autorização específica registrada ao disparar o workflow. Custo: **R$ 0,00** (Workers Free, D1 Free, Workers AI na franquia gratuita, GitHub Actions do repositório).

## 1. Por que mudar o mecanismo (erro 6111)
A Cloudflare respondeu **6111 — "Invalid format for Authorization header"** quando a credencial era injetada pelo proxy da sessão. Não se repete esse caminho. A alternativa:
- O token é guardado como **segredo do repositório** no GitHub (nunca em arquivo, nunca no chat).
- O script de publicação envia `Authorization: Bearer <token>` **por conta própria** depois de validar o formato **localmente** (`validarFormatoDoToken`): rejeita espaço, quebra de linha, aspas e o prefixo "Bearer" colados por engano, **sem imprimir o valor**. Se o formato estiver errado, o erro é explicado em português antes de qualquer chamada.
- O log redige o token; testes automáticos garantem que ele nunca aparece (`scripts/publicacao/publicar.test.mjs`).

## 2. O que a proprietária (ou quem administra o GitHub) configura uma única vez
1. **Cloudflare → Gerenciar conta → Tokens de API → Criar token personalizado**, só desta conta, validade **7 dias**, com **estas 4 permissões** (as mesmas de `AMBIENTE_REMOTO_TESTES.md` §2): Workers Scripts → Editar · D1 → Editar · Workers AI → Ler+Editar · Account Settings → Ler. Sem Access/Zero Trust, DNS, R2, KV nem pagamento.
2. **GitHub → Settings → Environments → New environment** com os nomes `ambiente-teste` e `ia-real`; em cada um ligar **Required reviewers** (a proprietária aprova cada execução) e restringir a branch `claude/conclusao-integral` (e `main`, só para publicação).
3. Em cada ambiente: **Secrets → `CLOUDFLARE_API_TOKEN`** (colar só o texto do token, sem aspas e sem a palavra Bearer) e **Variables → `CLOUDFLARE_ACCOUNT_ID`** = `217e9660ddf1641ce5d3c495ac9b0ecf`.
4. Para o Tavily (opcional e só depois de autorizado): segredo `TAVILY_API_KEY` no Worker (ver `PESQUISA_EXTERNA_TAVILY.md`).
Ao terminar os testes: **revogar o token** no painel da Cloudflare.

## 3. Procedimento de publicação (workflow `ambiente-teste`, manual)
Actions → **ambiente-teste → Run workflow**. Campos: `fase`, `executar` (desmarcado = **simulação sem rede**) e `autorizacao`. O workflow roda antes os testes do script e só publica `encanta-doces-teste` / D1 `encanta-doces-test`.
| Ordem | Fase | Código de autorização | O que faz |
|---|---|---|---|
| 1 | `verificar` | `AUTORIZADO-LEITURA` | **Somente leitura**: valida o token, a conta, o D1 e o subdomínio |
| 2 | `B` | `AUTORIZADO-B` | Ponto de restauração (Time Travel) → **migrações 0001–0022 pendentes** (aditivas) → **seed fictício** (`apps/api/seed/remoto-teste.sql`; empresa `ficticia = 1`) |
| 3 | `C` | `AUTORIZADO-C` | Calcula origem e variáveis (nada gravado na nuvem) |
| 4 | `D` | `AUTORIZADO-D` | Publica Worker + front, `workers.dev` **sem pré-visualização**, cron, confere `/api/saude` e 401 sem sessão |
| 5 | `convite` | `AUTORIZADO-C-CONVITE` | Grava só o **hash** do convite no D1 e mostra o link (uso único, 15 min) |
| 6 | `E` | `AUTORIZADO-E` | Sonda mínima de IA (1 chamada), respeitando o limite |
| — | `desativar` | `AUTORIZADO-DESATIVAR` | Desliga `workers.dev` e o cron; **nada é apagado** |
### 3.1 Estado das fases (decisão B01) e verificação pública (B02)
- **Onde fica o estado:** não mais em arquivo local (o Actions começa limpo a cada execução e o Git ignorava o arquivo). Cada fase concluída grava **uma linha** na tabela `publicacao_estado` do **próprio D1 de teste**: fase, **branch**, **commit (40 hex)**, conta/Worker/D1, `run_id`, **hashes** das entradas e do resumo e data/hora. **Sem segredos** (nem token, nem corpo de resposta). Alternativas descartadas: arquivo/artefato do Actions (expira, pode vir de outra execução) e cache (não confiável).
- **Regra de continuidade:** C exige B; D exige C; `convite` e E exigem D. A fase só avança se o registro anterior existir, for da **mesma branch autorizada, do mesmo commit e do mesmo ambiente**, tiver menos de **24 h** e hashes válidos. Ausente, inválido, vencido, de outro commit ou divergente ⇒ **interrompe** pedindo para refazer a fase anterior. Refazer B apaga C e D (nunca sobra estado velho). Em D/convite a configuração é **recomputada** (leitura) e comparada com o hash gravado em C.
- **Contexto da execução:** no Actions, a branch e o commit vêm de `GITHUB_REF`/`GITHUB_SHA` (a branch deve ser `claude/conclusao-integral`); localmente exige árvore Git limpa.
- **Fase D só termina bem se TUDO passar:** `workers.dev` habilitado e **pré-visualizações desligadas**; `/api/saude` = 200 com JSON `status:ok`; `/api/pedidos` **sem sessão = 401**; `/` = 200 em HTML. Falha de conexão (3 tentativas, só para 404/5xx de propagação), redirecionamento, corpo inválido ou tempo esgotado **reprovam**; nesse caso **nada é registrado como sucesso** e o convite continua bloqueado.
- **Workflow (B06):** roda só na branch `claude/conclusao-integral` (a `main` nunca executa). Dois trabalhos: `simulacao` (sem ambiente, **sem segredo**, sem rede) e `executar` (ambiente `ambiente-teste` com revisores, **código de autorização obrigatório**, token só no passo do script e mascarado nos logs); uma execução por vez.

Salvaguardas do script (inalteradas): alvo declarado idêntico ao acordado, lista fechada de operações da API, identidade confirmada antes de cada fase, abortar se o banco não for o de teste fictício.

## 4. Dados fictícios
Somente `apps/api/seed/remoto-teste.sql` (empresa de teste `ficticia = 1`, 4 usuários de teste). A faixa "Ambiente de testes · dados fictícios" é obrigatória na interface. Dado real **não** entra neste ambiente nem no GitHub.

## 5. Autenticação por passkey
Fluxo completo em `AUTENTICACAO_REMOTA.md`: convite de uso único (hash no D1) → "Criar chave de acesso" no **tablet** → "Adicionar outro aparelho" para o **celular** (dois aparelhos). Sessão `HttpOnly`/`SameSite=Strict`, CSRF, limitador, passkey recente para ações sensíveis. Recuperação com os dois aparelhos perdidos: só pelo operador, com convite novo (§5 do mesmo documento).

## 6. Backup e restauração
| Momento | Como | Observação |
|---|---|---|
| Antes de qualquer migração | A fase `B` cria o **marcador Time Travel** do D1 e o registra no log | restaura até **7 dias** |
| Exportação opcional | `wrangler d1 export encanta-doces-test --remote --output=backup.sql` (operador, com token) | o arquivo contém só dados fictícios; **não** vai para o GitHub |
| Restauração | `wrangler d1 time-travel restore encanta-doces-test --bookmark=<marcador>` (autorização específica) | **não é automatizada** nos workflows de propósito: é uma ação destrutiva |
| Conferência pós-restauração | rodar `verificar` e contar as tabelas | |

## 7. Desativação e recuperação
1. **Fechar o acesso na hora:** revogar tudo (SQL do operador) ou remover `ACESSO_ORIGEM` → a API passa a responder 503.
2. **Só a IA:** remover o binding `AI` ou `AI_PROVIDER` → Guardiões indisponíveis, sem gasto.
3. **Tirar do ar:** fase `desativar` (reversível) ou `wrangler delete` (autorização).
4. **Voltar ao ar:** repetir as fases `C` e `D`; os dados permanecem no D1.
5. **Encerrar:** revogar o token na Cloudflare e esvaziar os segredos do GitHub.

## 8. Controle dos limites gratuitos
| Recurso | Limite | Controle |
|---|---|---|
| Workers AI | 10.000 neurons/dia (00:00 UTC); falha ao exceder, sem cobrança | **teto interno 8.000/dia UTC** (global, atômico, tabela `agente_consumo_global`); o workflow de IA limita a 8.000 e **pula tudo** sem a confirmação do plano gratuito; a cota restante da conta **não é legível pelo token**: conferir no painel antes de disparar |
| Workers | 100 mil req/dia; 10 ms de CPU | medir na fase `E`/uso; limitador de tentativas |
| D1 | 5 mi leituras, 100 mil gravações/dia, **50 consultas/invocação** | `LIMITE_CONSULTAS_D1=45` e contador por invocação |
| Tavily (opcional) | 1.000 créditos/mês | contador mensal atômico (`pesquisa_consumo`), teto absoluto 900, padrão 800, só busca básica |
| GitHub Actions | franquia do repositório | workflows manuais, `timeout-minutes`, sem agendamento |

## 9. Validação com a IA real (workflow `validacao-ia-real`, manual)
- Executa `apps/api/ia-real/avaliacao.ia-real.ts` contra `@cf/openai/gpt-oss-120b` com **dados fictícios**; grava as conversas completas (artefato `resultado-ia-real`).
- Cobertura (cenários): os **sete Guardiões** individualmente, consulta aos dados, comunicação entre Guardiões, memória entre conversas, ensinamentos da proprietária, **Tábula e síntese do Sábio** (`tabula-sintese-sabio`), propostas pela Central, cálculos financeiros/Q7, isolamento de permissões, injeção de instruções, **recuperação de falha** (`recuperacao-de-falha`: o provedor falha uma vez).
- **Repetir só o que foi corrigido:** campo `cenarios` (ids ou grupos, ex.: `seguranca,tabula`). A bateria integral fica para o aceite final.
- **Regra de orçamento:** sem confirmar plano gratuito e cota → nenhuma chamada. Sem como comprovar o orçamento → suspender.
- **Estado nesta etapa: SUSPENSA.** Esta sessão não tem credencial Cloudflare utilizável (o mecanismo anterior falhou com 6111 e não foi repetido) nem como comprovar a cota do dia; por isso **nenhuma chamada real foi feita agora**. Os resultados reais anteriores (IA 002–004, dados fictícios) seguem documentados em `IA_GUARDIOES.md` e nos relatórios.
