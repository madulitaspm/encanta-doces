-- Autenticação remota 001. MIGRAÇÃO ADITIVA: só tabelas novas; nada existente é alterado.
-- Passkey (WebAuthn) + sessão própria. Segredos NUNCA ficam no banco: de convites e sessões guarda-se
-- apenas o HASH (SHA-256, base64url); das credenciais, apenas a CHAVE PÚBLICA.

-- Identificador opaco (aleatório) do usuário para o WebAuthn (user.id). Não é o identificador do sistema.
CREATE TABLE acesso_usuarios (
  usuario_id TEXT PRIMARY KEY REFERENCES usuarios (id),
  handle TEXT NOT NULL UNIQUE,
  criado_em INTEGER NOT NULL
);

CREATE TABLE credenciais_acesso (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios (id),
  credential_id TEXT NOT NULL UNIQUE,
  chave_publica TEXT NOT NULL,
  contador INTEGER NOT NULL DEFAULT 0,
  transportes TEXT NOT NULL DEFAULT '[]',
  nome TEXT NOT NULL,
  multi_dispositivo INTEGER NOT NULL DEFAULT 0 CHECK (multi_dispositivo IN (0, 1)),
  criada_em INTEGER NOT NULL,
  ultimo_uso_em INTEGER,
  revogada_em INTEGER,
  CHECK (length(nome) BETWEEN 1 AND 60)
);
CREATE INDEX idx_credenciais_acesso_usuario ON credenciais_acesso (usuario_id);

CREATE TABLE convites_acesso (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios (id),
  -- Perfil do usuário no momento da emissão: o convite NÃO concede perfil; só vale se o perfil não mudou.
  perfil_na_emissao TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  criado_por TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  expira_em INTEGER NOT NULL,
  usado_em INTEGER,
  revogado_em INTEGER,
  CHECK (expira_em > criado_em)
);
CREATE INDEX idx_convites_acesso_usuario ON convites_acesso (usuario_id);

CREATE TABLE desafios_acesso (
  id TEXT PRIMARY KEY,
  desafio TEXT NOT NULL UNIQUE,
  finalidade TEXT NOT NULL CHECK (finalidade IN ('registro', 'entrada')),
  usuario_id TEXT,
  convite_id TEXT,
  criado_em INTEGER NOT NULL,
  expira_em INTEGER NOT NULL,
  usado_em INTEGER
);

CREATE TABLE sessoes_web (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios (id),
  credencial_id TEXT NOT NULL REFERENCES credenciais_acesso (id),
  token_hash TEXT NOT NULL UNIQUE,
  aparelho TEXT NOT NULL,
  criada_em INTEGER NOT NULL,
  expira_em INTEGER NOT NULL,
  ultimo_uso_em INTEGER NOT NULL,
  -- Última verificação do usuário (biometria/PIN) por passkey: base do "confirmar de novo" em ações sensíveis.
  verificada_em INTEGER NOT NULL,
  revogada_em INTEGER,
  motivo_revogacao TEXT
);
CREATE INDEX idx_sessoes_web_usuario ON sessoes_web (usuario_id);

-- Limitador de tentativas (distribuído: o Workers não compartilha memória entre instâncias).
CREATE TABLE tentativas_acesso (
  chave TEXT NOT NULL,
  janela INTEGER NOT NULL,
  contagem INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (chave, janela)
);
