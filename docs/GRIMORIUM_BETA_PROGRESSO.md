# Grimorium beta — relatório de progresso

Branch `claude/conclusao-integral`. Nada foi publicado, nenhum D1 remoto foi tocado, nenhum serviço pago.

## Etapa 1 — Fundadora, seletor e tema por empresa (concluída localmente)

| Item | Estado |
|---|---|
| Migração aditiva `0052_fundadora.sql`: tabela `fundadora` (uma linha, `UNIQUE`) e `empresas.tema` | Pronta, testada com D1 local |
| Designação por código secreto `CODIGO_FUNDADORA` (≥ 24 caracteres, cadastrado na Cloudflare), pela conta já autenticada, uma vez só | Feita; limitada por tentativas; auditada |
| `/api/sessao` informa `tema`, `fundadora`, `fundadoraAberta` em UMA consulta ao D1 (orçamento do plano gratuito preservado: 2 consultas) | Feita |
| Seletor "Meu planner — Encanta Doces / Administração — Grimorium" só para a Fundadora; demais pessoas entram direto | Feito (web) |
| Tema aplicado no documento (`data-tema`) | Mecanismo pronto; o visual Grimorium entra na Etapa 3 |
| Nunca por e-mail digitado; nunca cria conta; não reativa contas | Testado |

**Como a Fundadora é definida (o que você faz depois da publicação):** no painel da Cloudflare, no Worker, cadastre o segredo `CODIGO_FUNDADORA` (24+ caracteres variados). Entre com a sua conta, abra "Minha sessão", use "Designar a Fundadora" e informe o código. Depois, apague o segredo.

**Atenção a registrar:** a Fundadora é a conta que usar o código. Se os dados históricos da Encanta Doces estiverem na empresa da conta antiga (e não na da conta nova), é preciso decidir, com a sua aprovação, qual empresa o seletor abre como "Meu planner". Isso exige olhar o D1 real e não foi feito.

Testes: `fundadora.test.ts` (8), `ambientes.test.tsx` (6), inventário/rotas regenerados, `acesso-passkey` (custo de consultas) verde.

## Etapa 2 — Tábula simultânea, diálogo RPG e cota por empresa (concluída localmente)

| Item | Estado |
|---|---|
| Os Guardiões escolhidos começam a analisar juntos (até 3 inícios por chamada, para caber nas 50 consultas do plano gratuito; os demais seguem no ciclo seguinte) | Feito |
| Ordem de fala = ordem real de conclusão (`agente_respostas.atualizado_em`), sem ordem fixa; gravação atômica e imutável | Feito e testado |
| Falha de um Guardião não derruba os outros; a rodada só fica "interrompida" quando nada mais está rodando; "retomar" refaz só os que falharam, sem repetir chamadas já concluídas | Feito e testado |
| Síntese do Sábio só depois de todos os pareceres | Feito e testado |
| Confirmação de leitura gravada no D1 (migração `0053_tabula_leituras`, rota `POST …/falas/:ordem/lida`), sem chamar a IA | Feito e testado (idempotente, 404 para fala inexistente) |
| Interface RPG: um balão por vez, retrato, nome e especialidade, digitação, primeiro clique mostra o texto completo, segundo confirma a leitura; estados reais por Guardião (aguardando, pensando, pronta, falando, lida, falha); "Os Guardiões ainda estão pensando."; histórico e ata abaixo da mesa | Feito (web) |
| Retomada após sair/atualizar: reabre a rodada salva, com falas, estados e leituras | Feito e testado |
| Cota de IA por empresa configurável (migração `0054_cotas_ia_empresa`); vale o menor entre o teto da empresa e o padrão; o consumo diário já reflete o valor | Feita no servidor; o painel para alterá-la entra na Etapa 4 |

**O que NÃO está provado ainda (e por quê):** esta sessão não tem acesso à Cloudflare, então não foi medido o consumo real de neurons de conversas individuais nem de uma Tábula completa, e não há evidência nova de que os sete Guardiões respondem na plataforma publicada. Isso só se comprova depois da publicação, com a IA ligada. Até lá, a estimativa de quantas confeiteiras cabem na franquia gratuita (10.000 neurons/dia na conta toda, nosso teto de 8.000) fica pendente; qualquer número agora seria chute.

**Testes:** `agentes-ia.test.ts` (4 novos da Tábula simultânea), `agentes-ia-002.test.ts` (3 novos da cota; arquivo 31/31), web `tabula.test.tsx` reescrito para o diálogo RPG, `estatico.test.ts` (23 rotas de escrita), typecheck API e web, ESLint e Prettier sem erros.

## Etapa 3 (parcial) — Precificação em três subabas

- Precificação agora tem **Visão geral**, **Calculadora de preços** (rentabilidade e simulador de promoção já existentes) e **Processos e fichas** (a lista de Receitas e o histórico de preços de insumo, as mesmas telas, sem cadastro duplicado). Componente novo e reutilizável `Subabas` (setas, Home e End; só a subaba aberta consulta o servidor).
- "Receitas" deixou de ser item principal do menu e passou para "Mais áreas"; a rota e o detalhe continuam funcionando.
- Pendente na Etapa 3: camada de execução da Operação (temporizador, pausa, checklists, rendimento real, histórico) e o tema visual Grimorium em React. A baixa automática de estoque ao marcar o ingrediente depende de uma decisão (ver abaixo).
