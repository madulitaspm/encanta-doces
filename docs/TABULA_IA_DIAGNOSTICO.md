# Tábula: falha "Não foi possível avançar agora" (09/12/2026)

## Causa raiz
O Worker publicado roda com `AI_PROVIDER="nenhum"` (decisão da publicação privada: a verificação do script de publicação exige IA desligada junto com a autenticação por sessão). Sem IA, `POST /api/tabula/rodadas/:id/avancar` responde `409 AGENTES_DESATIVADOS`. Antes da correção, a convocação **criava a reunião** (`estado = aberta`) e só depois o passo seguinte falhava: a reunião ficava "Em andamento" sem poder responder, e a tela mostrava uma mensagem genérica. Não era problema de permissões, de rodadas nem dos Guardiões: **a IA real não está habilitada no ambiente publicado**.

## Correção (nesta branch, sem publicar)
* Servidor: `POST /api/tabula/rodadas` recusa com `409 AGENTES_DESATIVADOS` **antes** de gravar qualquer coisa (teste: nenhuma rodada nem fala é criada).
* Tela: a Tábula consulta `/api/agentes`; sem IA, mostra "A inteligência artificial não está habilitada neste ambiente… Nada é simulado" e desabilita "Convocar a Tábula". Se o servidor recusar, a mensagem é específica.
* As conversas individuais já informam honestamente (`IA_NAO_CONFIGURADA`).
* A reunião "em andamento" criada antes da correção permanece no histórico (é só leitura) e pode ser ignorada; nenhuma chamada de IA foi feita.

## IA real autorizada (09/12/2026) — ativada na próxima publicação
A proprietária autorizou, na mesma entrega da revisão visual, a IA real **somente** pelo Cloudflare Workers AI no plano gratuito:
* `AI_PROVIDER=workers-ai`, modelo `@cf/openai/gpt-oss-120b`, `IA_CONFIRMA_PLANO_GRATUITO=1`, teto interno **8.000 neurons/dia** (franquia gratuita: 10.000/dia, da CONTA) e **150 chamadas/dia**, taxas 31.818 / 68.182 neurons por milhão de tokens (entrada/saída), formato `chat` — em `[env.remoto-teste]` do `apps/api/wrangler.toml`. O binding `AI` é criado pela fase D.
* A política da publicação mudou de "IA desligada" para "IA só como acordado": a fase D recusa qualquer outro modelo, plano não confirmado ou teto acima de 8.000 (teste em `scripts/publicacao/publicar.test.mjs`).
* **Orçamento:** antes de CADA chamada reserva-se o pior caso (atômico no D1, `UPDATE … WHERE neurons_reservados + n <= limite`, global e por empresa); chamadas simultâneas não ultrapassam o teto; qualquer erro ao verificar o orçamento bloqueia a chamada; ao esgotar, os Guardiões respondem que o limite do dia foi atingido (sem simular).
* **Consumo da conta inteira:** o teto só enxerga esta aplicação. Outros sistemas da conta que usem Workers AI **não aparecem** no sistema; por isso o teto fica 2.000 abaixo da franquia. Conferir no painel da Cloudflare (Workers AI → uso).
* **Tela de acompanhamento:** Configurações → "Consumo da inteligência artificial" (só quem lê a auditoria): limite, usado (calculado), reservado, saldo, chamadas, renovação (00:00 UTC) e consumo por Guardião e por reunião do dia. Tokens = medidos pelo modelo; neurons = estimativa por tokens × taxa; nunca lidos da Cloudflare.
* **Evidência real pendente:** os testes automatizados usam modelo roteirizado. A prova de que os Guardiões respondem de verdade só existe depois da publicação, com a reunião "Como vender no verão?" (dados fictícios) e a retomada de uma reunião interrompida; o resultado será anexado ao relatório. Nada é declarado concluído antes disso.
