-- D11: preservar contagens legadas; novas contagens registram o saldo e a versão
-- observados na preparação da proposta, sem mudar o retrato imutável de abertura.
ALTER TABLE inventario_contagens ADD COLUMN saldo_referencia_milesimos INTEGER
  CHECK (saldo_referencia_milesimos >= 0);
ALTER TABLE inventario_contagens ADD COLUMN versao_lote_referencia INTEGER
  CHECK (versao_lote_referencia >= 1);
