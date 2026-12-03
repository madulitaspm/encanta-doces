-- Tábula coletiva: registro persistente de cada rodada. MIGRAÇÃO ADITIVA.
-- A rodada pertence a quem a abriu (como as conversas). A fala copia a resposta que o PRÓPRIO servidor
-- já guardou em `agente_respostas` (nunca texto enviado pelo cliente).
CREATE TABLE tabula_rodadas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  autor_id TEXT NOT NULL,
  pergunta TEXT NOT NULL CHECK (length(pergunta) BETWEEN 1 AND 1500),
  participantes TEXT NOT NULL,
  com_sintese INTEGER NOT NULL CHECK (com_sintese IN (0, 1)),
  estado TEXT NOT NULL CHECK (estado IN ('aberta', 'concluida', 'interrompida')),
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id)
);
CREATE INDEX tabula_rodadas_autor ON tabula_rodadas (empresa_id, autor_id, criado_em);

CREATE TABLE tabula_falas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  rodada_id TEXT NOT NULL,
  ordem INTEGER NOT NULL,
  sala TEXT NOT NULL,
  sintese INTEGER NOT NULL CHECK (sintese IN (0, 1)),
  conversa_id TEXT,
  mensagem_id TEXT,
  estado TEXT NOT NULL CHECK (estado IN ('respondida', 'esclarecimento', 'indisponivel', 'falhou', 'sem_resposta')),
  texto TEXT CHECK (texto IS NULL OR length(texto) <= 6000),
  criado_em INTEGER NOT NULL,
  UNIQUE (empresa_id, rodada_id, ordem),
  FOREIGN KEY (rodada_id, empresa_id) REFERENCES tabula_rodadas (id, empresa_id)
);
CREATE TRIGGER tabula_falas_sem_update BEFORE UPDATE ON tabula_falas
BEGIN
  SELECT RAISE(ABORT, 'FALA_IMUTAVEL');
END;
CREATE TRIGGER tabula_falas_sem_delete BEFORE DELETE ON tabula_falas
BEGIN
  SELECT RAISE(ABORT, 'FALA_IMUTAVEL');
END;
