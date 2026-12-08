-- F05: origem verificável do pedido (cupom, referência registrada ou link rastreado) ligada a uma campanha.
-- Só esta evidência permite atribuir venda a campanha; coincidência de datas nunca basta. Aditiva e imutável.
CREATE TABLE pedido_origens (
  empresa_id TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  campanha_id TEXT NOT NULL,
  evidencia_tipo TEXT NOT NULL CHECK (evidencia_tipo IN ('cupom', 'referencia', 'link_rastreado')),
  referencia TEXT NOT NULL CHECK (length(trim(referencia)) BETWEEN 3 AND 120),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  PRIMARY KEY (empresa_id, pedido_id),
  FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedidos (id, empresa_id),
  FOREIGN KEY (campanha_id, empresa_id) REFERENCES conteudos (id, empresa_id)
);
CREATE INDEX pedido_origens_campanha ON pedido_origens (empresa_id, campanha_id);
CREATE TRIGGER pedido_origens_imutavel BEFORE UPDATE ON pedido_origens
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER pedido_origens_sem_exclusao BEFORE DELETE ON pedido_origens
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
