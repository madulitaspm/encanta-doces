# Encanta Doces: passagem para validação privada (08/12/2026)

Base auditada: `e13d09c`, branch `claude/conclusao-integral`. O HTML enviado pela
proprietária é referência visual; não é o aplicativo nem deve substituir o front-end.
O recorte não altera telas, ativos, Guardiões, permissões do negócio ou migrações históricas.

## Estado do último plano

- Estúdio de copy, publicações simuladas, mídia e recorte, atendimento simulado,
  inteligência comercial, rotinas e controles do Planner constam da rodada F01–F07.
- D16 já incorpora ativos aprovados, Salão, carta, salas e cena da Tábula. A verificação
  com a proprietária continua separada; o recorte em navegador ainda é pendência.
- Caderneta Encantada como fluxo completo, lembrete de acerto pelo WhatsApp,
  Ateliê integrado e ações diretas do sininho não têm entrega comprovada. O sininho já abre e leva à Central; a Tábula já apresenta estados reais, mas aprovar na reunião não tem entrega comprovada. A rotina de sugestões tem motor e testes, mas o Cron do Worker não a enfileira neste recorte.
  Já existem parcelas/contas a receber e peças de conteúdo/atendimento a reaproveitar.
- Permanecem decisões de Q7, tolerância de inventário, complemento de fechamento
  e parâmetros das sugestões. Nenhum dado ausente foi presumido.
- Meta, Tavily, R2 e Workers AI reais permanecem desligados neste ambiente.

## Portões de publicação

1. Não disparar a fase D enquanto a execução no mesmo commit e o bloqueio externo
   do acesso anônimo não estiverem definidos e verificados. O workflow manual
   só aparece para disparo quando existe na branch padrão do GitHub. A versão
   atual só está na branch autorizada. Não alterar a `main`. O workflow
   `publicacao-privada-branch` permite o disparo deliberado: preparar um commit
   na branch autorizada adicionando/alterando `.github/validacao/encanta-publicacao.txt`
   sem dados ou segredos, cadastrar o SHA completo desse commit em Settings →
   Secrets and variables → Actions → Variables como `ENCANTA_VALIDACAO_COMMIT`,
   e só então enviar o commit (não incluir o sinal neste recorte). O acionamento
   roda a bateria primeiro e usa a aprovação do Environment nas fases remotas.
   Remover a variável após validar. Pushes comuns não acionam publicação.
2. Conferir exclusivamente o Worker `encanta-doces-teste` e o D1
   `encanta-doces-test` antes de escrita. A fase B exige bookmark, confere a empresa
   de teste antes de escrever e recusa histórico divergente. Não reaplicar na força
   se houve execução parcial; conferir estado, inclusive as duas triggers da 0033,
   e decidir recuperação antes de nova tentativa.
3. Passkey é a proteção obrigatória da aplicação. No modo padrão `passkey`,
   só a tela de entrada/convite, ativos estáticos sem dados e saúde técnica
   são públicos; toda API de negócio exige sessão. No modo opcional `access`,
   só se já disponível sem cobrança ou cartão, a barreira externa deve ser
   configurada antes em um único Worker, nunca globalmente. Nesse modo,
   defina no Environment `ENCANTA_PRIVACIDADE=access` e
   `ENCANTA_ACCESS_ORIGEM=https://<equipe>.cloudflareaccess.com`, sem caminho.
   Em ambos os modos a fase D verifica a proteção remota antes de aprovar o
   ambiente, e não libera prévias, IA ou webhook. O convite só deve ser emitido
   depois de verificar o HTTPS e o perfil da proprietária.
4. Configurar um token de conta Cloudflare de curta duração (por exemplo, sete
   dias), só na conta da Encanta Doces. Usar Workers Scripts Write, D1 Write e
   Account Settings Read para o fluxo existente, sem AI, DNS, R2 ou billing.
   No GitHub, em Settings → Environments → `ambiente-teste`, limitar à branch
   `claude/conclusao-integral`, exigir aprovação de ambiente e cadastrar o token
   em Environment secrets como `CLOUDFLARE_API_TOKEN`. Cadastrar também o e-mail
   autorizado em `ENCANTA_PROPRIETARIA_EMAIL`, sem encaminhá-lo para o repositório.
   O Account ID já está
   fixado no script. Nunca colocar o token em chat, commit, issue ou log.
5. Convite de proprietária não deve sair por log/artefato do GitHub. Só emitir
   quando a origem HTTPS privada estiver confirmada e houver conta ativa de
   perfil proprietária vinculada à destinatária correta no D1 de validação.
   Guardar somente o hash, entregar o link de uso único pela conversa privada
   e a proprietária cria a Passkey pessoalmente no dispositivo escolhido. Não
   enviar e-mail nem usar uma conta fictícia como se fosse a conta da proprietária.
   O modo do operador `convite --email-proprietaria=<endereço>` aceita apenas
   o identificador que já estiver vinculado a uma proprietária ativa no D1 alvo,
   sem colocar o e-mail no repositório. Após o smoke remoto, o workflow vincula
   apenas o perfil inicial de teste se ele ainda não foi usado ou se já está
   vinculado ao mesmo e-mail. Não usar o GitHub Actions para transmitir o link.

Referências oficiais: [workflow manual do GitHub](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow),
[ambientes do GitHub](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments),
[tokens de conta](https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/) e
[Cloudflare Access por Worker](https://developers.cloudflare.com/workers/configuration/cloudflare-access/).
