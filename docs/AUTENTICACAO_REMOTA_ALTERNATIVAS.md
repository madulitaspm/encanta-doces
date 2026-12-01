# Autenticação do ambiente remoto de testes sem Cloudflare Access — análise e plano técnico (IA 004, 01/12/2026)

> **ATUALIZAÇÃO:** as decisões D6–D10 foram tomadas e a opção recomendada (**passkey + sessão própria**) foi **implementada localmente** — ver `docs/AUTENTICACAO_REMOTA.md`. O texto abaixo é a análise original.
> **Somente análise e plano.** Nada foi implementado, publicado, migrado ou contratado; nenhuma permissão foi ampliada. A validação real dos Guardiões agendada (02/12 00:20 UTC) **não foi alterada**.
> **Decisão D1 da proprietária: NÃO cadastrar cartão nem qualquer forma de pagamento.** O Zero Trust (e, portanto, o Cloudflare Access) exige dados de pagamento mesmo no plano gratuito (documentação oficial de *Zero Trust setup*), então **está descartado**.

## 1. Requisitos (da proprietária)
Gratuito e sem cartão · acessível pelo navegador do tablet · autenticação **individual** e segura · sessões **protegidas e revogáveis** · identidade e permissões **validadas no servidor** · compatível com **Workers Free e D1 Free** · isolado dos demais projetos · **sete Guardiões preservados** · **nenhuma exposição pública dos dados**.

## 2. O que o projeto já tem e será reaproveitado
| Já existe | Reaproveitamento |
|---|---|
| Hono + `autenticado`/`permissao` + RBAC por perfil + filtro de saída (N4/N6) | a identidade muda de **origem** (token do Access → sessão própria); **todo o resto não muda** |
| `carregarUsuario`/`usuarios` (D1: perfil, empresa, `ativo`) | perfil e empresa continuam vindo do **banco**; `ativo = 0` revoga na hora |
| `AUTH_MODE` + `validarConfiguracao` fail-closed, ambiente `staging` + `AMBIENTE_TESTE_REMOTO` | nova opção de modo (ex.: `sessao`), mesma disciplina de recusa (503) |
| WebCrypto já usado em `auth/access.ts` (RSA) e no cookie do acesso de teste local (HMAC) | ECDSA P-256 e SHA-256 existem no Workers (`crypto.subtle`, `timingSafeEqual`) |
| Cookie `HttpOnly` + `SameSite=Strict` do acesso de teste local; limitador de tentativas | evoluir para sessão por usuário em D1 e limitador em D1 |
| Front-end React com `SessaoProvider`, build de produção **sem** seletor de perfil | só acrescenta a página de entrada |
| `[env.remoto-teste]`, Worker exclusivo, D1 de testes, `preview_urls = false`, contador de consultas ao D1 | inalterados |
| Agentes: identidade interna própria (`x-agente-interno`) | **não depende** da autenticação do navegador; Guardiões seguem funcionando |
O código do Access (IA 003) fica **dormente e testado** (não é usado sem `AUTH_MODE=access`); pode ser removido depois se a proprietária preferir.

