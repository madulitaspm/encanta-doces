-- Encanta Doces — migração 0005 (correções da Auditoria 006). Somente aditiva; D1 LOCAL.
-- Assinatura da composição gravada na versão: permite que a guarda ATÔMICA do lote de
-- execução detecte novos candidatos de identidade por composição (além de nome e origem).
ALTER TABLE receita_versoes ADD COLUMN assinatura TEXT;

CREATE INDEX receita_versoes_assinatura ON receita_versoes (empresa_id, assinatura) WHERE status = 'vigente';

CREATE TRIGGER receita_versoes_assinatura_imutavel BEFORE UPDATE OF assinatura ON receita_versoes
WHEN NEW.assinatura IS NOT OLD.assinatura
BEGIN
  SELECT RAISE(ABORT, 'VERSAO_IMUTAVEL');
END;
