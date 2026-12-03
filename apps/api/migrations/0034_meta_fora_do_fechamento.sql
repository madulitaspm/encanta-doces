-- D14 (decisão da proprietária, 03/12/2026): todas as metas do período entram no snapshot do fechamento,
-- com possibilidade de EXCLUIR uma meta específica. MIGRAÇÃO ADITIVA: só acrescenta a coluna (0 = entra).
ALTER TABLE metas ADD COLUMN fora_do_fechamento INTEGER NOT NULL DEFAULT 0
  CHECK (fora_do_fechamento IN (0, 1));
