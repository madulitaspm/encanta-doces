-- Busca de notas privadas. A fonte de verdade continua em agente_memorias.
ALTER TABLE agente_memorias ADD COLUMN origem TEXT NOT NULL DEFAULT 'legada';
ALTER TABLE agente_memorias ADD COLUMN categoria TEXT NOT NULL DEFAULT 'lembrete';
ALTER TABLE agente_memorias ADD COLUMN importancia INTEGER NOT NULL DEFAULT 1;
ALTER TABLE agente_memorias ADD COLUMN versao INTEGER NOT NULL DEFAULT 1;
ALTER TABLE agente_memorias ADD COLUMN atualizado_em INTEGER;
ALTER TABLE agente_memorias ADD COLUMN chave_normalizada TEXT;
ALTER TABLE agente_memorias ADD COLUMN assunto TEXT;
ALTER TABLE agente_memorias ADD COLUMN chave_assunto TEXT;
CREATE UNIQUE INDEX agente_memorias_assunto
  ON agente_memorias (empresa_id, usuario_id, guardiao, chave_assunto);
CREATE UNIQUE INDEX agente_memorias_chave
  ON agente_memorias (empresa_id, usuario_id, guardiao, chave_normalizada);

CREATE VIRTUAL TABLE agente_memorias_fts USING fts5(
  conteudo, assunto, content='agente_memorias', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2'
);
CREATE TRIGGER agente_memorias_indexar AFTER INSERT ON agente_memorias
BEGIN
  INSERT INTO agente_memorias_fts(rowid, conteudo, assunto) VALUES (NEW.rowid, NEW.conteudo, NEW.assunto);
END;
CREATE TRIGGER agente_memorias_desindexar AFTER DELETE ON agente_memorias
BEGIN
  INSERT INTO agente_memorias_fts(agente_memorias_fts, rowid, conteudo, assunto)
    VALUES ('delete', OLD.rowid, OLD.conteudo, OLD.assunto);
END;
CREATE TRIGGER agente_memorias_reindexar AFTER UPDATE OF conteudo, assunto ON agente_memorias
BEGIN
  INSERT INTO agente_memorias_fts(agente_memorias_fts, rowid, conteudo, assunto)
    VALUES ('delete', OLD.rowid, OLD.conteudo, OLD.assunto);
  INSERT INTO agente_memorias_fts(rowid, conteudo, assunto) VALUES (NEW.rowid, NEW.conteudo, NEW.assunto);
END;
INSERT INTO agente_memorias_fts(agente_memorias_fts, rank) VALUES ('secure-delete', 1);
INSERT INTO agente_memorias_fts(agente_memorias_fts) VALUES ('rebuild');

-- Bloqueia reuso de contexto conversacional anterior a uma correção ou exclusão de nota.
-- As conversas originais continuam disponíveis no histórico privado.
CREATE TABLE agente_contexto_corte (
  empresa_id TEXT NOT NULL,
  usuario_id TEXT NOT NULL,
  guardiao TEXT NOT NULL,
  nao_reutilizar_ate INTEGER NOT NULL,
  PRIMARY KEY (empresa_id, usuario_id, guardiao)
);
