# Ambiente remoto de testes da proprietária — roteiro definitivo (IA 004)

> ## ⚠️ ATUALIZAÇÃO (01/12/2026): decisão D1 = NÃO — o caminho com Cloudflare Access está SUSPENSO
> A proprietária **não autorizou cadastro de cartão** (o Zero Trust exige pagamento, mesmo no plano gratuito). As fases deste roteiro que dependem do Zero Trust/Access (0, 3 e o token com permissões de Access) **não serão executadas**. A autenticação alternativa **sem cartão** (passkey + sessão própria em D1) está analisada em `docs/AUTENTICACAO_REMOTA_ALTERNATIVAS.md`; **este roteiro será reescrito depois da decisão D6–D10 e de uma autorização de implementação**. O restante (Worker exclusivo, D1, limites gratuitos, desativação, riscos) continua válido.

> **Estado (01/12/2026): PREPARADO E TESTADO LOCALMENTE; NADA PUBLICADO E NENHUMA AÇÃO REMOTA EXECUTADA.** Este documento é o roteiro para quando você autorizar, passo a passo e em fases separadas. Nenhum Worker, banco, política de acesso, token ou segredo foi criado/alterado na Cloudflare; nenhuma migração remota foi aplicada; outros projetos da conta não foram tocados.

## 1. Em uma página
- **Para você (tablet, sem terminal):** só **3 coisas** pelo painel da Cloudflare — (1) ativar o *Zero Trust* gratuito, (2) criar **um token** com permissões marcadas numa lista e colá-lo no formulário seguro (como já fez), (3) no dia do teste, **abrir o endereço, digitar seu e-mail e o código recebido**. Todo o resto é feito pelo Claude Code, **uma fase por vez, só depois do seu "pode fazer"**.
- **Custo: R$ 0,00** — Workers Free, D1 Free, Access Free (até 50 usuários), Workers AI na franquia gratuita (limite interno 8.000 neurons/dia). **Atenção:** a Cloudflare **exige cadastrar uma forma de pagamento** para concluir o Zero Trust, mesmo no plano gratuito (sem cobrança). Veja a decisão D1.
- **Dados:** somente fictícios (empresa de teste marcada `ficticia`). Nenhum dado real.

## 2. Decisões que só você pode tomar
| # | Decisão | Padrão recomendado |
|---|---|---|
| **D1** | Aceita cadastrar uma forma de pagamento no Zero Trust (**exigida mesmo no plano Free; não há cobrança** se ficar no Free)? | Se **não** aceitar, o ambiente remoto **não é viável** com a proteção por e-mail; a alternativa é continuar só no computador (rede doméstica) |
| **D2** | Qual e-mail (1 a 3) pode entrar? | O seu; quem mais você indicar |
| **D3** | Nome do endereço (`encanta-doces-teste.<seu-subdomínio>.workers.dev`): o nome do Worker aparece na internet, **mas só abre com login** | Manter `encanta-doces-teste` |
| **D4** | Por quanto tempo fica no ar? | 7 dias (a validade do token); depois desativar (§9) |
| **D5** (opcional) | Permitir que o Claude valide a IA **sem** o seu login, com um "token de serviço" do Access? Exige código novo (identidade de serviço) e amplia a superfície de acesso | **Não**: você mesma faz o teste de 2 minutos no tablet e o Claude confere os resultados no banco |

## 3. O token de publicação (você cria; o Claude nunca vê o valor)
Painel Cloudflare → **Gerenciar conta → Tokens de API → Criar token → Token personalizado**. Os nomes dos menus podem variar levemente; as **permissões** abaixo são as da documentação oficial. Escopo: **somente esta conta**; **validade: 7 dias**.
| Permissão (grupo → item → nível) | Para quê |
|---|---|
| Conta → Workers Scripts → **Editar** | publicar/retirar o Worker `encanta-doces-teste` |
| Conta → D1 → **Editar** | backup, migrações e seed no banco `encanta-doces-test`; ler consumo |
| Conta → Workers AI → **Ler + Editar** | a IA (já existe no token atual) |
| Conta → Access: Apps and Policies → **Editar** | criar o aplicativo e a política de acesso por e-mail |
| Conta → Access: Organizations, Identity Providers, and Groups → **Editar** | ligar o login por **código no e-mail** (o *One-time PIN*) |
| Conta → Account Settings → **Ler** | ler o time e o subdomínio |
**Não** inclui analytics, DNS, zonas, e-mail, R2, KV nem nada de outros projetos. (Ler o **uso da franquia de IA** exigiria a permissão extra *Account Analytics → Ler*; **não será pedida sem autorização específica sua**.)
Depois: colar o token **só como texto** (sem "Bearer", aspas ou espaços) no formulário seguro de credenciais, como na vez anterior.

