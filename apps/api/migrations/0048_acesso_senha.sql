-- Acesso por e-mail e senha (V1, ambiente de validação). Passkey continua como opção adicional.
-- MIGRAÇÃO ADITIVA: só tabelas novas; nada existente é alterado (sessoes_web exige credencial Passkey,
-- por isso a sessão por senha tem tabela própria; as leituras usam a visão `sessoes_todas`).
-- Senha: só salt + hash PBKDF2 (nunca a senha). Uma credencial de senha por usuário (PK = usuario_id),
-- o que impede, por construção, duas senhas/contas administrativas simultâneas.
CREATE TABLE credenciais_senha (
  usuario_id TEXT PRIMARY KEY REFERENCES usuarios (id),
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,
  iteracoes INTEGER NOT NULL CHECK (iteracoes >= 100000),
  definida_em INTEGER NOT NULL,
  trocada_em INTEGER
);

CREATE TABLE sessoes_senha (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios (id),
  token_hash TEXT NOT NULL UNIQUE,
  aparelho TEXT NOT NULL,
  criada_em INTEGER NOT NULL,
  expira_em INTEGER NOT NULL,
  ultimo_uso_em INTEGER NOT NULL,
  verificada_em INTEGER NOT NULL,
  revogada_em INTEGER,
  motivo_revogacao TEXT
);
CREATE INDEX idx_sessoes_senha_usuario ON sessoes_senha (usuario_id);

-- Leitura unificada das sessões (Passkey + senha). `credencial_id` é NULL nas sessões por senha.
CREATE VIEW sessoes_todas AS
  SELECT id, usuario_id, credencial_id, token_hash, aparelho, criada_em, expira_em, ultimo_uso_em,
         verificada_em, revogada_em, motivo_revogacao
    FROM sessoes_web
  UNION ALL
  SELECT id, usuario_id, NULL, token_hash, aparelho, criada_em, expira_em, ultimo_uso_em,
         verificada_em, revogada_em, motivo_revogacao
    FROM sessoes_senha;
