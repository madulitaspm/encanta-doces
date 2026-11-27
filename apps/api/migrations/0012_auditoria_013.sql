-- Auditoria 013 — ajustes finais da apuração temporal. Migração ADITIVA (0001–0011 intactas).

-- ---------- 1. data efetiva de ORIGEM das parcelas ----------
-- Parcela original: competência do título; parcela de renegociação: data da renegociação.
ALTER TABLE parcelas ADD COLUMN data_efetiva TEXT;
DROP TRIGGER parcelas_imutaveis;
UPDATE parcelas SET data_efetiva = COALESCE(
    (SELECT MIN(aj.data_efetiva) FROM parcela_ajustes aj
      WHERE aj.empresa_id = parcelas.empresa_id AND aj.motivo = 'renegociacao'
        AND aj.referencia_id = parcelas.titulo_id AND aj.proposta_id = parcelas.proposta_id),
    (SELECT t.competencia FROM titulos t WHERE t.id = parcelas.titulo_id AND t.empresa_id = parcelas.empresa_id))
 WHERE data_efetiva IS NULL;
CREATE TRIGGER parcelas_imutaveis BEFORE UPDATE ON parcelas
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER parcelas_data_efetiva BEFORE INSERT ON parcelas
WHEN NEW.data_efetiva IS NULL OR NEW.data_efetiva NOT GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'
  OR NEW.data_efetiva < (SELECT t.competencia FROM titulos t WHERE t.id = NEW.titulo_id AND t.empresa_id = NEW.empresa_id)
BEGIN
  SELECT RAISE(ABORT, 'DATA_EFETIVA_INCOERENTE');
END;

-- ---------- 3. data LOCAL de abertura da conta (fuso da empresa) ----------
ALTER TABLE contas_financeiras ADD COLUMN data_abertura TEXT;
DROP TRIGGER contas_financeiras_imutaveis;
-- Registros anteriores: data de registro em UTC (aproximação documentada).
UPDATE contas_financeiras SET data_abertura = date(criado_em / 1000, 'unixepoch') WHERE data_abertura IS NULL;
CREATE TRIGGER contas_financeiras_imutaveis BEFORE UPDATE ON contas_financeiras
WHEN NOT (NEW.ativa <> OLD.ativa AND NEW.id = OLD.id AND NEW.empresa_id = OLD.empresa_id AND NEW.nome = OLD.nome
  AND NEW.tipo = OLD.tipo AND NEW.natureza = OLD.natureza AND NEW.data_abertura IS OLD.data_abertura)
BEGIN
  SELECT RAISE(ABORT, 'CONTA_ALTERACAO_INVALIDA');
END;
CREATE TRIGGER contas_financeiras_data_abertura BEFORE INSERT ON contas_financeiras
WHEN NEW.data_abertura IS NULL OR NEW.data_abertura NOT GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'
BEGIN
  SELECT RAISE(ABORT, 'DATA_ABERTURA_OBRIGATORIA');
END;

-- ---------- 2. saldo inicial: correção (mesma referência) ≠ nova referência ----------
-- Correção substitui a linha da MESMA data de referência (substitui_id); nova referência não
-- substitui nada. Linha ativa = não substituída. Cada período usa a ativa de maior data ≤ corte.
CREATE TRIGGER saldos_iniciais_correcao_mesma_referencia BEFORE INSERT ON saldos_iniciais
WHEN NEW.substitui_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM saldos_iniciais s WHERE s.id = NEW.substitui_id AND s.empresa_id = NEW.empresa_id
    AND s.conta_id = NEW.conta_id AND s.data_referencia = NEW.data_referencia)
BEGIN
  SELECT RAISE(ABORT, 'CORRECAO_DE_OUTRA_REFERENCIA');
END;
CREATE UNIQUE INDEX saldos_iniciais_substituicao_unica ON saldos_iniciais (empresa_id, substitui_id) WHERE substitui_id IS NOT NULL;
