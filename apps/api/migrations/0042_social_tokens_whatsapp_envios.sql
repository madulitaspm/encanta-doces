-- R02: estado dos tokens das contas (SÓ metadados: o token em si é segredo do Worker, nunca vai ao D1)
-- e histórico de mensagens enviadas pelo WhatsApp (simuladas ou bloqueadas). Migração aditiva.
CREATE TABLE social_credenciais (
  conta_id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  expira_em INTEGER,
  escopos TEXT CHECK (escopos IS NULL OR length(escopos) <= 500),
  verificado_em INTEGER NOT NULL,
  origem TEXT NOT NULL CHECK (origem IN ('simulado', 'api')),
  PRIMARY KEY (empresa_id, conta_id)
);

CREATE TABLE whatsapp_envios (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  conta_id TEXT NOT NULL,
  contato_externo TEXT NOT NULL CHECK (length(contato_externo) BETWEEN 1 AND 200),
  tipo TEXT NOT NULL CHECK (tipo IN ('texto_livre', 'modelo')),
  conteudo TEXT NOT NULL CHECK (length(conteudo) BETWEEN 1 AND 4096),
  estado TEXT NOT NULL CHECK (estado IN ('simulada', 'bloqueada')),
  explicacao TEXT CHECK (explicacao IS NULL OR length(explicacao) <= 300),
  criado_por TEXT NOT NULL,
  criado_em INTEGER NOT NULL
);
CREATE INDEX whatsapp_envios_contato ON whatsapp_envios (empresa_id, contato_externo, criado_em);
