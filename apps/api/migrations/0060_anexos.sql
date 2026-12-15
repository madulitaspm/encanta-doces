-- Aditiva: anexos (fase 1, sem R2). Guarda só o TEXTO extraído e os metadados; o arquivo original NÃO é armazenado.
-- Um anexo pertence a UMA empresa e a UM vínculo (conversa, rodada da Tábula ou importação do Livro de Encantamentos).
-- O mesmo conteúdo (sha256) no mesmo vínculo é processado uma única vez.
CREATE TABLE anexos (
  id            TEXT PRIMARY KEY,
  empresa_id    TEXT NOT NULL REFERENCES empresas (id),
  autor_id      TEXT NOT NULL REFERENCES usuarios (id),
  vinculo       TEXT NOT NULL CHECK (vinculo IN ('conversa', 'rodada', 'livro')),
  vinculo_id    TEXT NOT NULL CHECK (length(vinculo_id) BETWEEN 1 AND 80),
  nome          TEXT NOT NULL CHECK (length(nome) BETWEEN 1 AND 200),
  tipo          TEXT NOT NULL CHECK (tipo IN ('txt', 'csv', 'pdf')),
  tamanho       INTEGER NOT NULL CHECK (tamanho BETWEEN 1 AND 10485760),
  paginas       INTEGER CHECK (paginas IS NULL OR paginas BETWEEN 1 AND 20),
  sha256        TEXT NOT NULL CHECK (length(sha256) = 64),
  estado        TEXT NOT NULL CHECK (estado IN ('extraido', 'falhou', 'excluido')),
  motivo        TEXT,
  caracteres    INTEGER NOT NULL DEFAULT 0 CHECK (caracteres >= 0),
  truncado      INTEGER NOT NULL DEFAULT 0 CHECK (truncado IN (0, 1)),
  reaproveitado INTEGER NOT NULL DEFAULT 0 CHECK (reaproveitado IN (0, 1)),
  criado_em     INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL
);
CREATE UNIQUE INDEX anexos_conteudo_no_vinculo
  ON anexos (empresa_id, vinculo, vinculo_id, sha256) WHERE estado <> 'excluido';
CREATE INDEX anexos_por_vinculo ON anexos (empresa_id, vinculo, vinculo_id, criado_em);
CREATE INDEX anexos_por_empresa_dia ON anexos (empresa_id, criado_em);

CREATE TABLE anexo_trechos (
  anexo_id   TEXT NOT NULL REFERENCES anexos (id),
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  ordem      INTEGER NOT NULL CHECK (ordem >= 1),
  origem     TEXT NOT NULL CHECK (length(origem) BETWEEN 1 AND 60),
  pagina     INTEGER CHECK (pagina IS NULL OR pagina >= 1),
  texto      TEXT NOT NULL CHECK (length(texto) BETWEEN 1 AND 4000),
  PRIMARY KEY (anexo_id, ordem)
);
CREATE INDEX anexo_trechos_por_empresa ON anexo_trechos (empresa_id, anexo_id);

-- Isolamento: o trecho só pode apontar para um anexo da MESMA empresa.
CREATE TRIGGER anexo_trechos_mesma_empresa BEFORE INSERT ON anexo_trechos
BEGIN
  SELECT RAISE(ABORT, 'ANEXO_DE_OUTRA_EMPRESA')
   WHERE NOT EXISTS (SELECT 1 FROM anexos a WHERE a.id = NEW.anexo_id AND a.empresa_id = NEW.empresa_id);
END;
