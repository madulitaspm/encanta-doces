# Ambiente remoto de testes da proprietária (tablet) — preparação e plano de publicação (IA 003)

> **Estado (01/12/2026): PREPARADO E TESTADO LOCALMENTE; NADA PUBLICADO.** Nenhum Worker, banco, política de acesso ou segredo foi criado/alterado na Cloudflare; nenhuma migração remota foi aplicada; nenhum outro projeto foi tocado. Tudo que exige a conta Cloudflare está em "Autorizações" abaixo.

## 1. O que a proprietária vai ver
Abrir um endereço no navegador do tablet → a Cloudflare pede o **e-mail** → chega um **código por e-mail** → digitar → o sistema abre (mesma interface, sem terminal). Faixa "TESTES — dados fictícios". Sete Guardiões com IA real (GPT-OSS 120B), limite diário de IA controlado. Não há seletor de perfil: o perfil é o da pessoa que entrou.

## 2. O que foi construído (e testado, sem rede e sem recurso remoto)
| Peça | Onde | Prova |
|---|---|---|
| **Autenticação `AUTH_MODE=access`**: o Worker **verifica no servidor** o JWT do Cloudflare Access (`Cf-Access-Jwt-Assertion`): assinatura RS256 com as chaves do time, emissor, AUD, validade (exp/nbf, tolerância de 60 s) e e-mail; só então mapeia o e-mail para um usuário **ativo** do banco. Perfil e empresa vêm do **banco**, nunca do token. | `apps/api/src/auth/access.ts`, `http/app.ts`, `config.ts` | `test/acesso-remoto.test.ts` (37 testes): token válido; sem token; cabeçalho `x-dev-*` ignorado; assinatura de outra chave; token adulterado; expirado; ainda não válido; AUD, emissor e kid errados; sem e-mail; e-mail fora da lista; usuário inativo; `alg: none`; HS256; rotação de chaves; cache; rede indisponível |
| **Configuração fail-closed**: `access` só com `APP_ENV=staging` + `AMBIENTE_TESTE_REMOTO=1` + time `*.cloudflareaccess.com` + AUD de 64 hex + lista de e-mails (1–10); IA simulada e rede local proibidas; produção segue 503. Qualquer variável faltando → API responde 503 (inclusive com token válido). | `config.ts` | idem |
| **Resposta do Guardião sem esperar o Cron** (`PROCESSAR_NA_REQUISICAO=1`, só no remoto): depois de uma escrita aceita, a fila é processada em segundo plano (`waitUntil`). | `worker.ts` | teste do Worker real em memória: conversa → mensagem → resposta do modelo → consumo contado no banco |
| **Configuração do Worker exclusivo**: `[env.remoto-teste]` (nome `encanta-doces-teste`, binding `AI`, D1 `encanta-doces-test`, cron de 10 min, limites de IA 8.000 neurons/dia e 60 chamadas). **Sem** `ACCESS_*`/e-mails e com **ID de D1 substituível** (placeholder): um deploy ou migração remota acidental fica fechado. `wrangler deploy --dry-run` OK: **174 KB** compactado (limite grátis 3 MB). | `apps/api/wrangler.toml` | `test/wrangler-remoto.test.ts` |
| **Seed fictício** (empresa de teste + 4 perfis; sem e-mails; idempotente). | `apps/api/seed/remoto-teste.sql` | teste de seed |
| **Isolamento dos demais projetos**: nome próprio do Worker, banco de testes próprio, nenhum binding compartilhado (sem KV/R2/filas), nenhuma rota/domínio, nenhuma variável de outro projeto. | `wrangler.toml` | teste estático |
| **Controle de consumo**: limite global/empresa por dia UTC, reserva atômica, bloqueio se não verificável (IA 002) — agora também no remoto. | `agentes/consumo.ts` | testes da IA 002/003 |

