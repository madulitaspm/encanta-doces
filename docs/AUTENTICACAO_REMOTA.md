# Autenticação do ambiente remoto de testes — passkey + sessão própria (implementada localmente)

> **Estado (01/12/2026):** implementada e testada **somente localmente** (Node, Worker real em `workerd` e Chromium com autenticador virtual). **Nada foi publicado**, nenhuma migração remota foi aplicada, nenhum serviço foi contratado. Decisões da proprietária: **D1** sem cartão · **D6** passkey com convite individual de uso único · **D7** compatibilidade dos aparelhos confirmada pela proprietária · **D8** dois aparelhos (tablet e celular) · **D9** GitHub só como alternativa futura (não implementado) · **D10** código do Cloudflare Access preservado e **desativado**.

## 1. Como funciona (resumo)
1. **Convite individual, de uso único** (15 minutos): vira um link `https://<endereço>/convite#<segredo>`. O segredo fica no **fragmento (`#`)**, que o navegador **nunca envia ao servidor**; a página o apaga do endereço assim que abre.
2. A pessoa toca em **"Criar chave de acesso"** e confirma com a **digital, o rosto ou o PIN** do aparelho (WebAuthn). O servidor guarda **só a chave pública**.
3. **Dia a dia:** toca em **"Entrar com a chave de acesso"**. Sem senha, sem e-mail, sem terminal.
4. O servidor cria uma **sessão própria** (cookie `HttpOnly`, `SameSite=Strict`, `__Host-`/`Secure` em https; 256 bits aleatórios; no banco só o **hash**). **Perfil, empresa e permissões vêm sempre do banco**, nunca do navegador; as regras existentes (RBAC, filtro de saída, isolamento) valem como antes.
5. Revogação a qualquer momento: pela tela, pela proprietária ou pelo operador (§5).

## 2. Requisitos de segurança → como foram atendidos
| Requisito | Implementação | Prova (testes) |
|---|---|---|
| WebAuthn **consolidado e auditável** (sem criptografia própria) | `@simplewebauthn/server` **14.1.0** (servidor) e `@simplewebauthn/browser` **14.0.0** (navegador), MIT, versões **fixadas** (publicadas há > 2 semanas). O código do projeto só fixa a política | lockfile; `passkey.ts` só chama a biblioteca |
| Origem, **RP ID**, desafio, assinatura e **verificação do usuário** | origem e RP ID exatos da configuração; `userVerification: required` e `residentKey: required`; apenas **ES256**; atestado `none` | cadastro/entrada recusados com origem, RP ID, tipo, UV, UP ou assinatura errados; contador regredindo |
| Uso **único e atômico** de convites e desafios | `UPDATE … WHERE usado_em IS NULL … AND expira_em > agora` com conferência de `changes` / `RETURNING`; desafio consumido **antes** de verificar | corrida de dois cadastros com o mesmo convite → só um vence; replay de resposta; desafio inventado, expirado ou de outra finalidade |
| **Só hash** de convites e sessões; nada de segredo em logs | SHA-256 base64url; só id/ação na auditoria imutável | teste varre todas as tabelas e todos os `console.*` à procura dos segredos |
| **CSRF** | `SameSite=Strict` + escrita só com `Origin` igual à origem; `Sec-Fetch-Site: cross-site` recusado | testes de API e E2E no Chromium |
| **Fixação de sessão** | o token é **sempre gerado no servidor**; cada entrada cria sessão nova e encerra a anterior daquele aparelho | cookie escolhido pelo atacante nunca vira sessão |
| **Tentativas abusivas** | limitador em D1 (janela fixa) por origem (hash do IP) em convite, cadastro e entrada; 429 | teste do limitador |
| Convite **não concede permissão** | aponta para um usuário **já cadastrado**; guarda o perfil da emissão e **deixa de valer se o perfil mudar**; só a proprietária convida outra pessoa, na própria empresa | escalada de perfil, usuário inativo, outra empresa |
| Ações sensíveis | emitir convite e remover aparelho exigem **passkey confirmada há ≤ 10 min**; nunca remove o **último** aparelho | testes de confirmação vencida |
| Recusa **por padrão** | modo desligado → rotas inexistem; sem sessão → 401; configuração incompleta → 503 | testes sentinela de rotas e de configuração |
| **Cloudflare Access desativado** | `AUTH_MODE=access` recusado sem `ACCESS_LEGADO_HABILITADO=1`; o `wrangler` usa `sessao` | testes de configuração |

