-- Encanta Doces — migração 0004 (Fase 02A): núcleo da Central de Aprovações (Q10).
-- Somente aditiva. Aplicada apenas em D1 LOCAL.
-- Decisão e execução são estados separados; as transições permitidas ficam em tabelas e são
-- impostas por triggers (defesa em profundidade além do serviço). Sem expiração padrão:
-- expira_em é opcional e exige justificativa (Auditoria 005, decisão 3).

CREATE TABLE _transicoes_decisao (
  de TEXT NOT NULL,
  para TEXT NOT NULL,
  PRIMARY KEY (de, para)
);

INSERT INTO _transicoes_decisao (de, para) VALUES
  ('pendente', 'em_revisao'), ('pendente', 'aprovada'), ('pendente', 'rejeitada'),
  ('pendente', 'adiada'), ('pendente', 'invalidada'), ('pendente', 'expirada'),
  ('em_revisao', 'pendente'), ('em_revisao', 'rejeitada'), ('em_revisao', 'invalidada'),
  ('em_revisao', 'expirada'),
  ('adiada', 'pendente'), ('adiada', 'em_revisao'), ('adiada', 'invalidada'), ('adiada', 'expirada'),
  ('aprovada', 'invalidada');

CREATE TABLE _transicoes_execucao (
  de TEXT NOT NULL,
  para TEXT NOT NULL,
  PRIMARY KEY (de, para)
);

INSERT INTO _transicoes_execucao (de, para) VALUES
  ('nao_iniciada', 'executando'), ('nao_iniciada', 'falhou'),
  ('executando', 'concluida'), ('executando', 'parcial'), ('executando', 'falhou'),
  ('parcial', 'executando'), ('parcial', 'falhou'),
  ('falhou', 'executando');

CREATE TRIGGER _transicoes_decisao_imutavel BEFORE UPDATE ON _transicoes_decisao
BEGIN
  SELECT RAISE(ABORT, 'TABELA_DE_REGRAS_IMUTAVEL');
END;

CREATE TRIGGER _transicoes_execucao_imutavel BEFORE UPDATE ON _transicoes_execucao
BEGIN
  SELECT RAISE(ABORT, 'TABELA_DE_REGRAS_IMUTAVEL');
END;

CREATE TABLE grupos_aprovacao (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  correlacao_id TEXT NOT NULL,
  entrada_id TEXT,
  titulo TEXT NOT NULL,
  perguntas TEXT NOT NULL DEFAULT '[]',
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (empresa_id, correlacao_id),
  FOREIGN KEY (entrada_id, empresa_id) REFERENCES entradas (id, empresa_id)
);

CREATE TABLE propostas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  grupo_id TEXT NOT NULL,
  agente_id TEXT NOT NULL CHECK (agente_id IN
    ('precificacao', 'financeiro', 'producao', 'atendimento', 'conteudo', 'vendas', 'planner')),
  action_type TEXT NOT NULL,
  nivel TEXT NOT NULL CHECK (nivel IN ('aprovacao', 'sensivel')),
  -- 1 = exige decisão individual explícita (ex.: preço); nunca aprovada em lote.
  individual INTEGER NOT NULL DEFAULT 0 CHECK (individual IN (0, 1)),
  objeto_tipo TEXT NOT NULL,
  objeto_id TEXT NOT NULL,
  expected_version INTEGER NOT NULL CHECK (expected_version >= 0),
  payload TEXT NOT NULL,
  antes TEXT,
  depois TEXT,
  bloqueios TEXT NOT NULL DEFAULT '[]',
  faltantes TEXT NOT NULL DEFAULT '[]',
  estado_decisao TEXT NOT NULL DEFAULT 'pendente' CHECK (estado_decisao IN
    ('pendente', 'em_revisao', 'aprovada', 'rejeitada', 'adiada', 'invalidada', 'expirada')),
  estado_execucao TEXT NOT NULL DEFAULT 'nao_iniciada' CHECK (estado_execucao IN
    ('nao_iniciada', 'executando', 'concluida', 'parcial', 'falhou')),
  motivo_estado TEXT,
  versao INTEGER NOT NULL DEFAULT 1 CHECK (versao >= 1),
  revisao_de TEXT,
  expira_em INTEGER,
  expira_justificativa TEXT,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (grupo_id, empresa_id) REFERENCES grupos_aprovacao (id, empresa_id),
  FOREIGN KEY (revisao_de, empresa_id) REFERENCES propostas (id, empresa_id),
  CHECK (expira_em IS NULL OR (expira_justificativa IS NOT NULL AND length(trim(expira_justificativa)) > 0))
);

