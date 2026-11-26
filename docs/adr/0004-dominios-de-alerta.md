# ADR 0004 — Três domínios de prazo e alerta

- **Data:** 2026-11-26 · **Status:** proposta para auditoria
- **Contexto:** Auditoria 001, ponto 9; p.17: "vencimento de contas não é validade de alimento; ambos devem ser visíveis, com tratamento diferente".
- **Decisão** (`packages/domain/src/prazos.ts`, `lotes.ts`): tipos, funções e listas separadas:
  - `validade_alimentar` (lotes; responsável: Produção). Vencido ou sem validade confirmada → bloquear oferta e reserva; ação: descarte ou avaliação segura. Nunca prorroga.
  - `vencimento_financeiro` (contas e parcelas; responsável: Financeiro). Só alerta contas abertas; `marcarPago` exige comprovante ou confirmação.
  - `compromisso` (entrega, pedido, fornecedor, obrigação, tarefa, campanha; responsáveis em `RESPONSAVEL_PRAZO`). Conclusão só com evidência.
- Janelas comuns: vencido, hoje, 7 dias, 30 dias, futuro, no fuso America/Sao_Paulo. Deduplicação por `dominio:item:janela`.
- **Valores provisórios** (aguardam a proprietária): antecedências de 2, 7 e 2 dias; lote **não** é ofertado no próprio dia da validade (`ofertarNoDiaDaValidade = false`, padrão conservador).
