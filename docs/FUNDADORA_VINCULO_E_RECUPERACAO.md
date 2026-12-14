# Fundadora: vínculo com a Encanta Doces e recuperação do acesso

Decisão da proprietária: a permissão de Fundadora é **independente** de possuir uma empresa; a conta
oficial dela acessa o portal Grimorium e a empresa **Encanta Doces já existente** (mesmo id, dados,
tema, memórias e atas). Nada é decidido pelo e-mail digitado: a prova de identidade é o **segredo
`CODIGO_FUNDADORA`**, que só quem controla o painel da Cloudflare consegue cadastrar.

## O que o servidor faz (`/api/fundadora/*`)

| Rota | Efeito |
| --- | --- |
| `POST /api/fundadora/situacao` | **Só leitura.** Com o código, mostra se a conta existe, se já é Fundadora, em qual empresa está e a situação da empresa Encanta (e-mails mascarados). |
| `POST /api/fundadora/recuperar` | Define a nova senha escolhida pela própria Fundadora, designa pelo **id interno**, encerra todas as sessões antigas e entra. Com `vincular_encanta`, move a conta para a empresa do segredo `ENCANTA_EMPRESA_ID` e aplica o tema próprio **só a essa empresa**. Com `desativar_outras`, desativa (sem apagar) outras proprietárias dessa empresa e encerra as sessões delas. |
| `POST /api/fundadora/reivindicar` | (conta já autenticada) designação única; **não** muda mais o tema da empresa da conta. |

Garantias: código comparado sem atalho, limites por IP/global, resposta uniforme de erro, operação
atômica (um lote), idempotente (repetir não duplica), auditoria com a empresa anterior em `antes`.
O destino do vínculo **nunca** é digitado: é sempre o id do segredo `ENCANTA_EMPRESA_ID`. Com uma
Fundadora já designada, a rota só aceita o e-mail dela; sem designada, só uma proprietária ativa
com o e-mail informado. Nenhuma empresa é criada nem apagada.

## Passo a passo (pelo navegador, sem instalar nada) — só depois de publicado e autorizado

1. Painel da Cloudflare → Workers e Pages → `encanta-doces` → Settings → Variables and Secrets:
   crie o **segredo** `CODIGO_FUNDADORA` (≥ 24 caracteres, você inventa) e o **segredo**
   `ENCANTA_EMPRESA_ID` (id interno da empresa Encanta; ver abaixo). Clique em Deploy/Save.
2. No portal, em “Esqueci minha senha” → “Sou a Fundadora e perdi o acesso”: marque a opção,
   marque “Vincular minha conta à empresa Encanta Doces existente”, informe o e-mail oficial, o
   código (digitado só no navegador) e a nova senha duas vezes.
3. Ao entrar, você vê o seletor com **Meu planner — Encanta Doces** e **Administração — Grimorium**.
4. **Apague os dois segredos** na Cloudflare depois de entrar (ou mantenha só se quiser a recuperação
   permanente; recomendo apagar e recriar quando precisar).

**Como descobrir o id da Encanta** (sem banco, sem comandos): antes de vincular, a Claude consulta a
situação por leitura quando a Cloudflare estiver acessível; sem isso, a opção é o painel D1
(Workers e Pages → D1 → `encanta-doces-test` → Console): `SELECT id, nome, tema FROM empresas;`
(somente leitura). **Nenhuma alteração no banco real é feita sem autorização expressa.**

## Verificação prévia (antes de vincular)

- A empresa de `ENCANTA_EMPRESA_ID` existe, tem o nome esperado e dados (pedidos/receitas/finanças).
- A conta oficial existe (cadastro público com o e-mail oficial, se ainda não existir) ou já é a Fundadora.
- Quem são as proprietárias hoje da empresa Encanta (`/api/fundadora/situacao`) para decidir `desativar_outras`.

## Reversão segura

A auditoria `fundadora.vinculada_empresa` guarda `antes` (empresa anterior) e `depois`. Para reverter:
`UPDATE usuarios SET empresa_id = '<antes>' WHERE id = '<usuario>'` e, se `desativar_outras` foi usado,
`UPDATE usuarios SET ativo = 1 WHERE id = '<id da auditoria fundadora.outra_proprietaria_desativada>'`.
Não há exclusão de dados. Remover a Fundadora exige decisão expressa (`DELETE FROM fundadora`).