## 3. O que NÃO é possível provar localmente (precisa do ambiente real)
1. **Limite de 10 ms de CPU por requisição no Workers Free** (espera de rede não conta; JSON, criptografia e D1 contam). A verificação do JWT (RSA 2048) e o processamento do turno em `waitUntil` precisam ser **medidos** após a publicação; se estourar (erro 1102), otimizar — não migrar para plano pago sem autorização.
2. A configuração real do **Cloudflare Access** (aplicativo, política, AUD) e a entrega do código por e-mail.
3. A cota diária de IA é **da conta** (10.000 neurons); outros projetos podem consumi-la e o limite interno não os enxerga.

## 4. Plano de publicação (nenhum passo executado)
Quem executa: o engenheiro (Claude/humano) com o token; a proprietária **só abre o endereço**.
| # | Passo | Autorização necessária |
|---|---|---|
| 1 | Ativar o **Zero Trust** (plano gratuito, até 50 usuários) e criar o **aplicativo Access** do Worker, política "Permitir" **somente** os e-mails autorizados (método: código único por e-mail). Anotar `ACCESS_TEAM_DOMAIN` e o **AUD**. **Fazer ANTES do deploy.** | **A** — criar/alterar Zero Trust e Access na conta |
| 2 | Informar o **ID do D1 `encanta-doces-test`** (`05c31b44-c748-426e-a47a-3d6591482aaa`) no `wrangler.toml` do ambiente. | parte de **B** |
| 3 | **Backup/verificação** do D1 de teste (`wrangler d1 export`) e **aplicar migrações 0001–0016** (aditivas) + `seed/remoto-teste.sql`. | **B** — migrações e seed remotos |
| 4 | Definir os valores `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `ACESSO_USUARIOS` (e-mail=perfil de teste) como variáveis do Worker. | **C** — lista de e-mails autorizados |
| 5 | `wrangler deploy --env remoto-teste` (Worker `encanta-doces-teste`, assets do front de **produção** — sem seletor de perfil). | **D** — deploy |
| 6 | Verificar: sem login → bloqueado; com login → `/api/saude` = "ACCESS (TESTES)"; conversa com um Guardião; medir CPU e consumo. | **E** — uso do Workers AI nesse ambiente (já limitado a 8.000/dia) |
| 7 | Enviar à proprietária **somente o endereço** e o roteiro. | — |
Acordo de custo: Workers Free, D1 Free, Access Free, Workers AI na franquia gratuita ⇒ **R$ 0,00**; qualquer indício de cobrança interrompe o processo.

## 5. Desativação (reversível, sem apagar dados)
1. **Imediata:** no Zero Trust, **desativar/remover a política** (ou o app Access) → o Worker passa a recusar tudo (401) porque exige o JWT; ou retirar `ACESSO_USUARIOS` → 503.
2. **Desligar a IA:** remover o binding `AI` ou `AI_PROVIDER` → Guardiões indisponíveis (sem gasto).
3. **Retirar do ar:** `wrangler delete --name encanta-doces-teste` (somente com autorização); o D1 de teste permanece (exportar antes se quiser guardar).
4. **Limpar dados:** `DELETE` das tabelas ou recriar o D1 de teste — somente com autorização.
5. Revogar o token de API de 7 dias (expira em 08/12/2026) no painel.

## 6. Riscos e mitigações
| Risco | Mitigação |
|---|---|
| Endereço `workers.dev` acessível pela internet | O servidor **exige o JWT válido**; sem ele, 401. Access é a primeira barreira, a verificação no servidor é a segunda |
| E-mail errado na lista | Lista curta (1–10), conferida pela proprietária; reversível |
| Cota de IA da conta consumida por terceiros | Limite interno 8.000/dia + bloqueio se não verificável; checar o painel antes dos testes |
| CPU > 10 ms | Medir; otimizar; sem plano pago sem autorização |
| Dados reais digitados por engano | Faixa "TESTES", empresa marcada `ficticia = 1`, roteiro e termo claros; dados reais permanecem proibidos |
| Chaves do Access indisponíveis | Cache de 1 h; sem rede e sem cache → 401 (fail-closed) |
