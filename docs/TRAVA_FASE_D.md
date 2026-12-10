# Trava técnica da fase D e fase `estado`

Contexto: na execução `48570964528` a fase D rodou porque as quatro fases usavam o mesmo ambiente
(`ambiente-teste`) e o mesmo revisor; nada distinguia a D das anteriores.

## Travas (todas precisam estar abertas)
1. **Variável `ENCANTA_FASE_D_AUTORIZADA`** (repositório) = SHA completo do commit executado. Ausente,
   vazia ou divergente: o job da D é ignorado antes de pedir qualquer aprovação, e o script também aborta
   (defesa em profundidade, `FASE_D_AUTORIZADA`).
2. **Ambiente próprio `ambiente-teste-d`**: a D usa esse ambiente; os segredos `CLOUDFLARE_API_TOKEN` e
   `ENCANTA_PROPRIETARIA_EMAIL` ficam só nele. Sem o ambiente criado, a D não obtém o token e não roda.
3. **Uso único por commit**: antes de qualquer escrita a D grava `D_AUTORIZACAO:<sha>` no estado do D1
   (INSERT com chave única). Reexecutar o mesmo commit aborta; é preciso novo commit e nova variável.

## Quem faz o quê
Claude: implementação e testes. Jarvis: auditoria independente (sem identidade no GitHub). Maduh: criar o
ambiente, a variável e aprovar no GitHub. Não cadastrar o Jarvis como revisor.

## Plano do GitHub
O repositório é público, então ambientes com revisores e restrição de branch estão disponíveis sem
contratação. Observação: com um único revisor humano, o GitHub não impede a auto-aprovação; a proteção
efetiva é a variável do SHA (passo deliberado e separado) mais o ambiente próprio e o uso único.

## Fase `estado` (somente leitura)
`workflow_dispatch` → fase `estado`, executar, autorização `AUTORIZADO-LEITURA`. Só GET. Informa: Worker
consultado, `workers.dev`, `previews_enabled`, crons, NOMES dos segredos e tipos de bindings.
Não lê o D1 e recusa qualquer operação que não seja GET.
