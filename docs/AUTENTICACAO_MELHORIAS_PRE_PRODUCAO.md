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
2. ~~Login por e-mail e senha~~ **Entregue na V1** (migração 0048, padrão do outro projeto da proprietária reescrito aqui): PBKDF2-SHA256 com 100.000 iterações (limite do Workers; nº gravado por conta para subir depois), sal por conta, mínimo 12, bloqueio de senhas comuns, resposta uniforme, limites por IP, e-mail e global. **Pendente antes da produção:** subir o custo do hash (ou Argon2/scrypt via Worker dedicado), bloqueio mais fino contra negação de acesso por tentativas repetidas no e-mail da dona (hoje 8 por 15 min), e lista de senhas comuns maior.
3. **Recuperação de senha** (NÃO existe na V1: sem e-mail, a recuperação é por Passkey ou por novo código de ativação com a conta limpa pelo operador) e de acesso (link por e-mail; códigos de recuperação de uso único guardados pela proprietária; invalidar sessões ao trocar a senha).
4. **Autenticação adicional** para ações muito sensíveis e para novos aparelhos.
5. **Rotacionar/remover** `CODIGO_PRIMEIRO_ACESSO` depois do primeiro acesso e registrar a rotação.
6. ~~HTTP → HTTPS e HSTS~~ **Resolvido na V1** (Worker redireciona/recusa HTTP e envia HSTS; reconferir na auditoria pós-publicação). Histórico: (a auditoria externa apontou HTTP sem redirecionamento; mitigado por cookie `__Host-`/`Secure` e pelo preload do `.dev`).
7. **Auditoria independente** (Codex) da autenticação antes de chamar o ambiente de produção.

8. **Passkey para quem entra só por senha:** adicionar aparelho exige confirmação recente; a sessão por senha conta como confirmação por 10 minutos (aceito na V1).

## Fase 1 do acesso simplificado (12/2026)
- Tela de entrada só com e-mail e senha; a chave de acesso (Passkey) segue no sistema, fora da tela de entrada.
- "Manter conectada neste aparelho": sessão por senha de 30 dias, sem corte por ociosidade (migração aditiva 0050, coluna `sessoes_senha.lembrar`). Sem marcar, vale 12 h de ociosidade e 7 dias no máximo, como antes.
- Troca de senha: já existe em "Minha sessão" (exige a senha atual e encerra as outras sessões).
- Fase 2 (login com Google, `@hono/oauth-providers`) e Fase 3 (recuperação por link de e-mail) dependem de credenciais e de um provedor de e-mail gratuito ainda não confirmados.

## Fase 2 e "Esqueci minha senha" (12/2026)
- **Esqueci minha senha (na tela de entrada):** sem e-mail, usa o código temporário do painel da Cloudflare (`CODIGO_PRIMEIRO_ACESSO` e `CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE`, até 7 dias). Só a única proprietária ativa, com o e-mail dela e só se já tem senha. Troca a senha, encerra as sessões antigas e abre uma nova. Limite de 5 tentativas por hora por IP. Depois de usar, apagar os dois segredos. Rota: `POST /api/acesso/senha/recuperar`.
- **Login com Google:** `GET /api/acesso/google`, OAuth 2.0 com `state` em cookie, e-mail verificado (`email_verified`) de exatamente um usuário ativo já cadastrado. Nunca cria conta nem perfil. Sem `GOOGLE_ID` e `GOOGLE_SECRET` (Secrets do Worker) a rota não existe e o botão não aparece. Fluxo escrito direto no formato oficial do Google (a biblioteca `@hono/oauth-providers` foi avaliada e descartada: envia o corpo do token em formato não documentado e não pôde ser testada contra o Google).
- **Troca de senha:** agora em Configurações ("Minha senha").
- **Recuperação por link de e-mail:** NÃO implementada. Exige provedor de e-mail gratuito, sem cartão e sem domínio, ainda não confirmado.

## Cadastro aberto (V1, a pedido da proprietária)

- **O que existe:** `POST /api/acesso/cadastro` (e-mail + senha de 6+ caracteres, sem código, Passkey, Google ou verificação por e-mail). Cada conta nova cria a **sua** empresa, vazia, e é proprietária só dela. Migração aditiva `0051` (`usuarios.autocadastro`): contas existentes ficam com 0; os fluxos de primeiro acesso, código temporário e "esqueci minha senha" só enxergam contas com 0, então um cadastro novo nunca assume nem redefine a conta da proprietária original.
- **Isolamento:** todo dado de negócio já é por `empresa_id`. Testes cobrem usuários, pedidos, revogação e tabelas da empresa original.
- **Hash:** PBKDF2 (mesmo da conta original). Limites de cadastro: 5 por hora e 15 por dia por IP, 200 por dia no total.
- **Riscos assumidos na V1 (decisão da proprietária) — tratar antes da versão definitiva:**
  - Sem verificação de e-mail: qualquer pessoa pode cadastrar qualquer e-mail não usado, e a existência de uma conta pode ser descoberta pelo cadastro (limitada por taxa).
  - Senha mínima de 6 caracteres (com bloqueio das mais óbvias): fraca contra adivinhação. Recomendado voltar a 10+ e exigir verificação de e-mail.
  - **IA para todas as contas:** todas compartilham o orçamento gratuito do Workers AI (8.000 neurons e 150 chamadas por dia). Estranhos podem esgotá-lo e deixar a IA indisponível para a proprietária. Mitigação futura: IA só para contas aprovadas, ou cota por empresa.
  - Cadastros ocupam o D1 gratuito. Mitigação: limites acima e, se necessário, fechar o cadastro.
- **Como fechar o cadastro:** hoje não há interruptor; é preciso nova publicação. Um interruptor por variável do Worker é a melhoria mais simples.
