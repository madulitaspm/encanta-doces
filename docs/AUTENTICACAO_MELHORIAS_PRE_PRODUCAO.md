# Autenticação: o que a V1 tem e o que falta antes da publicação definitiva

## V1 (validação privada)
- Entrada diária por **Passkey** (WebAuthn, `@simplewebauthn`), sessão por cookie `__Host-` + `Secure` + `HttpOnly` + `SameSite=Strict`.
- **Primeiro acesso da proprietária** sem instalar nada: segredo `CODIGO_PRIMEIRO_ACESSO` (≥ 24 caracteres, cadastrado pela proprietária no painel da Cloudflare) → tela de entrada, "Primeiro acesso da proprietária" → convite comum de uso único (15 min, só o hash no D1) → criar a Passkey.
- O servidor decide o perfil: o convite aponta para a **única** proprietária ativa **sem Passkey**; o e-mail digitado nunca concede perfil. Com mais de uma proprietária ativa, ou depois da primeira Passkey, o código não emite nada (409).
- Comparação do código em tempo constante, limite de 5 tentativas/hora por origem e 30/hora no total, auditoria sem registrar o código, `no-store`.
- Prazo obrigatório (`CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE`, no máximo 7 dias à frente) e código com ≥ 24 caracteres e ≥ 12 distintos; sem isso a rota responde como inexistente (404). Gerador de código aleatório (140 bits) no navegador.
- Emissão atômica (lote no D1): revoga o convite anterior e grava o novo, então no máximo UM convite de primeiro acesso é válido. Encerra para sempre depois de qualquer Passkey (mesmo revogada) ou de um convite de primeiro acesso usado.
- A implantação preserva os segredos do painel (`keep_bindings: secret_text`); o script nunca os lê nem os cria. Integrações externas continuam desligadas por variáveis em texto e pela IA `nenhum`; segredos extras só existem se a proprietária os cadastrar.

## Melhorias adiadas (obrigatórias ou recomendadas antes da produção definitiva)
1. **Verificação de titularidade do e-mail** por código/link de uso único (exige serviço de e-mail autorizado; avaliar Email Routing/Email Service da Cloudflare, se gratuito para a conta, ou provedor com plano gratuito, só com autorização da proprietária).
2. **Login por e-mail e senha** como alternativa (PBKDF2/scrypt, sal único, política de senha forte, bloqueio de senhas comuns, mesma resposta para e-mail existente ou não, custo de hash para e-mails desconhecidos).
3. **Recuperação de senha** e de acesso (link por e-mail; códigos de recuperação de uso único guardados pela proprietária; invalidar sessões ao trocar a senha).
4. **Autenticação adicional** para ações muito sensíveis e para novos aparelhos.
5. **Rotacionar/remover** `CODIGO_PRIMEIRO_ACESSO` depois do primeiro acesso e registrar a rotação.
6. ~~HTTP → HTTPS e HSTS~~ **Resolvido na V1** (Worker redireciona/recusa HTTP e envia HSTS; reconferir na auditoria pós-publicação). Histórico: (a auditoria externa apontou HTTP sem redirecionamento; mitigado por cookie `__Host-`/`Secure` e pelo preload do `.dev`).
7. **Auditoria independente** (Codex) da autenticação antes de chamar o ambiente de produção.
