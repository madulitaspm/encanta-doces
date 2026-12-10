# Trava técnica da fase D e fase `estado`

Contexto: na execução `48570964528` a fase D rodou porque as quatro fases usavam o mesmo ambiente
(`ambiente-teste`) e o mesmo revisor; nada distinguia a D das anteriores.

## Travas (todas precisam estar abertas)
1. **Variável `ENCANTA_FASE_D_AUTORIZADA`** (repositório) = SHA completo do commit executado. Ausente,
   vazia ou divergente: o job da D é ignorado antes de pedir qualquer aprovação, e o script também aborta
   (defesa em profundidade, `FASE_D_AUTORIZADA`).
2. **Ambiente próprio `ambiente-teste-d`** (criado em 10/12/2026: revisora `madulitaspm`, bypass de
   administrador desligado, só a branch `claude/conclusao-integral`): a D usa esse ambiente. Sem o token
   cadastrado nele, a D aborta antes de qualquer chamada ("Falta o segredo do ambiente de revisão").
3. **Uso único por commit**: (a) o job da D só abre na primeira tentativa da execução
   (`github.run_attempt == 1`): "Re-run" nunca reabre a D; (b) antes de qualquer escrita a D grava
   `D_AUTORIZACAO:<sha>` no estado do D1 (INSERT com chave única). Reexecutar o mesmo commit aborta; é
   preciso novo commit e nova variável. Depois do uso, apagar `ENCANTA_FASE_D_AUTORIZADA`.

## Distribuição dos segredos (menor privilégio)
| Ambiente | Segredos | Quem usa |
|---|---|---|
| repositório | nenhum | — |
| `ambiente-teste` | `CLOUDFLARE_API_TOKEN`; `CLOUDFLARE_API_TOKEN_LEITURA` (recomendado) | verificar, B, C; estado |
| `ambiente-teste-d` | `CLOUDFLARE_API_TOKEN`, `ENCANTA_PROPRIETARIA_EMAIL` | só a D |

O workflow só entrega `ENCANTA_PROPRIETARIA_EMAIL` ao passo quando a fase é D; o segredo deve sair do
`ambiente-teste`. Dados pessoais (nome, e-mail, subdomínio da conta) nunca entram no repositório, que é
público: o e-mail vive só no segredo e o endereço publicado vem da variável `ENCANTA_HOST_VALIDACAO`
(mascarada no log). Account ID e ID do D1 continuam versionados de propósito (decisão D11): não são
credenciais e são a âncora do alvo fixo verificado pelo script.

## Quem faz o quê
Claude: implementação e testes. Jarvis: auditoria independente (sem identidade no GitHub). Maduh: criar o
ambiente, a variável e aprovar no GitHub. Não cadastrar o Jarvis como revisor.

## Plano do GitHub
O repositório é público, então ambientes com revisores e restrição de branch estão disponíveis sem
contratação. Observação: com um único revisor humano, o GitHub não impede a auto-aprovação; a proteção
efetiva é a variável do SHA (passo deliberado e separado) mais o ambiente próprio e o uso único.

## Fase `estado` (somente leitura)
Só GET. Informa: Worker consultado, `workers.dev`, `previews_enabled`, crons, NOMES dos segredos e tipos
de bindings. Não consulta nem grava o D1 (só os metadados por GET na confirmação de identidade) e recusa
qualquer operação que não seja GET. Cada item sai como `confirmado` (HTTP 2xx, `success: true` e campo no
formato esperado) ou `inconclusivo` (com o motivo). Conclusão `ESTADO CONFIRMADO` só com todos os itens
confirmados; qualquer pendência dá `ESTADO INCOMPLETO` e o processo termina com código 4 (job vermelho).
Worker inexistente só é confirmado pelo código 10007 da Cloudflare.

**Disparo** (o `workflow_dispatch` não aparece fora da `main`): workflow `estado-privado-branch`.
1. Maduh (ou Claude, com autorização) cria localmente um commit que altera **só**
   `.github/validacao/encanta-estado.txt`, sem enviá-lo.
2. Maduh grava o SHA completo desse commit na variável do repositório `ENCANTA_ESTADO_COMMIT`.
3. Envio do commit (push) → job `autorizar` confere branch, SHA, arquivo único alterado, primeira
   tentativa e que não há outra execução para o mesmo SHA → job `estado` pede aprovação no
   `ambiente-teste` → Maduh aprova → roda só `publicar.mjs estado`.
4. Token: usa `CLOUDFLARE_API_TOKEN_LEITURA` quando existe (recomendado: token próprio com permissões só
   de leitura — *Account Settings: Read*, *Workers Scripts: Read*, *D1: Read*); sem ele, o workflow entrega
   o token geral e o log registra "token — geral". Novo disparo = novo commit e nova variável.

## Atualização 11/12/2026 — simplificação (decisão da proprietária)
Causa do bloqueio: os segredos do `ambiente-teste-d` estavam malformados (a verificação isolada
reprovou o token por espaço/quebra de linha/aspas e o e-mail por formato; as duas checagens são
independentes). Em vez de duplicar o token, a fase D voltou a usar o `ambiente-teste` (token já
validado nas fases B/C). Mantidos: variável `ENCANTA_FASE_D_AUTORIZADA` = SHA exato, primeira
tentativa e uso único no D1. `ENCANTA_PROPRIETARIA_EMAIL` passou a ser OPCIONAL (o vínculo é
idempotente e a conta já existe): ausente, o vínculo é dispensado; presente e malformado, aborta.
Tokens: formatos atuais `cfut_`/`cfat_` + 40 caracteres e checksum, ou 40 alfanuméricos legados
(documentação oficial); `/user/tokens/verify` é o endpoint documentado para token de usuário.
`wrangler-action` só publica (`wrangler deploy`) e não oferece verificação somente leitura; o
publicador próprio foi mantido porque cobre estáticos embutidos, preservação de segredos, trava do
`workers.dev` e fumaça pública já validados.
