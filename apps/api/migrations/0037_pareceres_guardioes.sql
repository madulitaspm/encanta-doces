-- Pareceres privados de uma execução. A trilha pública de ferramenta só carrega metadados.
CREATE TABLE agente_pareceres (
  empresa_id TEXT NOT NULL,
  resposta_id TEXT NOT NULL,
  ordem INTEGER NOT NULL CHECK (ordem BETWEEN 1 AND 2),
  usuario_id TEXT NOT NULL,
  perfil TEXT NOT NULL,
  solicitante TEXT NOT NULL,
  destino TEXT NOT NULL,
  objetivo_ref TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('respondida', 'esclarecimento', 'indisponivel', 'falhou')),
  texto TEXT CHECK (texto IS NULL OR length(texto) <= 600),
  fontes TEXT NOT NULL DEFAULT '[]',
  criado_em INTEGER NOT NULL,
  PRIMARY KEY (empresa_id, resposta_id, ordem, destino),
  FOREIGN KEY (resposta_id, empresa_id) REFERENCES agente_respostas (id, empresa_id)
);
