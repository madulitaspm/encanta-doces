-- Auditoria 012 — apuração temporal, consistência e revisão de fechamentos. Migração ADITIVA
-- (0001–0010 intactas). Fatos financeiros passam a ter DATA EFETIVA explícita, distinta da
-- data de registro (criado_em), para que indicadores e fechamentos históricos respeitem o corte.

-- ---------- data efetiva das alocações, ajustes e cancelamentos ----------
ALTER TABLE alocacoes ADD COLUMN data_efetiva TEXT;
ALTER TABLE parcela_ajustes ADD COLUMN data_efetiva TEXT;
ALTER TABLE pedido_cancelamentos ADD COLUMN data_efetiva TEXT;

-- Preenchimento único dos registros anteriores (triggers de imutabilidade recriados idênticos).
DROP TRIGGER alocacoes_imutaveis;
DROP TRIGGER parcela_ajustes_imutaveis;
DROP TRIGGER pedido_cancelamentos_imutaveis;

-- Alocação positiva: data de caixa do movimento; estorno de alocação: data do movimento de estorno.
UPDATE alocacoes SET data_efetiva = CASE
    WHEN valor_centavos > 0 THEN (SELECT m.data_caixa FROM movimentos_financeiros m WHERE m.id = alocacoes.movimento_id AND m.empresa_id = alocacoes.empresa_id)
    ELSE (SELECT e.data_caixa FROM movimentos_financeiros e WHERE e.estorno_de = alocacoes.movimento_id AND e.empresa_id = alocacoes.empresa_id)
  END
 WHERE data_efetiva IS NULL;
-- Ajuste de devolução: data da devolução; demais (registros anteriores): data de registro (UTC).
UPDATE parcela_ajustes SET data_efetiva = COALESCE(
    (SELECT d.data_efetiva FROM devolucoes d WHERE parcela_ajustes.referencia_tipo = 'devolucao' AND d.id = parcela_ajustes.referencia_id AND d.empresa_id = parcela_ajustes.empresa_id),
    date(criado_em / 1000, 'unixepoch'))
 WHERE data_efetiva IS NULL;
UPDATE pedido_cancelamentos SET data_efetiva = date(criado_em / 1000, 'unixepoch') WHERE data_efetiva IS NULL;

CREATE TRIGGER alocacoes_imutaveis BEFORE UPDATE ON alocacoes
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER parcela_ajustes_imutaveis BEFORE UPDATE ON parcela_ajustes
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER pedido_cancelamentos_imutaveis BEFORE UPDATE ON pedido_cancelamentos
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- Novos registros: data efetiva obrigatória e coerente com o fato de origem.
CREATE TRIGGER alocacoes_data_efetiva BEFORE INSERT ON alocacoes
WHEN NEW.data_efetiva IS NULL OR NEW.data_efetiva NOT GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'
  OR (NEW.valor_centavos > 0 AND NEW.data_efetiva IS NOT
      (SELECT m.data_caixa FROM movimentos_financeiros m WHERE m.id = NEW.movimento_id AND m.empresa_id = NEW.empresa_id))
  OR (NEW.valor_centavos < 0 AND NEW.data_efetiva IS NOT
      (SELECT e.data_caixa FROM movimentos_financeiros e WHERE e.estorno_de = NEW.movimento_id AND e.empresa_id = NEW.empresa_id))
BEGIN
  SELECT RAISE(ABORT, 'DATA_EFETIVA_INCOERENTE');
END;
CREATE TRIGGER parcela_ajustes_data_efetiva BEFORE INSERT ON parcela_ajustes
WHEN NEW.data_efetiva IS NULL OR NEW.data_efetiva NOT GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'
BEGIN
  SELECT RAISE(ABORT, 'DATA_EFETIVA_OBRIGATORIA');
END;
CREATE TRIGGER pedido_cancelamentos_data_efetiva BEFORE INSERT ON pedido_cancelamentos
WHEN NEW.data_efetiva IS NULL OR NEW.data_efetiva NOT GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'
BEGIN
  SELECT RAISE(ABORT, 'DATA_EFETIVA_OBRIGATORIA');
END;

-- ---------- revisão de períodos antigos: verificação em rodízio, limitada por ciclo ----------
CREATE TABLE fechamento_verificacoes (
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  periodicidade TEXT NOT NULL CHECK (periodicidade IN ('semanal', 'mensal')),
  inicio TEXT NOT NULL,
  verificado_em INTEGER NOT NULL,
  PRIMARY KEY (empresa_id, periodicidade, inicio)
);
