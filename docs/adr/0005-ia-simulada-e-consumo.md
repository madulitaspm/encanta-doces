# ADR 0005 — IA substituível, simulada nos testes e com controle de consumo

- **Data:** 2026-11-26 · **Status:** proposta para auditoria
- **Decisão:**
  - Interface única `ProvedorIA` (`packages/ai`), escolhida por `AI_PROVIDER`. Nesta fase só existem `simulado` e `nenhum`; qualquer outro valor é recusado.
  - `ProvedorSimulado` responde apenas fixtures cadastradas (erro `SEM_FIXTURE` para o resto). Toda resposta leva `simulacao: true`, provedor `SIMULADO` e aviso textual; o construtor recusa ambientes diferentes de development/test. A API também recusa `AI_PROVIDER=simulado` fora desses ambientes e sinaliza `x-encanta-ia: SIMULADA`.
  - **Consumo:** antes de chamar, reserva-se atomicamente no D1 a estimativa (limite superior) contra os orçamentos diário e mensal (duas guardas + INSERT no mesmo lote). Depois da chamada, liquida-se o custo real; em falha, liquida-se pela estimativa (conservador). Orçamento ausente = 0. As tabelas de preço usadas nos testes são fictícias.
- **Revisão (Auditoria 003):**
  - **Estimativa ≠ limite.** O orçamento reserva o **limite máximo verificável** da chamada (`limitePorChamada`), nunca a estimativa. Assim, chamadas concorrentes cujo custo real supere a estimativa continuam dentro do orçamento.
  - **Provedor sem limite verificável é recusado** (`LIMITE_NAO_VERIFICAVEL`). Provedor não simulado é recusado (`USO_PROIBIDO`): a API real continua bloqueada.
  - **Violação de limite.** Custo real acima do limite, ou uso inválido informado pelo provedor, é registrado e bloqueia novas reservas (`IA_BLOQUEADA`) até revisão humana.
  - **Falha do fornecedor:** liquida pelo limite (desfecho `falha_provedor`). O provedor é chamado uma única vez.
  - **Falha de liquidação** (persistência): a reserva permanece, contando pelo limite. A resposta é entregue com uma pendência para reconciliação; o provedor não é repetido.
  - **Liquidação idempotente:** repetir com os mesmos valores devolve `ja_liquidado`; valores diferentes devolvem `conflito`. O Cron liquida pelo limite, com desfecho `expirada`, as reservas abertas há mais de 1 h.
  - **Migração 0002** (aditiva): colunas `limite_reservado_micro_usd` e `desfecho`.
- **Requisito antes de integrar uma API real:** o adaptador real precisa impor `max_tokens` no próprio pedido ao fornecedor e contar a entrada pelo limite superior, com tabela de preço versionada. A integração depende de autorização explícita.
