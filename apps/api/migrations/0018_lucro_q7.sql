-- Decisão Q7 (02/12/2026): custo médio ponderado como referência; reposição como complemento;
-- custos históricos das vendas preservados; imposto, rateio de despesas fixas e limite do alerta
-- de aumento de custo configuráveis. MIGRAÇÃO ADITIVA (sem DROP/DELETE/UPDATE/RENAME).
-- Parâmetro desconhecido permanece NULL (nunca zero).

ALTER TABLE parametros_custo ADD COLUMN imposto_pb INTEGER
  CHECK (imposto_pb IS NULL OR (imposto_pb >= 0 AND imposto_pb < 10000));
ALTER TABLE parametros_custo ADD COLUMN criterio_rateio TEXT
  CHECK (criterio_rateio IS NULL OR criterio_rateio IN ('por_unidade', 'por_hora', 'percentual_receita'));
ALTER TABLE parametros_custo ADD COLUMN unidades_mes INTEGER
  CHECK (unidades_mes IS NULL OR unidades_mes > 0);
ALTER TABLE parametros_custo ADD COLUMN horas_mes INTEGER
  CHECK (horas_mes IS NULL OR horas_mes > 0);
-- Limite (pontos-base) do aumento do custo de reposição sobre o médio que dispara a sugestão
-- de revisão de preço. Padrão inicial aprovado: 5% (500).
ALTER TABLE parametros_custo ADD COLUMN limite_alerta_pb INTEGER NOT NULL DEFAULT 500
  CHECK (limite_alerta_pb >= 1 AND limite_alerta_pb <= 10000);
-- Lista JSON [{id, nome, valorMensalCentavos, jaContadaNoCusto}] validada na entrada.
ALTER TABLE parametros_custo ADD COLUMN despesas_fixas TEXT NOT NULL DEFAULT '[]';

-- Custo unitário vigente NO MOMENTO da entrega (Q7: custos históricos das vendas preservados).
-- Imutável. custo_unitario_exato NULL = custo desconhecido naquele momento (nunca zero).
CREATE TABLE custo_venda_historico (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  entrega_item_id TEXT NOT NULL,
  produto_id TEXT NOT NULL,
  custo_unitario_exato TEXT,
  ficha_id TEXT,
  ficha_status TEXT,
  registrado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (entrega_item_id),
  FOREIGN KEY (entrega_item_id, empresa_id) REFERENCES entrega_itens (id, empresa_id),
  FOREIGN KEY (produto_id, empresa_id) REFERENCES produtos (id, empresa_id)
);
CREATE INDEX custo_venda_produto ON custo_venda_historico (empresa_id, produto_id);
CREATE TRIGGER custo_venda_historico_imutavel BEFORE UPDATE ON custo_venda_historico
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER custo_venda_historico_sem_delete BEFORE DELETE ON custo_venda_historico
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