## Clientes comuns

Sem e-mail e sem painel próprio: em “Esqueci minha senha” ela toca em **Pedir redefinição à
administração** (informa só o e-mail; resposta sempre igual, sem revelar se a conta existe). A
Fundadora vê “Pediu em …” em **Administração → Pessoas**, confere a identidade fora do sistema,
declara como conferiu e emite o código (30 min, uso único, só o hash fica no banco, o pedido é
limpo). A cliente usa código + e-mail + nova senha; a antiga deixa de valer e as sessões antigas
são encerradas. Testado: pedido, código válido/incorreto/expirado/reutilizado, login novo, senha
antiga bloqueada, empresa e permissões intactas, ausência de acesso ao painel.

## Conferências de segurança (14/12/2026)

| Pergunta | Resultado | Evidência |
| --- | --- | --- |
| O código permite assumir contas arbitrárias? | **Não, com ressalva.** Com uma Fundadora designada, só o e-mail dela é aceito. **Antes da primeira designação**, quem tem o segredo pode apontar qualquer proprietária ativa pelo e-mail: por isso o segredo só deve existir enquanto você faz a recuperação, e deve ser apagado depois. | `fundadora-recuperacao.test.ts` ("com Fundadora já designada…") |
| Limite de tentativas e reutilização | Limite de 5/h por IP e 15/h global; código errado nunca altera conta. O segredo **não é de uso único**: vale enquanto existir na Cloudflare; apagá-lo desativa as rotas (404). | testes de limite e "sem o segredo… 403" |
| Novo código temporário se esquecer de novo | Sim: criar/trocar o segredo `CODIGO_FUNDADORA` no painel da Cloudflare + Deploy; não depende do banco. | passo a passo acima |
| Vínculo preserva os registros | Sim: nenhuma empresa criada ou apagada; contagens de empresas, usuários e perfil idênticas antes e depois; só o `empresa_id` da conta muda (reversível pela auditoria). | teste "sem autorização específica…" |
| Outra proprietária desativada? | Só com a opção explícita `desativar_outras`; por padrão ninguém é desativado. | mesmo teste (`desativadas: 0`, a antiga continua entrando) |
| Cliente comum acessa o administrativo? | Não: 404 uniforme em todas as rotas de administração; sem seletor da Fundadora. | `administracao.test.ts`, `redefinicao-cliente.test.ts`, captura 10 |
| Cadastro empresarial e personalização persistem? | Sim, em `empresa_perfil`/`empresa_logo`/`perfil_pessoa` (D1), isolados por empresa; relidos pela sessão. | `acesso-cadastro.test.ts` (cadastro em duas etapas) |

## Entrada diária: somente e-mail e senha

- A tela de entrada pede só e-mail e senha (e "manter conectada"). O corpo de `POST /api/acesso/senha/entrar` aceita apenas `email`, `senha` e `manter`.
- Foram removidos da interface o "Primeiro acesso da proprietária" (código de ativação, convite e Passkey) e o bloco antigo de código da proprietária em "Esqueci minha senha". As rotas de Passkey e convite continuam no servidor, sem uso na tela.
- O código de recuperação da Fundadora fica num campo recolhido de "Esqueci minha senha", usado só em emergência. Não é exigido para entrar.
- Depois do login normal, o servidor consulta a tabela `fundadora` pelo identificador interno e devolve `fundadora: true`; o seletor com "Encanta Doces" e "Administração Grimorium" aparece sozinho.

## Publicação sobre o banco real

O guarda de `faseB` abortava quando existia empresa que não fosse a fictícia e reaplicava a semente de teste. Agora, com dados reais: o ponto de restauração (Time Travel) continua obrigatório; a semente é pulada; e toda migração pendente precisa ser aditiva (sem DROP, DELETE, UPDATE, REPLACE ou ALTER DROP/RENAME), senão a fase aborta antes de qualquer escrita. A migração 0059 é aditiva e está incluída.
