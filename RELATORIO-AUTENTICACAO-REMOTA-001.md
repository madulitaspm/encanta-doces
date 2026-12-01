# Relatório — Autenticação remota 001 (passkey + sessão própria)

> **Resumo.** A autenticação por **passkey (WebAuthn) com convite individual de uso único e sessão própria em D1** está **implementada e testada localmente**: 1.353 testes automatizados (0 falhas, cobertura de linhas 97,4 %) e **24/24 verificações de integração** no **Worker real (workerd) + Chromium com autenticador virtual**. **Nada foi publicado**: sem deploy, sem migração remota, sem cartão, sem serviço pago, sem dado real, sem ampliar permissões. O Cloudflare Access foi **preservado e desativado**. A validação real dos Guardiões agendada (02/12 00:20 UTC) **não foi tocada**. **Nenhum controle é declarado auditado.**

## 1. Referência
- Repositório `madulitaspm/encanta-doces`; partida: `claude/integracao-ia-004` (commit `5d77d49`); **branch deste trabalho: `claude/autenticacao-remota-001`** (commit final no §10), criada num **worktree separado** para não alterar o checkout da validação agendada.
- Decisões: **D1** sem cartão · **D6** passkey + convite individual de uso único · **D7** compatibilidade dos aparelhos confirmada pela proprietária · **D8** dois aparelhos · **D9** GitHub só no futuro (não implementado) · **D10** Access preservado e desativado.

