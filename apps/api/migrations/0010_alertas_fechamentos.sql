-- Fase 02C-3 (Auditoria 011; B4): alertas de vencimento financeiro e de compromissos em
-- tabelas SEPARADAS (ADR 0004), com o padrão recorrente da 0007; fechamentos semanais e
-- mensais com snapshot imutável e revisões vinculadas. Migração ADITIVA.

CREATE TABLE alertas_financeiros (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  item_tipo TEXT NOT NULL CHECK (item_tipo IN ('parcela')),
  item_id TEXT NOT NULL,
  janela TEXT NOT NULL,
  chave_base TEXT NOT NULL,
  chave_dedupe TEXT NOT NULL,
  detalhes TEXT NOT NULL DEFAULT '{}',
  estado TEXT NOT NULL DEFAULT 'aberto' CHECK (estado IN ('aberto', 'resolvido')),
  criado_em INTEGER NOT NULL,
  resolvido_em INTEGER,
  UNIQUE (empresa_id, chave_dedupe)
);
CREATE UNIQUE INDEX alertas_financeiros_ativo ON alertas_financeiros (empresa_id, chave_base) WHERE estado = 'aberto';
CREATE TRIGGER alertas_financeiros_historico BEFORE UPDATE ON alertas_financeiros
WHEN NOT (OLD.estado = 'aberto' AND NEW.estado = 'resolvido' AND NEW.resolvido_em IS NOT NULL
  AND NEW.id = OLD.id AND NEW.empresa_id = OLD.empresa_id AND NEW.item_id = OLD.item_id AND NEW.janela = OLD.janela
  AND NEW.chave_base = OLD.chave_base AND NEW.chave_dedupe = OLD.chave_dedupe AND NEW.detalhes = OLD.detalhes)
BEGIN
  SELECT RAISE(ABORT, 'ALERTA_HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER alertas_financeiros_sem_delete BEFORE DELETE ON alertas_financeiros
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

CREATE TABLE alertas_compromissos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  item_tipo TEXT NOT NULL CHECK (item_tipo IN ('compromisso')),
  item_id TEXT NOT NULL,
  tipo_compromisso TEXT NOT NULL,
  responsavel TEXT NOT NULL,
  janela TEXT NOT NULL,
  chave_base TEXT NOT NULL,
  chave_dedupe TEXT NOT NULL,
  detalhes TEXT NOT NULL DEFAULT '{}',
  estado TEXT NOT NULL DEFAULT 'aberto' CHECK (estado IN ('aberto', 'resolvido')),
  criado_em INTEGER NOT NULL,
  resolvido_em INTEGER,
  UNIQUE (empresa_id, chave_dedupe)
);
CREATE UNIQUE INDEX alertas_compromissos_ativo ON alertas_compromissos (empresa_id, chave_base) WHERE estado = 'aberto';
CREATE TRIGGER alertas_compromissos_historico BEFORE UPDATE ON alertas_compromissos
WHEN NOT (OLD.estado = 'aberto' AND NEW.estado = 'resolvido' AND NEW.resolvido_em IS NOT NULL
  AND NEW.id = OLD.id AND NEW.empresa_id = OLD.empresa_id AND NEW.item_id = OLD.item_id AND NEW.janela = OLD.janela
  AND NEW.chave_base = OLD.chave_base AND NEW.chave_dedupe = OLD.chave_dedupe AND NEW.detalhes = OLD.detalhes)
BEGIN
  SELECT RAISE(ABORT, 'ALERTA_HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER alertas_compromissos_sem_delete BEFORE DELETE ON alertas_compromissos
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- fechamentos gerenciais (B4): snapshot aprovado, imutável, revisões vinculadas ----------
CREATE TABLE fechamentos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  periodicidade TEXT NOT NULL CHECK (periodicidade IN ('semanal', 'mensal')),
  inicio TEXT NOT NULL CHECK (inicio GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  fim TEXT NOT NULL CHECK (fim GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  fuso TEXT NOT NULL,
  -- Corte: datas locais inclusivas [inicio, fim] no fuso da empresa; fatos confirmados até o instante de preparo.
  corte_instante INTEGER NOT NULL,
  numero INTEGER NOT NULL CHECK (numero >= 1),
  revisa_id TEXT,
  impressao TEXT NOT NULL,
  snapshot TEXT NOT NULL,
  pendencias TEXT NOT NULL,
  completo INTEGER NOT NULL CHECK (completo IN (0, 1)),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (empresa_id, periodicidade, inicio, numero),
  FOREIGN KEY (revisa_id, empresa_id) REFERENCES fechamentos (id, empresa_id),
  CHECK (fim >= inicio),
  CHECK ((numero = 1) = (revisa_id IS NULL)),
  -- Completo só sem pendências (divergência, saldo desconhecido, ocorrência, não alocado).
  CHECK (completo = 0 OR pendencias = '[]')
);
CREATE TRIGGER fechamentos_imutaveis BEFORE UPDATE ON fechamentos
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER fechamentos_sem_delete BEFORE DELETE ON fechamentos
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
