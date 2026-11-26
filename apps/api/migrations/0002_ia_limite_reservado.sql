-- Encanta Doces — migração 0002 (correções da Auditoria 003). Somente aditiva.
-- Distingue estimativa (informativa) de limite máximo reservado e registra o desfecho
-- da chamada para liquidação/reconciliação idempotente.
ALTER TABLE ia_consumo ADD COLUMN limite_reservado_micro_usd INTEGER
  CHECK (limite_reservado_micro_usd IS NULL OR limite_reservado_micro_usd >= 0);

ALTER TABLE ia_consumo ADD COLUMN desfecho TEXT
  CHECK (desfecho IS NULL OR desfecho IN ('sucesso', 'falha_provedor', 'expirada'));
