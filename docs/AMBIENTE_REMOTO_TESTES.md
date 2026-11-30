# Plano — ambiente remoto de testes para a proprietária (IA 002)

> **Somente planejamento.** Nada foi publicado, nenhum recurso remoto foi criado, nenhuma migração foi aplicada. Todo item marcado **[AUTORIZAÇÃO]** só acontece depois de autorização específica.

## Objetivo
A proprietária abre **um endereço no navegador do tablet**, entra com o **próprio e-mail**, e usa o sistema com **dados fictícios** e os **sete Guardiões**, sem terminal, sem instalar nada, **sem custo extra** e **sem tocar em outros projetos** da conta Cloudflare.

## Arquitetura proposta (tudo no plano Workers Free)
| Peça | Escolha | Observação |
|---|---|---|
| Aplicação | **1 Worker novo, exclusivo** (`encanta-doces-teste`) com *static assets* para o front-end React e as rotas `/api` | não altera nenhum Worker existente |
| Banco | D1 de teste já existente **`encanta-doces-test`** (ID `05c31b44-c748-426e-a47a-3d6591482aaa`) | **[AUTORIZAÇÃO]** para aplicar as migrações 0001–0016 (remotas) |
| IA | binding `[ai]` do Worker, modelo `@cf/openai/gpt-oss-120b`, limite global 8.000 neurons/dia (UTC) | binding não precisa de token no código |
| Acesso | **Cloudflare Access (Zero Trust, gratuito até 50 usuários)** com PIN por e-mail, política = e-mail(s) da proprietária (e quem ela indicar) | o Worker **valida o JWT** do Access (`Cf-Access-Jwt-Assertion`) |
| Dados | **somente fictícios**; semente fictícia aplicada por rota administrativa protegida | nenhum dado real |
| Tarefas dos agentes | processadas **na própria requisição** via `ctx.waitUntil` (o Cron gratuito tem granularidade mínima de 1 min, mas a latência perceptível é maior) | evita esperar o ticker |

## O que ainda precisa ser **construído** (não existe hoje)
1. **Modo de autenticação "Access"**: ler e verificar o JWT do Cloudflare Access (assinatura RS256 pelas chaves públicas do time, `aud` e `exp`) e mapear **e-mail → usuário/perfil** (tabela de usuários de teste). Hoje só existe o código de acesso de teste local (`/api/teste/entrar`). Deve manter *deny-by-default* e jamais aceitar o cabeçalho de perfil de desenvolvimento em produção.
2. **Remover/ocultar o seletor "Perfil de desenvolvimento"** nesse ambiente (a pessoa é a do e-mail), ou limitá-lo à proprietária.
3. **Execução imediata de tarefas** de agente (`ctx.waitUntil`) e consulta por *polling* (já existe na tela).
4. **Rota/semente fictícia** protegida para popular o D1 de teste.
5. Teste automatizado (Miniflare/`wrangler dev --remote=false`) de: JWT inválido/expirado/aud errada → 401; e-mail não listado → 403; sem cabeçalho → 401.

## Riscos conhecidos
- **CPU de 10 ms por requisição no Workers Free:** conversas com modelo gastam pouco CPU (a maior parte é espera de I/O, que não conta), mas o **pico de CPU** (validação de JWT, JSON grande, `crypto`) precisa ser **medido**; se estourar, é preciso **otimizar** — não migrar para o plano pago sem autorização.
- **Cota de IA compartilhada com a conta** (10.000 neurons/dia): outros projetos da conta podem consumir; o limite interno de 8.000 não vê o consumo dos outros. Mitigação: conferir o painel antes dos testes.
- **Cron gratuito** e limites de subrequisições (50/requisição gratuita) — a conversa usa ≤ 10 chamadas de modelo + consultas D1.
- **Nome do Worker/domínio** `*.workers.dev` é público; a proteção vem do **Access** (precisa estar aplicado **antes** de publicar — senão o endereço fica aberto).
- **Dados reais:** permanecem proibidos; o ambiente precisa de uma faixa visível "TESTE — dados fictícios".

## Passo a passo futuro (quem executa: Claude/engenheiro, não a proprietária)
1. [AUTORIZAÇÃO] criar o Worker `encanta-doces-teste` e o app do Access (política só por e-mail) — **primeiro o Access, depois o deploy**.
2. [AUTORIZAÇÃO] aplicar migrações remotas 0001–0016 no D1 `encanta-doces-test` (aditivas; backup antes via `wrangler d1 export`).
3. Configurar segredos do Worker (`CODIGO_ACESSO_TESTE` não é usado; segredo da equipe do Access); variáveis `AI_PROVIDER=workers-ai`, `IA_MODELO`, `IA_LIMITE_NEURONS_DIA=8000`, taxas 31818/68182.
4. Publicar; semear dados fictícios; rodar a bateria real dos sete Guardiões (harness `apps/api/ia-real`) apontando para o ambiente.
5. Enviar à proprietária **somente o endereço**; ela entra com o e-mail, recebe o PIN e usa o roteiro de `docs/TESTES_PROPRIETARIA.md`.

## O que a proprietária faz
Abrir o endereço no tablet, digitar o e-mail, digitar o PIN recebido, usar. Nada mais. Para encerrar o teste: pedir para desativar o app do Access.

## Autorizações necessárias (nenhuma concedida)
(a) criação do Worker e do app Access; (b) migrações remotas no D1 de teste; (c) deploy; (d) uso real do Workers AI nesse ambiente; (e) lista de e-mails autorizados.