CREATE INDEX propostas_estado ON propostas (empresa_id, estado_decisao, estado_execucao);
CREATE INDEX propostas_objeto ON propostas (empresa_id, objeto_tipo, objeto_id);
CREATE INDEX propostas_grupo ON propostas (empresa_id, grupo_id);

CREATE TABLE proposta_dependencias (
  empresa_id TEXT NOT NULL,
  proposta_id TEXT NOT NULL,
  depende_de_id TEXT NOT NULL,
  -- 1 = efeitos devem ser aprovados e gravados no MESMO lote atômico.
  inseparavel INTEGER NOT NULL CHECK (inseparavel IN (0, 1)),
  PRIMARY KEY (proposta_id, depende_de_id),
  FOREIGN KEY (proposta_id, empresa_id) REFERENCES propostas (id, empresa_id),
  FOREIGN KEY (depende_de_id, empresa_id) REFERENCES propostas (id, empresa_id),
  CHECK (proposta_id <> depende_de_id)
);

CREATE TABLE decisoes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  proposta_id TEXT NOT NULL,
  acao TEXT NOT NULL CHECK (acao IN
    ('aprovar', 'rejeitar', 'adiar', 'revisar', 'retomar', 'manter_preco', 'corrigir', 'invalidar')),
  usuario_id TEXT NOT NULL,
  versao_proposta INTEGER NOT NULL,
  escopo TEXT NOT NULL DEFAULT '{}',
  impressao TEXT NOT NULL,
  motivo TEXT,
  lote_id TEXT,
  criado_em INTEGER NOT NULL,
  UNIQUE (proposta_id, versao_proposta),
  FOREIGN KEY (proposta_id, empresa_id) REFERENCES propostas (id, empresa_id),
  FOREIGN KEY (usuario_id, empresa_id) REFERENCES usuarios (id, empresa_id)
);

CREATE TABLE proposta_efeitos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  proposta_id TEXT NOT NULL,
  ordem INTEGER NOT NULL CHECK (ordem >= 1),
  -- Efeitos da mesma etapa são gravados juntos; etapas distintas são separáveis.
  etapa INTEGER NOT NULL CHECK (etapa >= 1),
  tipo TEXT NOT NULL,
  dados TEXT NOT NULL,
  chave_idempotencia TEXT NOT NULL UNIQUE,
  obrigatorio INTEGER NOT NULL CHECK (obrigatorio IN (0, 1)),
  -- Só um efeito excluível (manter preço) pode ser excluído; requisito obrigatório nunca.
  excluivel INTEGER NOT NULL DEFAULT 0 CHECK (excluivel IN (0, 1)),
  estado TEXT NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'concluido', 'excluido')),
  concluido_em INTEGER,
  UNIQUE (proposta_id, ordem),
  FOREIGN KEY (proposta_id, empresa_id) REFERENCES propostas (id, empresa_id),
  CHECK (NOT (excluivel = 1 AND obrigatorio = 1))
);

-- Transições de decisão: só pares cadastrados; aprovada→invalidada só sem efeitos concluídos.
CREATE TRIGGER propostas_transicao_decisao BEFORE UPDATE OF estado_decisao ON propostas
WHEN NEW.estado_decisao IS NOT OLD.estado_decisao AND (
  NOT EXISTS (SELECT 1 FROM _transicoes_decisao WHERE de = OLD.estado_decisao AND para = NEW.estado_decisao)
  OR (OLD.estado_decisao = 'aprovada' AND EXISTS (
    SELECT 1 FROM proposta_efeitos WHERE proposta_id = OLD.id AND estado = 'concluido')))
BEGIN
  SELECT RAISE(ABORT, 'TRANSICAO_DECISAO_INVALIDA');
END;

-- Transições de execução; sair de nao_iniciada exige decisão aprovada.
CREATE TRIGGER propostas_transicao_execucao BEFORE UPDATE OF estado_execucao ON propostas
WHEN NEW.estado_execucao IS NOT OLD.estado_execucao AND (
  NOT EXISTS (SELECT 1 FROM _transicoes_execucao WHERE de = OLD.estado_execucao AND para = NEW.estado_execucao)
  OR NEW.estado_decisao <> 'aprovada'
  OR (NEW.estado_execucao = 'concluida' AND EXISTS (
    SELECT 1 FROM proposta_efeitos WHERE proposta_id = OLD.id AND estado = 'pendente' AND obrigatorio = 1)))