## 2. O que foi implementado
| Peça | Onde | Resumo |
|---|---|---|
| Migração **aditiva 0017** | `apps/api/migrations/0017_acesso_passkey.sql` | `acesso_usuarios`, `credenciais_acesso` (só chave pública), `convites_acesso` (só hash), `desafios_acesso`, `sessoes_web` (só hash), `tentativas_acesso`; nada existente alterado |
| Núcleo de sessões/convites/desafios/limitador | `apps/api/src/acesso/*` | token de 256 bits, só **SHA-256** no banco; consumo **atômico** (`UPDATE … WHERE usado_em IS NULL` + `changes`/`RETURNING`); limitador em D1 |
| **WebAuthn** | `passkey.ts` sobre `@simplewebauthn/server` 14.1.0 (e `@simplewebauthn/browser` 14.0.0 no front), **versões fixadas** | sem criptografia própria; origem/RP ID exatos, desafio do servidor, **UV obrigatória**, residente, **só ES256**, atestado `none` |
| Rotas `/api/acesso/*` | `rotas.ts` | 4 públicas (limitadas) + aparelhos, sair, sair-todos, revogar sessão/aparelho, convites, revogar-tudo de outra pessoa (só proprietária) |
| Modo `AUTH_MODE=sessao` | `config.ts`, `http/app.ts` | fail-closed: só `development/test` ou `staging` declarado como teste; origem https exata; cookie `__Host-`/`Secure`; perfil e empresa **do banco** |
| **CSRF e cabeçalhos** | `acesso/protecao.ts`, `apps/web/public/_headers` | escrita só com `Origin` igual; `Sec-Fetch-Site: cross-site` recusado; CSP (`default-src 'self'`…), `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, HSTS (https), `no-store` |
| **Access desativado** | `config.ts` | `AUTH_MODE=access` recusado sem `ACCESS_LEGADO_HABILITADO=1`; `wrangler` usa `sessao` |
| **Telas** | `apps/web/src/acesso/*` | entrada ("Entrar com a chave de acesso"), convite (`/convite#…`), **Aparelhos e acesso** (cadastrar outro aparelho, remover, encerrar sessões, sair); identidade visual existente (tokens, fontes, cores; nenhum mascote tocado; sem arte nova) |
| Ferramenta do operador | `scripts/acesso/operador.mjs` | gera **convite** (link + SQL só com o hash) e **revogar-tudo**; valida entradas; não acessa o banco |
| Teste E2E | `scripts/acesso/e2e-chromium.mjs` + `[env.local-sessao]` | Worker real + Chromium + autenticador virtual (WebAuthn real) |
| Documentação | `docs/AUTENTICACAO_REMOTA.md`, `docs/AMBIENTE_REMOTO_TESTES.md` (reescrito sem Access), `docs/DECISIONS.md` | instruções da proprietária, recuperação, roteiro de publicação |

## 3. Requisitos de segurança → prova
| Requisito | Prova |
|---|---|
| Implementação consolidada, sem cripto própria | só `@simplewebauthn/*`; `passkey.ts` apenas fixa a política |
| Origem, RP ID, desafio, assinatura, UV | 5 recusas de cadastro (origem, RP ID, UV, UP, tipo) e 5 de entrada (assinatura, origem, RP ID, UV, **contador regredindo**) |
| Uso único e atômico (convites e desafios) | **corrida** de dois cadastros com o mesmo convite → um vence (200/404); replay; desafio inventado/expirado/de outra finalidade |
| Só hash; nada em logs | teste varre **todas as tabelas e todos os `console.*`** sem achar convite/token; banco só tem chave pública e hashes |
| CSRF, reuso de desafio, **fixação de sessão**, tentativas abusivas | testes de `Origin`/`Sec-Fetch-Site`; cookie imposto pelo atacante nunca vira sessão; 429 após o limite; E2E no navegador |
| **Convite não concede permissão** | muda perfil entre emissão e uso → recusado; usuário inativo; outra empresa; só a proprietária convida outra pessoa |
| Recuperação com os dois aparelhos perdidos, **sem contornar a autenticação** | teste: operador revoga tudo → aparelhos/sessões antigos caem → **sem convite não há como cadastrar** → novo convite recadastra (também E2E) |
| Recusa por padrão | sem sessão **todas** as rotas de dados → 401; modo desligado → rotas inexistem; configuração incompleta → 503 |
| Integração com permissões existentes | Produção só vê o que o RBAC permite; `x-dev-*` ignorado neste modo; outra empresa isolada |
| Acessibilidade | axe sem violações nas telas de entrada, convite e aparelhos |

## 4. Resultados
- **`pnpm verificar` completo** (lint, formatação, tipos, testes com cobertura, build): **77 arquivos, 1.353 testes passaram, 1 ignorado (bateria real dos Guardiões), 0 falhas; `exit=0`**. Cobertura: **linhas 97,40 %**, ramos 87,41 %, funções 97,36 % (base: 1.284 testes; **+69**). Log: `verificar-ar001.log`.
- **Novos testes:** servidor `acesso-passkey.test.ts` (53), web `acesso.test.tsx` (16), ajustes em testes legados (rotas, configuração, build de produção, regras estáticas).
- **Integração local (workerd + Chromium, autenticador virtual): 24/24 OK** — cadastro do tablet por convite com passkey real, cookie `HttpOnly`/`SameSite=Strict` invisível ao JavaScript, 2º aparelho emitido pela tela, entrada diária, sair, convite reutilizado recusado, CSRF recusado, cabeçalhos/CSP, remover aparelho, **último aparelho protegido**, sair de todos, **revogação pelo operador** e **recuperação por novo convite**. Capturas (tablet 820×1180 e celular 390×844) e `resultado-e2e.json` em `evidencias-acesso/`.
- **Pacote do Worker:** ≈ **318 KB** compactado (limite gratuito 3 MB; era 174 KB); `wrangler deploy --dry-run` OK.
- **D1 (plano gratuito, 50 consultas/invocação):** autenticar uma requisição = **1 consulta**; entrada ≈ 9–12 (medido em teste); gravação do último uso só a cada ≥ 10 min.

## 5. Instruções para a proprietária
Resumo (texto completo em `docs/AUTENTICACAO_REMOTA.md` §4): confirmar **bloqueio de tela** e navegador atualizado no tablet e no celular → abrir o **link de convite** no tablet → **"Criar chave de acesso"** (digital/PIN) → em **Minha sessão → Aparelhos e acesso → "Adicionar outro aparelho"** gerar o link do **celular** (vale 15 min e uma vez) → no dia a dia, **"Entrar com a chave de acesso"**. Se perder **um** aparelho: remover pela tela no outro. Se perder **os dois**: avisar o Claude (§6 do plano).

## 6. Roteiro atualizado de publicação (nada executado)
Em `docs/AMBIENTE_REMOTO_TESTES.md`: token com **4 permissões** (Workers Scripts Editar, D1 Editar, Workers AI Ler+Editar, Account Settings Ler — **sem Zero Trust**) → leitura da conta → backup + **migrações 0001–0017** + seed fictício (**B**) → variáveis `ACESSO_ORIGEM` e ID do D1 (**C**) → deploy (**D**) → **convite do operador** → tablet cadastra → tablet gera convite do celular → validação da IA e medição de CPU/consumo (**E**) → uso por até 7 dias → desativação. Desativação imediata: revogar tudo (SQL) ou remover `ACESSO_ORIGEM`.

## 7. Riscos e limitações (honestos)
1. **Autenticador virtual não é aparelho real:** a compatibilidade com **o tablet e o celular reais** (Safari/Chrome, passkey no iCloud/Google) é a **decisão D7** da proprietária e só se confirma na publicação. Se o aparelho não suportar, a alternativa (GitHub) fica **não implementada** (D9).
2. **CPU de 10 ms** (Workers Free) **não medida**: workerd local não impõe o limite. A verificação ECDSA é leve, mas só o deploy dirá; plano de otimização, nunca de plano pago sem autorização.
3. **Dependências novas** (exigência de usar biblioteca consolidada): 2 pacotes diretos e ≈ 25 transitivos (`@peculiar/*`, `tiny-cbor`, `reflect-metadata`…), versões fixadas; aumentam a superfície de cadeia de suprimento e o pacote (318 KB). Recomenda-se revisão/auditoria independente e acompanhar avisos de segurança.
4. **Atestado `none`:** a confiança no cadastro vem do **convite**, não do fabricante do aparelho (adequado ao caso; não prova o modelo do dispositivo).
5. **Convite é um segredo em forma de link:** vai pelo canal autenticado do Claude/pela própria tela; vale 15 min e uma vez; vazamento do link antes do uso permite cadastrar um aparelho (por isso o curto prazo e o aviso de nunca compartilhar).
6. **Raiz de confiança = controle da conta Cloudflare/D1** (recuperação pelo operador); inevitável e igual ao requisito de publicar.
7. **Limitador por IP** (`cf-connecting-ip`): confiável atrás da Cloudflare; em execução local é "local". Janela fixa (pode permitir rajada na virada de janela).
8. Sem **teste de penetração** nem auditoria independente; a auditoria é do ChatGPT.
9. O ambiente remoto continua dependendo de **autorizações B–E** (nenhuma concedida); a franquia de IA da conta segue **não verificável** por API.

## 8. O que NÃO foi feito
Deploy; migração remota (0017 incluída); criação/alteração de recursos Cloudflare; novo token; cartão/pagamento; dados reais; login com GitHub; integração de pesquisa externa; ampliação de permissões de perfis (a matriz RBAC não mudou); alteração de outros projetos; alteração, horário ou orçamento da **validação real dos Guardiões** (gatilho `trig_016niSYz373YpaRyC12pokxy` intacto; checkout principal na branch `claude/integracao-ia-004`, sem modificações).

## 9. Próximas autorizações necessárias
1. **D7:** confirmar que tablet e celular têm bloqueio de tela e navegador atual.
2. Publicação, por fase: **B** (migrações 0001–0017 e seed no D1 de testes), **C** (variáveis/origem e usuários), **D** (deploy), **E** (IA no ambiente remoto); e a criação do **token** de 4 permissões pela proprietária.
3. (Opcional) host de rede da sessão para conferir o endereço; *Account Analytics → Ler*.
4. Auditoria independente (ChatGPT), incluindo a revisão das dependências.

## 10. Entrega
Branch **`claude/autenticacao-remota-001`**; pacote: este relatório, `docs/AUTENTICACAO_REMOTA.md`, `docs/AMBIENTE_REMOTO_TESTES.md`, evidências E2E (`evidencias-acesso/`), log de verificação, código-fonte e bundle.
