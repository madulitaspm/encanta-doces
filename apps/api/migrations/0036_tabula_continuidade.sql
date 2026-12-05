-- Cada tentativa encontra a mesma conversa e a mesma mensagem após reenvio ou reinício.
CREATE TABLE tabula_etapas (
  empresa_id TEXT NOT NULL,
  rodada_id TEXT NOT NULL,
  ordem INTEGER NOT NULL CHECK (ordem BETWEEN 1 AND 8),
  tentativa INTEGER NOT NULL CHECK (tentativa > 0),
  sala TEXT NOT NULL,
  sintese INTEGER NOT NULL CHECK (sintese IN (0, 1)),
  conversa_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  PRIMARY KEY (empresa_id, rodada_id, ordem, tentativa),
  UNIQUE (empresa_id, conversa_id),
  FOREIGN KEY (rodada_id, empresa_id) REFERENCES tabula_rodadas (id, empresa_id),
  FOREIGN KEY (conversa_id, empresa_id) REFERENCES conversas (id, empresa_id)
);
