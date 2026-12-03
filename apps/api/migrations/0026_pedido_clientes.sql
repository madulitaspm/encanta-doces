-- D05: vínculo de pedido com cliente por IDENTIFICADOR ÚNICO. Aditiva (a tabela `pedidos` e seus
-- gatilhos não são alterados). O vínculo é imutável: nasce com o pedido ou por proposta aprovada,
-- uma única vez por pedido. Nunca há união/vínculo automático por semelhança de nome.
CREATE TABLE pedido_clientes (
  empresa_id TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  cliente_id TEXT NOT NULL,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  PRIMARY KEY (empresa_id, pedido_id),
  FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedidos (id, empresa_id)
);
CREATE INDEX pedido_clientes_cliente ON pedido_clientes (empresa_id, cliente_id);
CREATE TRIGGER pedido_clientes_imutavel BEFORE UPDATE ON pedido_clientes
BEGIN
  SELECT RAISE(ABORT, 'VINCULO_IMUTAVEL');
END;
CREATE TRIGGER pedido_clientes_sem_exclusao BEFORE DELETE ON pedido_clientes
BEGIN
  SELECT RAISE(ABORT, 'VINCULO_IMUTAVEL');
END;