## 3. Limites e compatibilidade com o plano gratuito
- **D1:** autenticar uma requisição = **1 consulta** (o mesmo custo do JWT do Access). Entrada ≈ 9–12 consultas, uma só vez por login. Gravações do último uso só a cada ≥ 10 min. O limite de **45 consultas por invocação** (IA 004) continua valendo.
- **CPU (10 ms no Workers Free):** a verificação ECDSA P-256 da entrada/cadastro é leve, mas **só pode ser medida depois do deploy**. Não há PBKDF2/scrypt. O pacote do Worker ficou em ≈ **318 KB** compactado (limite gratuito: 3 MB).
- **Sessões:** vida máxima 7 dias; ociosidade máxima 12 h; no máximo 5 aparelhos e 3 convites abertos por pessoa.

## 4. Instruções para a proprietária (tablet e celular)
**Antes:** confirme que o tablet e o celular têm **bloqueio de tela** (senha, PIN ou biometria) e o navegador (Safari/Chrome) **atualizado**.
**Primeiro aparelho (tablet):** o Claude lhe envia **um link de convite**. Abra o link **no tablet** (toque nele). A página pede um nome (ex.: "Tablet da loja") → **"Criar chave de acesso"** → confirme com a digital/PIN. Pronto: você já está dentro.
**Segundo aparelho (celular):** no tablet, abra **Minha sessão → Aparelhos e acesso → "Adicionar outro aparelho"** (confirme com a digital se pedir). Aparece um **link**: toque em **"Copiar link"** e envie para o celular **só para você mesma** (mensagem para si). No celular, abra o link e repita o passo anterior. O link vale **uma vez** e **15 minutos**.
**Dia a dia:** abra o endereço → **"Entrar com a chave de acesso"** → confirme. Para sair: **Minha sessão → "Sair deste aparelho"** (ou **"Sair de todos"**).
**Se perder um aparelho:** no outro aparelho, em **Aparelhos e acesso**, toque em **"Remover"** no aparelho perdido. **Se perder os dois:** veja §5 — avise o Claude.
**Nunca** envie o link de convite a outra pessoa nem o poste em lugar público.

## 5. Recuperação se os DOIS aparelhos forem perdidos (sem contornar a autenticação)
**Não existe "esqueci minha senha"** nem qualquer atalho no aplicativo. A única via é o **operador** (o Claude Code com o token do D1, ou quem controla a conta Cloudflare), e **só depois de a proprietária confirmar o pedido pelo canal autenticado do Claude Code**:
1. **Revogar tudo** da pessoa: `node scripts/acesso/operador.mjs revogar-tudo --usuario <identificador>` → gera o SQL que revoga **sessões, aparelhos e convites** (e registra na auditoria). Executar no D1 (remoto só com autorização).
2. **Emitir um convite novo** (15 min): `node scripts/acesso/operador.mjs convite --usuario <identificador> --origem https://<endereço>` → imprime o **link** (o segredo só aparece aqui) e o SQL com **apenas o hash**.
3. Entregar o link **somente** à proprietária, no canal autenticado. Ela cadastra o novo aparelho e, em seguida, **um segundo** (D8).
A raiz da confiança é **o controle da conta Cloudflare** (quem edita o D1): isso é inevitável e é o mesmo requisito para publicar o ambiente. Teste automatizado cobre: aparelhos antigos não entram mais, a sessão antiga cai, **sem convite não há como cadastrar**, e o novo convite recadastra.

## 6. O que NÃO foi feito (e não está autorizado)
Deploy, migração remota (0017), criação de recursos Cloudflare, token novo, uso de dados reais, login com GitHub (alternativa futura), integração de pesquisa externa.
