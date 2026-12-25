-- Identidade individual do Cloudflare Zero Trust Access (aditiva). O vínculo é (emissor, assunto) → usuário interno.
-- O e-mail só serve para o PRIMEIRO vínculo; depois vale o assunto (sub), que não muda quando o e-mail muda.
CREATE TABLE IF NOT EXISTS identidades_access (
  id TEXT PRIMARY KEY,
  emissor TEXT NOT NULL,
  assunto TEXT NOT NULL,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  criado_em INTEGER NOT NULL,
  ultimo_uso_em INTEGER NOT NULL,
  CHECK (length(emissor) BETWEEN 10 AND 200),
  CHECK (length(assunto) BETWEEN 8 AND 128)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_identidades_access_sub ON identidades_access (emissor, assunto);
CREATE UNIQUE INDEX IF NOT EXISTS idx_identidades_access_usuario ON identidades_access (usuario_id);
