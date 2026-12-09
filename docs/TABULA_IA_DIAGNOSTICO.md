# Tábula: falha "Não foi possível avançar agora" (09/12/2026)

## Causa raiz
O Worker publicado roda com `AI_PROVIDER="nenhum"` (decisão da publicação privada: a verificação do script de publicação exige IA desligada junto com a autenticação por sessão). Sem IA, `POST /api/tabula/rodadas/:id/avancar` responde `409 AGENTES_DESATIVADOS`. Antes da correção, a convocação **criava a reunião** (`estado = aberta`) e só depois o passo seguinte falhava: a reunião ficava "Em andamento" sem poder responder, e a tela mostrava uma mensagem genérica. Não era problema de permissões, de rodadas nem dos Guardiões: **a IA real não está habilitada no ambiente publicado**.

## Correção (nesta branch, sem publicar)
* Servidor: `POST /api/tabula/rodadas` recusa com `409 AGENTES_DESATIVADOS` **antes** de gravar qualquer coisa (teste: nenhuma rodada nem fala é criada).
* Tela: a Tábula consulta `/api/agentes`; sem IA, mostra "A inteligência artificial não está habilitada neste ambiente… Nada é simulado" e desabilita "Convocar a Tábula". Se o servidor recusar, a mensagem é específica.
* As conversas individuais já informam honestamente (`IA_NAO_CONFIGURADA`).
* A reunião "em andamento" criada antes da correção permanece no histórico (é só leitura) e pode ser ignorada; nenhuma chamada de IA foi feita.

## Para os Guardiões responderem de verdade (não ativado)
Infraestrutura já existente: Workers AI (`@cf/openai/gpt-oss-120b`, plano gratuito, 10.000 neurons/dia, limite interno de 8.000/dia UTC, bloqueio quando o limite é atingido, sem cartão). Medição anterior (IA 002/003, dados fictícios): ≈ 5.080 neurons para 21 cenários, incluindo os sete Guardiões. Ativar exige alterar a política de publicação (hoje `AI_PROVIDER=nenhum` por teste) e uma nova publicação com o binding `AI` e as variáveis `IA_*` do `wrangler.toml`; **requer autorização expressa da proprietária** e conferência, no painel da Cloudflare, de que a conta está no plano gratuito sem cobrança por excedente. Enquanto isso, nenhum parecer é simulado.
