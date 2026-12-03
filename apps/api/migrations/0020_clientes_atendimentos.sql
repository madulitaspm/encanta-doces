-- Clientes e atendimentos (conclusão integral). MIGRAÇÃO ADITIVA. Dados pessoais: nomes de coluna
-- seguem a convenção protegida (cliente_*, canal, observacoes) para que a camada de proteção os
-- remova de perfis sem `clientes:ler`. Canais são REGISTRO MANUAL: nada é enviado a terceiros.
CREATE TABLE clientes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  cliente_nome TEXT NOT NULL CHECK (length(cliente_nome) BETWEEN 1 AND 200),
  cliente_contato TEXT,
  cliente_observacoes TEXT,
  canal TEXT CHECK (canal IS NULL OR canal IN ('whatsapp','instagram','telefone','presencial','email','outro')),
  ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL
);
CREATE INDEX idx_clientes_empresa ON clientes (empresa_id, cliente_nome);

CREATE TABLE atendimentos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  cliente_id TEXT NOT NULL REFERENCES clientes (id),
  canal TEXT NOT NULL CHECK (canal IN ('whatsapp','instagram','telefone','presencial','email','outro')),
  data TEXT NOT NULL,
  observacoes TEXT NOT NULL CHECK (length(observacoes) BETWEEN 1 AND 2000),
  cliente_mensagem_rascunho TEXT CHECK (cliente_mensagem_rascunho IS NULL OR length(cliente_mensagem_rascunho) <= 2000),
  status TEXT NOT NULL CHECK (status IN ('aberto','resolvido')),
  pedido_id TEXT,
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL
);
CREATE INDEX idx_atendimentos_cliente ON atendimentos (empresa_id, cliente_id, data);