## 3. Alternativas avaliadas
| # | Alternativa | Gratuita sem cartão? | Individual e revogável? | Segurança | Complexidade / manutenção | Veredito |
|---|---|---|---|---|---|---|
| A | **Cloudflare Access** (OTP por e-mail) | **Não** — exige pagamento | sim | alta | baixa | **Descartada (D1)** |
| B | **Passkey (WebAuthn) + sessão própria em D1**, cadastrada por **convite de uso único** | **Sim** | **Sim** (por credencial e por sessão) | **Muito alta**: sem senha, resistente a phishing, só a chave pública no servidor | **Média** (~300 linhas de servidor + 1 página; sem dependência nova) | **RECOMENDADA** |
| C | **Convite de uso único → sessão por aparelho** (sem 2º fator) | Sim | Sim | Média: quem roubar o aparelho desbloqueado ou o cookie entra | **Baixa** | Boa **etapa inicial** e base do B; sozinha é mais fraca |
| D | **Senha + TOTP** | Sim | Sim | Alta, mas senha/TOTP exigem memória e app autenticador | Média-alta; **PBKDF2 custa CPU** (limite de 10 ms no Free; teto de iterações do Workers) | Pior para o uso no tablet |
| E | **Código por e-mail (OTP próprio)** | **Não existe remetente gratuito sem cadastro** de outro serviço (o Workers Free não envia e-mail) | sim | alta | exige serviço externo + cadastro | Descartada |
| F | **Login com GitHub (OAuth)** | Sim (OAuth App gratuita; sem cartão) | Sim (sessão própria) | Alta (2FA do GitHub) | Média; **dependência externa** (conta GitHub da proprietária, segredo do OAuth, 2 chamadas externas por login) | **Alternativa/reserva** se passkey não funcionar no tablet |
| G | Login com Google (OAuth) | Sim, mas exige projeto no Google Cloud/tela de consentimento | Sim | Alta | **Alta** (burocracia do projeto) | Descartada |
| H | Auth0 / Clerk / Firebase / Supabase Auth | planos gratuitos, porém **novo fornecedor** | sim | alta | média; **contraria a decisão** (Cloudflare no lugar de Supabase/Vercel) e leva identidades para fora | Descartada |
| I | mTLS / certificado de cliente | **Pago** (API Shield) | — | — | — | Descartada |
| J | Lista de IPs | grátis | **Não** individual | fraca (IP do tablet muda) | — | Descartada |
| K | HTTP Basic / senha única compartilhada | grátis | **Não** individual | fraca | baixa | Descartada |

## 4. Recomendação: **B (passkey + sessão em D1), implantada em duas etapas (C → B)**
**Por quê:** é a única opção gratuita **sem dependência externa** que atende os nove requisitos com **segurança alta e uso simples** (tocar e confirmar com a digital/PIN do tablet), reaproveita o D1/Hono/RBAC/WebCrypto e **não** depende de e-mail, cartão ou terceiros.
Limitação honesta: exige que o tablet tenha **bloqueio de tela** (senha/biometria) e navegador atual (Safari/Chrome — suportam passkeys); se isso falhar, usa-se a alternativa **F** (GitHub) ou fica só a etapa C (convite → sessão por aparelho) com prazo curto.

### 4.1 Arquitetura
```
Tablet (navegador) ── HTTPS ──> Worker "encanta-doces-teste" (workers.dev, sem URLs de prévia)
   │  1. Página /entrar (pública, sem dados)        ┌──────────────────────────────┐
   │  2. Passkey: assina o desafio do servidor ───> │ /api/acesso/*  (público, limitado) │
   │  3. Cookie de sessão __Host-… (HttpOnly,       │  valida origem/rp/desafio/assinatura│
   │     Secure, SameSite=Strict, 256 bits)         └───────────┬──────────────────┘
   └─ demais chamadas /api/* ──────────────────────> autenticado: cookie → D1 (sessoes_web ⨝ usuarios)
                                                       → PrincipalUsuario → RBAC → filtro de saída → Guardiões
```
- **Dados e identidade só no servidor:** perfil, empresa e permissões vêm do **banco**; o navegador nunca informa perfil.
- **Páginas públicas:** apenas o *shell* do front (código sem dados) e `/api/saude` mínimo. **Toda** rota de dados exige sessão (negação por padrão; o inventário e os testes sentinela já garantem isso).
- Endurecimento opcional: servir o *bundle* só após a sessão (`run_worker_first`), ao custo de consumir a cota de 100 mil requisições/dia do Workers (aceitável em teste).

### 4.2 Modelo de dados (migração **aditiva 0017**, só quando autorizada)
| Tabela | Campos principais | Observações |
|---|---|---|
| `credenciais_acesso` | id, usuario_id, credential_id (único), chave_publica (SPKI), contador, nome do aparelho, criada_em, revogada_em | só **chave pública**; revogação por linha |
| `sessoes_web` | id, usuario_id, **hash SHA-256** do token (nunca o token), credencial_id, criada_em, expira_em (absoluta 7 dias), ultimo_uso (atualizado no máx. a cada 10 min), revogada_em, aparelho | cookie com 256 bits aleatórios; só o hash fica no banco |
| `convites_acesso` | id, usuario_id, hash do token, expira_em (15 min), usado_em, criado_por | **uso único**; o token vai só no link |
| `desafios_acesso` | id, desafio (aleatório), finalidade (registro/entrada), expira_em (5 min), usado_em | uso único |
| `tentativas_acesso` | chave (hash do IP/identificador), janela, contagem | limitador distribuído (o limitador em memória não serve em Workers) |

