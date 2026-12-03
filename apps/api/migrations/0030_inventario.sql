-- D11: inventário físico guiado. Aditiva. Nada é ajustado aqui: o inventário só registra a base
-- (retrato do estoque na abertura), as contagens e as divergências. O ajuste efetivo do estoque
-- nasce de propostas de movimento (ajuste/perda/descarte) decididas na Central pela proprietária.
CREATE TABLE inventarios (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'aberto' CHECK (estado IN ('aberto', 'encerrado')),
  observacao TEXT CHECK (observacao IS NULL OR length(observacao) <= 500),
  aberto_em INTEGER NOT NULL,
  aberto_proposta_id TEXT NOT NULL,
  encerrado_em INTEGER,
  encerrado_proposta_id TEXT,
  UNIQUE (id, empresa_id)
);
-- Um único inventário aberto por empresa.
CREATE UNIQUE INDEX inventario_um_aberto ON inventarios (empresa_id) WHERE estado = 'aberto';
CREATE TRIGGER inventarios_transicao BEFORE UPDATE ON inventarios
WHEN NOT (OLD.estado = 'aberto' AND NEW.estado = 'encerrado' AND NEW.id = OLD.id
          AND NEW.empresa_id = OLD.empresa_id AND NEW.aberto_em = OLD.aberto_em
          AND NEW.aberto_proposta_id = OLD.aberto_proposta_id)
BEGIN
  SELECT RAISE(ABORT, 'INVENTARIO_IMUTAVEL');
END;
CREATE TRIGGER inventarios_sem_exclusao BEFORE DELETE ON inventarios
BEGIN
  SELECT RAISE(ABORT, 'INVENTARIO_IMUTAVEL');
END;

-- Retrato do estoque na abertura (lotes com saldo). Imutável.
CREATE TABLE inventario_base (
  inventario_id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  lote_id TEXT NOT NULL,
  item_tipo TEXT NOT NULL,
  insumo_id TEXT,
  produto_id TEXT,
  validade TEXT,
  validade_status TEXT NOT NULL,
  saldo_milesimos INTEGER NOT NULL,
  reservado_milesimos INTEGER NOT NULL,
  PRIMARY KEY (inventario_id, lote_id),
  FOREIGN KEY (inventario_id, empresa_id) REFERENCES inventarios (id, empresa_id)
);
CREATE TRIGGER inventario_base_imutavel BEFORE UPDATE ON inventario_base
BEGIN
  SELECT RAISE(ABORT, 'INVENTARIO_IMUTAVEL');
END;
CREATE TRIGGER inventario_base_sem_exclusao BEFORE DELETE ON inventario_base
BEGIN
  SELECT RAISE(ABORT, 'INVENTARIO_IMUTAVEL');
END;

-- Contagens físicas: cada recontagem é uma nova linha (numero cresce); vale a última. Imutável.
CREATE TABLE inventario_contagens (
  id TEXT PRIMARY KEY,
  inventario_id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  lote_id TEXT NOT NULL,
  numero INTEGER NOT NULL CHECK (numero >= 1),
  quantidade_milesimos INTEGER NOT NULL CHECK (quantidade_milesimos >= 0),
  justificativa TEXT CHECK (justificativa IS NULL OR length(justificativa) <= 500),
  evidencia TEXT CHECK (evidencia IS NULL OR length(evidencia) <= 500),
  destino TEXT CHECK (destino IS NULL OR destino IN ('perda', 'descarte')),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (inventario_id, lote_id, numero),
  FOREIGN KEY (inventario_id, lote_id) REFERENCES inventario_base (inventario_id, lote_id)
);
CREATE TRIGGER inventario_contagens_imutavel BEFORE UPDATE ON inventario_contagens
BEGIN
  SELECT RAISE(ABORT, 'INVENTARIO_IMUTAVEL');
END;
CREATE TRIGGER inventario_contagens_sem_exclusao BEFORE DELETE ON inventario_contagens
BEGIN
  SELECT RAISE(ABORT, 'INVENTARIO_IMUTAVEL');
END;

-- Divergências apuradas no encerramento e o movimento proposto para cada uma. Imutável.
CREATE TABLE inventario_divergencias (
  inventario_id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  lote_id TEXT NOT NULL,
  esperado_milesimos INTEGER NOT NULL,
  contado_milesimos INTEGER NOT NULL,
  diferenca_milesimos INTEGER NOT NULL,
  destino TEXT NOT NULL CHECK (destino IN ('ajuste_positivo', 'ajuste_negativo', 'perda', 'descarte')),
  movimento_id TEXT NOT NULL,
  justificativa TEXT NOT NULL,
  PRIMARY KEY (inventario_id, lote_id),
  FOREIGN KEY (inventario_id, empresa_id) REFERENCES inventarios (id, empresa_id)
);
CREATE TRIGGER inventario_divergencias_imutavel BEFORE UPDATE ON inventario_divergencias
BEGIN
  SELECT RAISE(ABORT, 'INVENTARIO_IMUTAVEL');
END;
CREATE TRIGGER inventario_divergencias_sem_exclusao BEFORE DELETE ON inventario_divergencias
BEGIN
  SELECT RAISE(ABORT, 'INVENTARIO_IMUTAVEL');
END;
