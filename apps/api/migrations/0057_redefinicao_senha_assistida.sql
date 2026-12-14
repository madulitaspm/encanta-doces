-- Grimorium — migração 0057 (aditiva): redefinição de senha ASSISTIDA pela Fundadora (sem e-mail).
-- A Fundadora gera um código de uso único (30 min) e o entrega fora do sistema (ex.: WhatsApp). Só o HASH
-- do código fica no banco. Compatível com a infraestrutura gratuita (sem provedor de e-mail).
CREATE TABLE redefinicoes_senha (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios (id),
  token_hash TEXT NOT NULL UNIQUE,
  criado_por TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  expira_em INTEGER NOT NULL,
  usado_em INTEGER,
  CHECK (expira_em > criado_em)
);
CREATE INDEX idx_redefinicoes_usuario ON redefinicoes_senha (usuario_id, criado_em);