## 4. Roteiro por fases
Cada fase termina com uma verificação e tem reversão. **Nenhuma fase começa sem a autorização correspondente.**
| Fase | Quem | O que acontece | Autorização | Verificação | Reversão |
|---|---|---|---|---|---|
| **0** | Você | **Ativar o Zero Trust** (D1): painel → *Zero Trust* → escolher um nome de time (ex.: `encanta-doces`) → plano **Free** → dados de pagamento (sem cobrança) | sua decisão D1 | o painel Zero Trust abre | cancelar o plano no próprio painel |
| **1** | Você | **Criar o token** (§3) e colá-lo no formulário seguro | — | o Claude confirma que o token é válido (sem ver o valor) | revogar o token |
| **2** | Claude | **Somente leitura**: confirma o time, o subdomínio `workers.dev`, o D1 `encanta-doces-test` e que **não existe** Worker com o nome escolhido | — (leitura) | relatório do que existe | — |
| **3** | Claude | **Access ANTES do deploy**: liga o login por código no e-mail; cria o aplicativo (endereço `encanta-doces-teste.<subdomínio>.workers.dev`) com política **"permitir só estes e-mails"** (D2); anota o AUD | **A** | o aplicativo aparece no painel; política só com seus e-mails | apagar o aplicativo |
| **4** | Claude | **Backup do D1** (exportação) → aplicar as **migrações 0001–0016** (aditivas) → **seed fictício** (`apps/api/seed/remoto-teste.sql`) | **B** | contagem das tabelas; empresa de teste `ficticia = 1`; 4 usuários de teste | *Time Travel* do D1 (volta até 7 dias) |
| **5** | Claude | Define as variáveis: time, AUD, **e-mail → usuário de teste** (`ACESSO_USUARIOS`); coloca o ID real do D1 no ambiente | **C** | configuração válida (a API recusa tudo com 503 se algo faltar) | remover as variáveis (fecha tudo) |
| **6** | Claude | **Deploy** do Worker `encanta-doces-teste` (front de produção, sem seletor de perfil; URLs de pré-visualização desligadas) | **D** | `/api/saude` responde "ACCESS (TESTES)" só depois do login; sem login o Access barra e o servidor ainda exige o JWT | `wrangler delete` do Worker |
| **7** | Você | **Teste de 2 minutos**: abrir o endereço no tablet → e-mail → código → conversar com um Guardião | — | a conversa aparece | — |
| **8** | Claude | **Valida a IA e mede**: lê no D1 as respostas, o consumo (neurons e consultas ao banco) e erros; confere que nada excedeu os limites | **E** | tabela de resultados | desligar a IA (§9) |
| **9** | Você | Usa o roteiro `docs/TESTES_PROPRIETARIA.md` por até 7 dias | — | — | — |
| **10** | Claude | **Desativação** (§9) ao fim | — | endereço fora do ar | — |

## 5. O que VOCÊ faz no tablet (linguagem simples)
**Uma vez (≈ 15 min):**
1. Entre em *dash.cloudflare.com* com a sua conta. Toque em **Zero Trust** no menu. Escolha um nome para o time, o plano **Gratuito** e confirme (**vai pedir dados de pagamento; no plano gratuito não há cobrança**).
2. Toque no seu perfil → **Tokens de API** → **Criar token** → **Token personalizado**. Marque **exatamente** as 6 permissões da tabela do §3, escolha a **conta** e **validade de 7 dias**, e crie. Copie o texto do token **uma vez** e cole no formulário seguro que o Claude abrir. **Nunca** cole o token numa conversa.
3. Diga ao Claude quais **e-mails** podem entrar.
**No dia do teste:** abra o endereço que o Claude enviar → digite seu e-mail → abra o código no e-mail → digite → use.
**Para encerrar:** diga "pode desativar" (ou, se preferir fazer sozinha, Zero Trust → Access → Aplicativos → desativar o aplicativo).

## 6. O que o CLAUDE CODE faz (sem terminal para você)
Pela API da Cloudflare, com o token acima, **uma fase por autorização**: ler a conta; ligar o código por e-mail e criar o aplicativo/política do Access; exportar o D1, aplicar migrações e seed; definir variáveis; publicar o Worker; ler o D1 para conferir respostas e consumo; desativar. Se o `wrangler` não alcançar a rede da sessão, usa-se a API REST diretamente (sem mudar nada para você). Para **conferir o endereço de dentro da sessão** seria preciso liberar esse host na rede da sessão (**autorização de rede separada, opcional**); o teste essencial é o seu, no tablet.

