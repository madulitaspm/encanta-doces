-- Grimorium beta: central de suporte (bugs, sugestões, reclamações, dúvidas). MIGRAÇÃO ADITIVA.
-- Modelo de status/prioridade inspirado em conceitos de helpdesk (Chatwoot, MIT; só o conceito, sem código).
-- Chamados e respostas são histórico: nunca se apagam.
CREATE TABLE chamados (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  autor_id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('bug', 'sugestao', 'reclamacao', 'duvida')),
  titulo TEXT NOT NULL CHECK (length(titulo) BETWEEN 3 AND 120),
  descricao TEXT NOT NULL CHECK (length(descricao) BETWEEN 1 AND 4000),
  status TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'em_analise', 'respondido', 'resolvido', 'descartado')),
  prioridade TEXT NOT NULL DEFAULT 'normal' CHECK (prioridade IN ('baixa', 'normal', 'alta', 'urgente')),
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id)
);
CREATE INDEX chamados_empresa ON chamados (empresa_id, atualizado_em);
CREATE INDEX chamados_status ON chamados (status, prioridade, atualizado_em);

CREATE TABLE chamado_respostas (
  id TEXT PRIMARY KEY,
  chamado_id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  autor_id TEXT NOT NULL,
  autoria TEXT NOT NULL CHECK (autoria IN ('usuario', 'fundadora')),
  texto TEXT NOT NULL CHECK (length(texto) BETWEEN 1 AND 4000),
  criado_em INTEGER NOT NULL,
  FOREIGN KEY (chamado_id, empresa_id) REFERENCES chamados (id, empresa_id)
);
CREATE INDEX chamado_respostas_chamado ON chamado_respostas (chamado_id, criado_em);

CREATE TRIGGER chamados_sem_delete BEFORE DELETE ON chamados
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER chamado_respostas_sem_delete BEFORE DELETE ON chamado_respostas
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER chamado_respostas_sem_update BEFORE UPDATE ON chamado_respostas
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER chamados_imutaveis BEFORE UPDATE ON chamados
WHEN NEW.empresa_id IS NOT OLD.empresa_id OR NEW.autor_id IS NOT OLD.autor_id OR NEW.tipo IS NOT OLD.tipo
  OR NEW.titulo IS NOT OLD.titulo OR NEW.descricao IS NOT OLD.descricao OR NEW.criado_em IS NOT OLD.criado_em
BEGIN SELECT RAISE(ABORT, 'CHAMADO_IMUTAVEL'); END;
