# Entrega: publicação privada e primeiro acesso da proprietária

> Ambiente **privado de validação**, não produção definitiva (a auditoria independente do Codex segue pendente). Nada foi publicado nesta rodada: faltam as credenciais da Cloudflare.

## 1. O que falta para publicar (procedimento seguro, feito pela proprietária)
O fluxo de publicação é o preparado pelo Codex (`docs/VALIDACAO_PRIVADA_2026_12_08.md`, `scripts/publicacao`, workflow `publicacao-privada-branch`). A credencial **nunca** passa pelo chat nem pelo repositório.

1. **Cloudflare** (conta da Encanta Doces, plano gratuito, sem cartão): *My Profile → API Tokens → Create Token → Custom token*. Permissões: *Workers Scripts: Edit*, *D1: Edit*, *Account Settings: Read*. Sem AI, DNS, R2 nem Billing. Validade curta (7 dias). Copie o token uma única vez.
2. **GitHub** → repositório `madulitaspm/encanta-doces` → *Settings → Environments*: os dois ambientes (`ambiente-teste` e `ambiente-teste-d`) ficam restritos à branch `claude/conclusao-integral`, com aprovação obrigatória. Distribuição dos *Environment secrets* (menor privilégio, ver `docs/TRAVA_FASE_D.md`):
   - `ambiente-teste`: `CLOUDFLARE_API_TOKEN` (fases verificar, B e C) e, de preferência, `CLOUDFLARE_API_TOKEN_LEITURA` (fase estado);
   - `ambiente-teste-d`: `CLOUDFLARE_API_TOKEN` e `ENCANTA_PROPRIETARIA_EMAIL` = o e-mail pessoal da proprietária (digitado só no segredo; **nunca** escrito no repositório, que é público).
3. Seguir os "Portões de publicação" do documento do Codex (variável `ENCANTA_VALIDACAO_COMMIT` com o SHA completo, aprovação do ambiente). O token e o e-mail ficam só nos segredos do GitHub.
4. Quando a fase D confirmar o HTTPS e a proteção contra acesso anônimo, o operador emite o **convite de uso único** (`convite --email-proprietaria=<e-mail da proprietária>`): só o hash fica no banco e o link vai por conversa privada, nunca por log, artefato ou e-mail.

Alternativa que evita o GitHub: adicionar `CLOUDFLARE_API_TOKEN` nas configurações do ambiente desta sessão (Settings do ambiente → secrets) e pedir a publicação de novo.

## 2. Recursos que a publicação usa (todos exclusivos da Encanta Doces, plano gratuito)
Worker `encanta-doces-teste`, banco D1 `encanta-doces-test` (migrações só nele, com bookmark/backup antes), arquivos estáticos do front-end no próprio Worker, Cron Triggers. **Desligados:** Workers AI (`AI_PROVIDER="nenhum"`), R2, Meta, WhatsApp, Tavily. O script confere o Account ID e recusa qualquer outro Worker/banco. Limite do plano: 50 consultas ao D1 por invocação (o código já fecha o turno antes) e 100.000 requisições/dia.

## 3. Cadastro inicial
- Pessoa: a **proprietária** (nome e e-mail ficam só no segredo `ENCANTA_PROPRIETARIA_EMAIL` e no próprio cadastro, nunca no repositório público) · empresa: Encanta Doces · perfil: **Proprietária** · autenticação: **Passkey** (sem senha, sem cadastro público).
- O e-mail só é vinculado ao perfil inicial de validação se ele ainda não foi usado; a pessoa e o aparelho confirmam a Passkey pessoalmente.

## 4. Como cadastrar a Passkey
Abra o link de convite (uma vez, expira em minutos) no aparelho que você usa no dia a dia → toque em **Criar minha Passkey** → confirme com impressão digital, rosto, PIN ou o gerenciador de senhas (iCloud Chaves, Google Gerenciador, Windows Hello). Depois, em *Minha sessão → Aparelhos*, cadastre um segundo aparelho (recomendado) para não perder o acesso.
- **Computador:** Chrome, Edge ou Safari atualizados; use Windows Hello / Touch ID, ou o celular por QR Code.
- **Tablet e celular:** Safari (iOS) ou Chrome (Android); a Passkey fica no iCloud Chaves ou no Google Gerenciador de Senhas.
- Perdeu todos os aparelhos? Peça ao operador um novo convite de recuperação (revoga as Passkeys antigas).

## 5. Primeiro acesso pelo navegador (substitui o convite por PowerShell)
Não é preciso instalar nada nem criar token. Passos:
1. Abra o endereço do sistema → tela de entrada → **Primeiro acesso da proprietária** → **Gerar um código seguro** (gerado no seu navegador, 140 bits; não é enviado nem salvo). Copie e guarde o código.
2. Cloudflare → *Workers & Pages* → **encanta-doces-teste** → *Settings* → *Variables and Secrets* → **Add**:
   - tipo **Secret**, nome `CODIGO_PRIMEIRO_ACESSO`, valor: o código copiado;
   - tipo **Secret** (obrigatório: variáveis do tipo Text são apagadas na próxima implantação), nome `CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE`, valor: data e hora limite em UTC no formato `2026-12-12T23:59:00Z` (**no máximo 7 dias à frente**; sem esta data, ou vencida, o código não funciona). **Deploy**.
3. Volte à tela, em **Primeiro acesso da proprietária**: digite o código, o seu e-mail (o mesmo do segredo `ENCANTA_PROPRIETARIA_EMAIL`) e crie uma senha de 12 caracteres ou mais (duas vezes) → **Criar minha senha e entrar**. A senha só é criada uma vez; você já entra como proprietária (Administradora Mestre: o perfil é decidido pelo servidor, não pelo e-mail digitado).
   - Alternativa: **Continuar com chave de acesso** (Passkey) em vez da senha.
4. Nos próximos acessos: **e-mail e senha** na tela de entrada, sem código. A sessão dura até 7 dias (12 horas de inatividade) e é encerrada em **Sair**. **Alterar minha senha** fica em *Minha sessão → Aparelhos* (exige a senha atual e encerra as outras sessões). A Passkey é opcional, em *Aparelhos → Adicionar aparelho*.
5. O código deixa de valer para sempre assim que existir a primeira senha ou chave de acesso. Apague os dois itens no painel da Cloudflare e a variável `ENCANTA_VALIDACAO_COMMIT` no GitHub.
Se a tela disser que o código "ainda não está valendo", falta um dos dois segredos, a data venceu (ou passa de 7 dias) ou faltou o **Deploy**.
Pedidos simultâneos nunca geram mais de um convite válido; o convite vale 15 minutos e uma vez só.
Detalhes e melhorias pendentes: `docs/AUTENTICACAO_MELHORIAS_PRE_PRODUCAO.md`.


> Segurança: o Worker recusa qualquer requisição em HTTP (GET redireciona 308 para o endereço HTTPS configurado; POST é recusado sem ler o corpo) e envia HSTS. A implantação confere os NOMES dos segredos do Worker e aborta se existir qualquer um além dos dois do primeiro acesso.