BEGIN
  SELECT RAISE(ABORT, 'TRANSICAO_EXECUCAO_INVALIDA');
END;

-- Decisão histórica não muda depois de efeitos confirmados.
CREATE TRIGGER propostas_decisao_apos_efeitos BEFORE UPDATE OF estado_decisao ON propostas
WHEN NEW.estado_decisao IS NOT OLD.estado_decisao
  AND OLD.estado_execucao IN ('executando', 'concluida', 'parcial')
BEGIN
  SELECT RAISE(ABORT, 'DECISAO_HISTORICA_IMUTAVEL');
END;

-- Conteúdo da proposta é imutável; correção gera nova proposta (revisao_de).
CREATE TRIGGER propostas_conteudo_imutavel BEFORE UPDATE ON propostas
WHEN NEW.payload IS NOT OLD.payload OR NEW.antes IS NOT OLD.antes OR NEW.depois IS NOT OLD.depois
  OR NEW.objeto_id IS NOT OLD.objeto_id OR NEW.objeto_tipo IS NOT OLD.objeto_tipo
  OR NEW.expected_version IS NOT OLD.expected_version OR NEW.action_type IS NOT OLD.action_type
  OR NEW.empresa_id IS NOT OLD.empresa_id OR NEW.grupo_id IS NOT OLD.grupo_id
  OR NEW.agente_id IS NOT OLD.agente_id OR NEW.individual IS NOT OLD.individual
  OR NEW.nivel IS NOT OLD.nivel OR NEW.bloqueios IS NOT OLD.bloqueios
  OR NEW.revisao_de IS NOT OLD.revisao_de OR NEW.versao < OLD.versao
BEGIN
  SELECT RAISE(ABORT, 'PROPOSTA_IMUTAVEL');
END;

CREATE TRIGGER propostas_sem_delete BEFORE DELETE ON propostas
BEGIN
  SELECT RAISE(ABORT, 'PROPOSTA_IMUTAVEL');
END;

CREATE TRIGGER decisoes_imutaveis BEFORE UPDATE ON decisoes
BEGIN
  SELECT RAISE(ABORT, 'DECISAO_IMUTAVEL');
END;

CREATE TRIGGER decisoes_sem_delete BEFORE DELETE ON decisoes
BEGIN
  SELECT RAISE(ABORT, 'DECISAO_IMUTAVEL');
END;

CREATE TRIGGER dependencias_imutaveis BEFORE UPDATE ON proposta_dependencias
BEGIN
  SELECT RAISE(ABORT, 'DEPENDENCIA_IMUTAVEL');
END;

-- Efeitos: só pendente→concluido ou pendente→excluido (se excluível); dados imutáveis.
CREATE TRIGGER efeitos_transicao BEFORE UPDATE ON proposta_efeitos
WHEN NOT (OLD.estado = 'pendente' AND (NEW.estado = 'concluido'
    OR (NEW.estado = 'excluido' AND OLD.excluivel = 1)))
  OR NEW.dados IS NOT OLD.dados OR NEW.tipo IS NOT OLD.tipo
  OR NEW.chave_idempotencia IS NOT OLD.chave_idempotencia OR NEW.etapa IS NOT OLD.etapa
BEGIN
  SELECT RAISE(ABORT, 'EFEITO_TRANSICAO_INVALIDA');
END;

CREATE TRIGGER efeitos_sem_delete BEFORE DELETE ON proposta_efeitos
BEGIN
  SELECT RAISE(ABORT, 'EFEITO_IMUTAVEL');
END;

-- Escopo de empresa também na fila, no outbox e na auditoria (Auditoria 005: isolamento de
-- tarefas e eventos). Colunas anuláveis apenas para registros de sistema (diagnóstico).
ALTER TABLE tarefas ADD COLUMN empresa_id TEXT REFERENCES empresas (id);
ALTER TABLE eventos ADD COLUMN empresa_id TEXT REFERENCES empresas (id);
ALTER TABLE auditoria ADD COLUMN empresa_id TEXT REFERENCES empresas (id);

CREATE INDEX eventos_empresa ON eventos (empresa_id, status, criado_em);
CREATE INDEX auditoria_empresa ON auditoria (empresa_id, ocorrido_em);
