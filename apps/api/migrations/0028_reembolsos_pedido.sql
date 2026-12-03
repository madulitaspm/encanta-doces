-- D07: reembolso ligado ao pedido de forma imutável. Aditiva. Serve para (a) descontar reembolsos
-- anteriores do excedente apurado e (b) impedir, no momento da aprovação, que duas propostas
-- pendentes devolvam o mesmo excedente duas vezes.
CREATE TABLE reembolsos_pedido (
  empresa_id TEXT NOT NULL,
  movimento_id TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  valor_centavos INTEGER NOT NULL CHECK (valor_centavos > 0),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  PRIMARY KEY (empresa_id, movimento_id),
  FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedidos (id, empresa_id)
);
CREATE INDEX reembolsos_pedido_pedido ON reembolsos_pedido (empresa_id, pedido_id);
CREATE TRIGGER reembolsos_pedido_imutavel BEFORE UPDATE ON reembolsos_pedido
BEGIN
  SELECT RAISE(ABORT, 'REEMBOLSO_IMUTAVEL');
END;
CREATE TRIGGER reembolsos_pedido_sem_exclusao BEFORE DELETE ON reembolsos_pedido
BEGIN
  SELECT RAISE(ABORT, 'REEMBOLSO_IMUTAVEL');
END;
