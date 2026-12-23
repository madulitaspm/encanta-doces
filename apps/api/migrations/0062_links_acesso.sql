-- Grimorium — migração 0062 (aditiva): links seguros de uso único enviados por e-mail.
--  • 'cadastro'   : emitido quando a Hotmart confirma a compra; leva à criação da senha e da empresa.
--  • 'recuperacao': emitido por "Esqueci minha senha"; leva à nova senha.
-- Só o HASH do token fica no banco (o token vai apenas no e-mail). Uso único, expiração e revogação.
CREATE TABLE links_acesso (
  id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL CHECK (tipo IN ('cadastro', 'recuperacao')),
  token_hash TEXT NOT NULL UNIQUE,
  compra_id TEXT REFERENCES hotmart_compras (id),
  usuario_id TEXT REFERENCES usuarios (id),
  criado_em INTEGER NOT NULL,
  expira_em INTEGER NOT NULL,
  usado_em INTEGER,
  revogado_em INTEGER,
  CHECK (expira_em > criado_em),
  CHECK (
    (tipo = 'cadastro' AND compra_id IS NOT NULL AND usuario_id IS NULL) OR
    (tipo = 'recuperacao' AND usuario_id IS NOT NULL AND compra_id IS NULL)
  )
);
CREATE INDEX idx_links_compra ON links_acesso (compra_id, criado_em);
CREATE INDEX idx_links_usuario ON links_acesso (usuario_id, criado_em);