### 4.3 Fluxos
1. **Cadastro do aparelho (uma vez):** o Claude (com o token de D1 que você já criará/colará) grava um **convite de uso único** (hash no D1) e entrega o **link** — não existe rota administrativa nova. Você abre o link no tablet → o servidor consome o convite e abre uma **sessão de cadastro** curta → a página pede **"Criar chave de acesso"** → o tablet pede biometria/PIN → o servidor valida e **grava a chave pública** → sessão normal. Para outras pessoas, a proprietária (logada) gera convites pela própria tela.
2. **Entrada diária:** abrir o endereço → **"Entrar com a chave de acesso"** → tocar e confirmar → cookie de sessão. Sem senha, sem e-mail, sem terminal.
3. **Validação a cada requisição:** cookie → `sessoes_web` ⨝ `usuarios` (**1 consulta ao D1**, o mesmo custo do JWT) → verifica `revogada_em`, `expira_em`, `usuarios.ativo` e `credenciais_acesso.revogada_em`. Falhou ⇒ 401.
4. **Revogação:** (a) **"Sair deste aparelho"** e **"Sair de todos"** na tela; (b) **a proprietária revoga** sessões/credenciais de qualquer pessoa; (c) **emergência pelo Claude**: `UPDATE` no D1 ou desativar o usuário (`ativo = 0`) ⇒ efeito imediato na próxima requisição; (d) expiração absoluta de 7 dias e ociosa de 12 h.
5. **Perda do tablet:** a proprietária (ou o Claude) revoga a credencial e as sessões; novo convite em outro aparelho. Recomenda-se **cadastrar 2 aparelhos** (tablet e celular) desde o início.

### 4.4 Verificações do servidor (WebAuthn, sem biblioteca nova)
Origem exata e `rpId` esperados · desafio **de uso único** e não expirado · `type` correto · `rpIdHash` do `authenticatorData` · bit **User Verified** exigido · assinatura **ECDSA P-256** (`crypto.subtle.verify`; conversão DER→raw) · `credential_id` cadastrado e não revogado · contador (apenas aviso, pois passkeys sincronizadas podem manter 0) · limite de tentativas. No cadastro, o navegador envia a **chave pública (SPKI)** e o `authenticatorData` já extraídos (`getPublicKey()` / `getAuthenticatorData()`), o que **dispensa decodificar CBOR**; atestado `none` (confiança no primeiro uso, protegida pelo convite).

### 4.5 Segurança — ameaças e mitigações
| Ameaça | Mitigação |
|---|---|
| Phishing / senha vazada | não há senha; a passkey é **vinculada à origem** |
| Roubo do cookie | `HttpOnly` + `Secure` + `__Host-` + `SameSite=Strict`; **só hash no banco**; expiração e revogação; CSP restritiva |
| CSRF | `SameSite=Strict` + exigência de `Origin` igual à origem nas escritas |
| Roubo do tablet | bloqueio de tela + biometria/PIN (UV obrigatório); revogação remota |
| Convite interceptado | 256 bits, **uso único**, 15 min; vincula-se à credencial criada em seguida |
| Força bruta / enumeração | sem senha; limitador em D1; respostas uniformes (401) |
| Vazamento do banco | só chaves públicas e hashes |
| Falha de configuração | `AUTH_MODE` fail-closed (503); testes sentinela de rotas |
| Vazamento entre projetos | Worker, D1 e cookie `__Host-` próprios; nenhuma variável/segredo compartilhado |

### 4.6 Compatibilidade com o plano gratuito
- **CPU (10 ms):** o login faz 1 verificação ECDSA P-256 (leve; **medir** após o deploy); o dia a dia usa só SHA-256 + 1 consulta. Evitamos PBKDF2/scrypt (pesados no Free).
- **D1 (50 consultas/invocação; 100 mil gravações/dia):** +1 consulta por requisição (substitui a do JWT); gravações só no login e a cada ≥ 10 min por sessão. O contador/limite de 45 consultas por invocação (IA 004) permanece.
- **Workers (100 mil req/dia):** folga ampla para testes de 1–3 pessoas.
- **Guardiões:** nenhuma mudança na camada de agentes; a identidade chega pelo mesmo `PrincipalUsuario`.

