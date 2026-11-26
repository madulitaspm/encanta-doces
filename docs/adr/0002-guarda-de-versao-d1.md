# ADR 0002 — Guardas de lote no D1

- **Data:** 2026-11-26 · **Status:** proposta para auditoria (spike aprovado localmente)
- **Contexto:** o D1 não tem transação interativa. `db.batch()` é atômico, mas `UPDATE … WHERE versao = ?` que não encontra linha **não gera erro** (afeta 0 linhas). Efeitos dependentes no mesmo lote seriam confirmados (demonstrado no teste S-03).
- **Decisão:** todo lote condicionado começa com uma **guarda**, um INSERT em `_guarda` cujo valor `ok` é uma subconsulta escalar:
  `INSERT INTO _guarda (rotulo, ok) VALUES (?, (SELECT 1 FROM t WHERE id = ? AND versao = ?))`.
  Se o registro não existir **ou** a versão divergir, a subconsulta retorna NULL e o trigger `_guarda_falha` executa `RAISE(ABORT, 'GUARDA_FALHOU')`, revertendo o lote inteiro. Quando a guarda passa, `_guarda_passa` executa `RAISE(IGNORE)` e a tabela permanece vazia.
- **Complementos:** a chave idempotente do efeito (UNIQUE em `execucoes_efeitos.chave`) entra no mesmo lote; o lease da tarefa é guardado da mesma forma; restrições `CHECK` (ex.: saldo ≥ 0) e triggers de auditoria append-only. Nomes de tabela passam por whitelist de identificador.
- **Por que não `SELECT ... WHERE id = ?` com INSERT…SELECT:** com registro inexistente, o SELECT retorna zero linhas e o INSERT insere zero linhas **sem erro**. A subconsulta escalar em `VALUES` resolve esse caso (condicionante 1 da Auditoria 002, teste S-10).
- **Limitação:** comprovado em D1 **local** (workerd via Miniflare e `wrangler dev`). A validação em D1 remoto depende de autorização separada (B2).