## 7. O que já está pronto e testado localmente
- Autenticação `AUTH_MODE=access` com o **JWT do Access verificado no servidor** (assinatura RS256, emissor, AUD, validade, e-mail; perfil e empresa vêm do **banco**; `x-dev-*` ignorado) — 37+ testes.
- Worker exclusivo (`[env.remoto-teste]`): staging, binding de IA, D1 de testes (**ID substituível** — nada remoto é alcançado por engano), sem rotas/KV/R2/outros recursos, **sem URLs de pré-visualização**, `wrangler deploy --dry-run` OK (**174 KB**).
- Resposta do Guardião **sem esperar o Cron** (`waitUntil`), **controle de consumo de IA** (8.000/dia, reserva atômica) e **controle de consultas ao D1 por invocação** (§8).
- Seed fictício sem e-mails; desativação em passos.

## 8. Limites gratuitos e monitoramento
| Recurso (plano gratuito) | Limite | Situação |
|---|---|---|
| Workers AI | **10.000 neurons/dia** (reinicia 00:00 UTC); acima disso as operações **falham** (não cobram) | limite interno **8.000/dia** (global, por dia UTC) com bloqueio se não verificável; **a franquia da conta é compartilhada e não é legível pelo token**: conferir no painel *Workers AI → Uso* antes dos testes |
| Workers | 100.000 requisições/dia; **10 ms de CPU** por requisição; 50 subrequisições externas | **CPU só pode ser medida depois do deploy** (Fase 8); se estourar, otimizar |
| **D1** | 5 milhões de leituras e **100.000 gravações/dia**; 5 GB; **50 consultas por invocação** | **medido localmente**: uma conversa sem ferramenta usa ≈ 20 consultas; com 3 ferramentas em lote ≈ 39; com 4 ferramentas em série ≈ **54 (estouraria 50)**. **Implementado**: contador por invocação e `LIMITE_CONSULTAS_D1=45` — o Guardião é avisado, fecha a resposta com o que já sabe, e a fila para antes de estourar |
| Access | 50 usuários, gratuito | uso: 1–3 e-mails |
**Como acompanhar:** o Claude lê, no D1, `agente_consumo_global` (neurons e chamadas do dia), `agente_respostas` e `agente_chamadas` (erros) e relata na Fase 8 e em cada dia do teste. Você pode conferir o consumo de IA no painel (*Workers AI → Uso*) e o uso do Zero Trust (*Zero Trust → Logs*).

## 9. Desativação (reversível, sem apagar dados)
1. **Imediata:** Zero Trust → Access → Aplicativos → **desativar o aplicativo** (ou o Claude remove a política) → ninguém entra; mesmo sem o Access, o servidor exige o JWT (401).
2. **Só a IA:** remover o binding `AI` ou `AI_PROVIDER` → Guardiões indisponíveis, sem gasto.
3. **Retirar do ar:** `wrangler delete` do Worker `encanta-doces-teste` (autorização) — o D1 permanece.
4. **Limpar dados:** apagar as tabelas ou recriar o D1 de testes (autorização). *Time Travel* restaura até 7 dias.
5. **Encerrar acesso:** revogar o token no painel (Tokens de API → revogar) e, se quiser, cancelar o Zero Trust.

## 10. Riscos
| Risco | Mitigação |
|---|---|
| Endereço `workers.dev` conhecido na internet | login obrigatório no Access **e** JWT verificado no servidor (401 sem ele); URLs de pré-visualização desligadas |
| Cota de IA da conta usada por outros projetos | limite interno + checagem no painel antes; falha com mensagem honesta (sem cobrança) |
| 50 consultas ao D1 por invocação | contador + fechamento do turno + fila que para a tempo; reavaliar após as medições reais |
| CPU de 10 ms | medir na Fase 8; otimizar; sem plano pago sem autorização |
| Digitar dado real por engano | faixa "TESTES", empresa `ficticia = 1`, roteiro claro |
| Token com permissões amplas | só 6 permissões, só esta conta, 7 dias, revogável; nunca vai para o repositório |

## 11. Autorizações a conceder (nenhuma concedida)
**D1** (Zero Trust/pagamento) · **A** Access · **B** backup, migrações e seed remotos · **C** variáveis e e-mails · **D** deploy · **E** uso da IA no remoto · (opcionais) host de rede da sessão; *Account Analytics → Ler*; token de serviço (D5).
