-- F02: formato da publicação e mídias ordenadas (carrossel) vinculadas por hash à versão aprovada. Aditiva.
ALTER TABLE social_publicacoes ADD COLUMN formato TEXT NOT NULL DEFAULT 'imagem'
  CHECK (formato IN ('imagem', 'carrossel', 'reels', 'story', 'video'));

CREATE TABLE social_publicacao_midias (
  publicacao_id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  ordem INTEGER NOT NULL CHECK (ordem BETWEEN 1 AND 10),
  material_id TEXT NOT NULL,
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  PRIMARY KEY (publicacao_id, ordem),
  FOREIGN KEY (publicacao_id, empresa_id) REFERENCES social_publicacoes (id, empresa_id)
);
CREATE TRIGGER social_publicacao_midias_imutavel BEFORE UPDATE ON social_publicacao_midias
BEGIN
  SELECT RAISE(ABORT, 'VERSAO_APROVADA_IMUTAVEL');
END;
CREATE TRIGGER social_publicacao_midias_sem_exclusao BEFORE DELETE ON social_publicacao_midias
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER social_publicacoes_formato_imutavel BEFORE UPDATE OF formato ON social_publicacoes
BEGIN
  SELECT RAISE(ABORT, 'VERSAO_APROVADA_IMUTAVEL');
END;
