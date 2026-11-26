# ADR 0005 — IA substituível, simulada nos testes e com controle de consumo

- **Data:** 2026-11-26 · **Status:** proposta para auditoria
- **Decisão:**
  - Interface única `ProvedorIA` (`packages/ai`), escolhida por `AI_PROVIDER`. Nesta fase só existem `simulado` e `nenhum`; qualquer outro valor é recusado.
  - `ProvedorSimulado` responde apenas fixtures cadastradas (erro `SEM_FIXTURE` para o resto). Toda resposta leva `simulacao: true`, provedor `SIMULADO` e aviso textual; o construtor recusa ambientes diferentes de development/test. A API também recusa `AI_PROVIDER=simulado` fora desses ambientes e sinaliza `x-encanta-ia: SIMULADA`.
  - **Consumo:** antes de chamar, reserva-se atomicamente no D1 a estimativa (limite superior) contra os orçamentos diário e mensal (duas guardas + INSERT no mesmo lote). Depois da chamada, liquida-se o custo real; em falha, liquida-se pela estimativa (conservador). Orçamento ausente = 0. As tabelas de preço usadas nos testes são fictícias.
- **Limitação:** se o custo real superar a estimativa, o total pode exceder o orçamento no máximo pela diferença de uma chamada; as reservas seguintes ficam bloqueadas. Estimativas devem usar o limite máximo de tokens de saída.
