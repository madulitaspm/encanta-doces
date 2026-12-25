# Login pela identidade Cloudflare Access (aditivo, atrás de flag)

Objetivo: a cliente entra com a identidade individual da Cloudflare (Access). O Grimorium **não pede senha, código nem chave de acesso própria** nesse modo. Estado: implementado e testado localmente; **não publicado**, **não ativado**. Nenhuma política global do Zero Trust é alterada por este código.

## Como funciona
- O Access fica na frente do hostname e injeta o cabeçalho `Cf-Access-Jwt-Assertion`. O servidor **não confia no cabeçalho de e-mail**: valida o JWT (RS256 pelas chaves de `https://<equipe>.cloudflareaccess.com/cdn-cgi/access/certs`, `iss`, `aud`, `exp`, `nbf`, `sub`).
- Vínculo: `identidades_access (emissor, assunto) → usuario_id` (migração aditiva 0063). Depois do 1º acesso vale o **assunto**, não o e-mail.
- 1º acesso de conta que já existe: vincula só se o e-mail verificado do JWT corresponde a **exatamente uma** conta ativa ainda sem vínculo; senão 403 (`IDENTIDADE_DIVERGENTE`/`SEM_LICENCA`). Nunca cria administradora por e-mail. A Fundadora segue pelo ID interno (tabela `fundadora`).
- Cliente nova: só entra com **compra Hotmart aprovada e vigente** no e-mail verificado (`/api/acesso/access/entrar` → `onboarding` → `/concluir` cria empresa e proprietária, sem credencial de senha). Reembolso/cancelamento continua bloqueando (`ASSINATURA_INATIVA`) mesmo autenticada.
- A cada requisição o servidor exige o JWT **da mesma identidade** da sessão (cookie sozinho não basta; sem JWT = 401). Logout: `/api/acesso/sair` e depois `/cdn-cgi/access/logout` (a tela faz os dois).
- Webhook `/webhooks/hotmart` segue autenticado por Hottok e idempotente, sem login.
- Com `ACCESS_IDENTIDADE=1` e sem fallback, as rotas de senha, passkey, cadastro, convites, Google e recuperação da Fundadora respondem 404.

## Variáveis (cadastradas pela proprietária como segredos do Worker; sobrevivem aos deploys)
| Nome | Valor |
|---|---|
| `ACCESS_IDENTIDADE` | `1` liga o modo; ausente = nada muda |
| `ACCESS_TEAM_DOMAIN` | `<equipe>.cloudflareaccess.com` |
| `ACCESS_AUD` | AUD (64 hex) do aplicativo Access |
| `ACESSO_FALLBACK_LEGADO` | `1` só para rollback controlado (reabre senha/passkey) |

## Configuração exata no Cloudflare Zero Trust (a proprietária faz; este código não altera)
1. Zero Trust → Access → Applications → Add → **Self-hosted**, **um aplicativo só para o hostname de teste** `encanta-doces.<subdominio>.workers.dev` (caminho: tudo).
2. Policy 1 (Allow): quem pode entrar (provedor de identidade individual — e-mail com PIN ou Google). Sem regra de "Everyone".
3. Segundo aplicativo/regra **Bypass apenas para o caminho** `/webhooks/hotmart` (a Hotmart não faz login); a rota continua exigindo Hottok.
4. Copie o **AUD** do aplicativo e o domínio da equipe para `ACCESS_AUD` / `ACCESS_TEAM_DOMAIN`; defina `ACCESS_IDENTIDADE=1`.
5. Não altere políticas globais nem outros aplicativos (ex.: Euverso).

## Teste isolado em workers.dev
Teste primeiro só neste hostname, com uma conta existente e uma compra de teste. Verifique: sem login, a página redireciona ao Access; logada, entra no ambiente; com outra identidade, 403; reembolso de teste bloqueia.

## Como o publicador confirma privacidade sem burlar verificações
A fumaça `fumacaPrivada` (`--access-origem=https://<equipe>.cloudflareaccess.com`) faz requisições **anônimas** a `/`, `/api/saude` e `/api/pedidos` sem seguir redirecionamentos: todas precisam responder 30x para `/cdn-cgi/access/login/` da equipe informada; qualquer outra resposta **reprova** a publicação. Nenhum token é enviado.

## Rollback
1. Rápido: definir `ACESSO_FALLBACK_LEGADO=1` (reabre senha/passkey; sessão antiga vale sem JWT) ou remover `ACCESS_IDENTIDADE`.
2. Remover o aplicativo Access do hostname. A tabela `identidades_access` pode ficar (aditiva, sem efeito com a flag desligada). Nenhum dado é apagado.

## Limites conhecidos
Validação real (Access de verdade, e-mail, Hotmart) depende de configuração externa; as validações desta entrega são locais, com chaves geradas no teste.