## 5. Plano técnico (para uma futura autorização de implementação)
| Etapa | Entrega | Testes |
|---|---|---|
| **1 — Núcleo no servidor (C)** | migração 0017; módulo de sessão (token 256 bits, hash, cookie `__Host-`, expiração/ociosidade, revogação); convite de uso único; `AUTH_MODE=sessao` (staging + `AMBIENTE_TESTE_REMOTO`); limitador em D1; `/api/acesso/convite`, `/api/acesso/sair`, `/api/acesso/sessoes` | convite reaproveitado/expirado; cookie adulterado/expirado/revogado; usuário inativo; CSRF por `Origin`; isolamento entre usuários/empresas; contagem de consultas ao D1; modo recusado fora do remoto |
| **2 — Passkey no servidor (B)** | `/api/acesso/passkey/registro` e `/entrada` (opções + verificação ECDSA) | **autenticador simulado** (chaves geradas no teste): sucesso; origem/rpId/desafio/tipo/UV errados; desafio reutilizado; assinatura inválida; credencial revogada; contador; limitador |
| **3 — Tela do tablet** | página `/entrar` e `/convite`, botões "Sair deste aparelho/de todos", lista de aparelhos, revogação; sem seletor de perfil | testes de componente; teste do build de produção (sem identidade de desenvolvimento) |
| **4 — Endurecimento** | CSP e cabeçalhos; opcional `run_worker_first` para o *bundle*; Turnstile (gratuito) só se houver abuso | testes de cabeçalhos |
| **5 — Publicação** (autorizações separadas) | variáveis, migrações e seed remotos, deploy | roteiro de `AMBIENTE_REMOTO_TESTES.md` **sem** as etapas do Access |
Critérios de aceite: todos os testes acima; `pnpm verificar` verde; nenhum dado sem sessão; revogação efetiva na requisição seguinte; ≤ 2 consultas extras ao D1 por requisição; sem dependência nova; sem alteração da matriz RBAC.
**Estimativa:** etapas 1–3 ≈ **3 etapas de trabalho** do Claude Code (≈ 35–50 testes novos); etapa 4 ≈ meia etapa.

## 6. O que a proprietária e o Claude fazem (sem terminal para ela)
| Ação | Quem |
|---|---|
| Garantir **bloqueio de tela** no tablet (senha/biometria) | proprietária |
| Criar o **token** de publicação (sem Access/Zero Trust: agora só **Workers Scripts, D1 e Workers AI**) e colá-lo no formulário seguro | proprietária (painel Cloudflare, no tablet) |
| Informar quem pode entrar (nome/perfil de teste) | proprietária |
| Implementar, testar, migrar, publicar, gerar o **convite** e enviar o link | Claude Code (com autorização por fase) |
| Abrir o link no tablet, "Criar chave de acesso", testar | proprietária (≈ 2 min) |
| Revogar/desativar | proprietária (tela) ou Claude (D1) |

## 7. Decisões que dependem da proprietária
| # | Decisão | Sugestão |
|---|---|---|
| D6 | Método: **passkey (B)** com convite, ou apenas convite → sessão (C) no início? | B, entregue em duas etapas (C primeiro) |
| D7 | O tablet tem bloqueio de tela/biometria e navegador atual? | confirmar |
| D8 | Cadastrar **2 aparelhos** (tablet + celular) para recuperação? | sim |
| D9 | Reserva se passkey falhar: login com GitHub (F)? (exige conta GitHub) | só se necessário |
| D10 | Manter o código do Access dormente ou removê-lo? | manter por ora |

## 8. Autorizações necessárias (nenhuma concedida)
Implementação das etapas 1–4 (código local e testes) · depois, por fase: migração remota 0017 e seed (**B**), variáveis (**C**), deploy (**D**), uso da IA no remoto (**E**). O **Access, o Zero Trust e a forma de pagamento deixam de ser necessários** (D1 e o plano de publicação serão reescritos sem eles).
