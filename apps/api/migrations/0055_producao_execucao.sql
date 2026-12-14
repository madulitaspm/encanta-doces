-- Grimorium G3 — migração 0055 (aditiva): execução da produção (temporizador, pausa, checklists,
-- rendimento real). NÃO movimenta estoque: a baixa continua só pela proposta "produção realizada"
-- aprovada (mecanismo existente). Uma execução ativa por produção planejada; histórico imutável.
CREATE TABLE producao_execucoes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  producao_id TEXT NOT NULL,
  autor_id TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('em_andamento', 'pausada', 'finalizada', 'cancelada')),
  iniciada_em INTEGER NOT NULL,
  retomada_em INTEGER,
  pausa_desde INTEGER,
  fim_em INTEGER,
  ativo_ms INTEGER NOT NULL DEFAULT 0 CHECK (ativo_ms >= 0),
  pausado_ms INTEGER NOT NULL DEFAULT 0 CHECK (pausado_ms >= 0),
  unidades_previstas INTEGER,
  unidades_reais INTEGER CHECK (unidades_reais IS NULL OR unidades_reais >= 0),
  perdas_unidades INTEGER CHECK (perdas_unidades IS NULL OR perdas_unidades >= 0),
  observacoes TEXT,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (producao_id, empresa_id) REFERENCES producoes (id, empresa_id),
  CHECK ((estado = 'em_andamento') = (retomada_em IS NOT NULL AND pausa_desde IS NULL)),
  CHECK ((estado = 'pausada') = (pausa_desde IS NOT NULL AND retomada_em IS NULL)),
  CHECK ((estado IN ('finalizada', 'cancelada')) = (fim_em IS NOT NULL))
);

-- Só uma execução aberta por produção (impede iniciar duas vezes e contar o tempo em dobro).
CREATE UNIQUE INDEX producao_execucao_aberta
  ON producao_execucoes (empresa_id, producao_id) WHERE estado IN ('em_andamento', 'pausada');

CREATE INDEX producao_execucoes_historico ON producao_execucoes (empresa_id, iniciada_em);

CREATE TABLE producao_execucao_itens (
  execucao_id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('ingrediente', 'preparo')),
  ordem INTEGER NOT NULL CHECK (ordem >= 1),
  rotulo TEXT NOT NULL,
  insumo_id TEXT,
  dimensao TEXT CHECK (dimensao IS NULL OR dimensao IN ('massa', 'volume', 'unidade')),
  quantidade_prevista_milesimos INTEGER CHECK (quantidade_prevista_milesimos IS NULL OR quantidade_prevista_milesimos > 0),
  confirmado INTEGER NOT NULL DEFAULT 0 CHECK (confirmado IN (0, 1)),
  quantidade_usada_milesimos INTEGER CHECK (quantidade_usada_milesimos IS NULL OR quantidade_usada_milesimos >= 0),
  confirmado_em INTEGER,
  PRIMARY KEY (execucao_id, tipo, ordem),
  FOREIGN KEY (execucao_id, empresa_id) REFERENCES producao_execucoes (id, empresa_id),
  CHECK ((tipo = 'ingrediente') = (insumo_id IS NOT NULL)),
  CHECK (confirmado = 1 OR quantidade_usada_milesimos IS NULL)
);

-- Execuções são histórico: nunca se apagam; só mudam por transições válidas.
CREATE TRIGGER producao_execucoes_sem_delete BEFORE DELETE ON producao_execucoes
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

CREATE TRIGGER producao_execucoes_transicao BEFORE UPDATE ON producao_execucoes
WHEN OLD.estado IN ('finalizada', 'cancelada')
  OR NEW.empresa_id IS NOT OLD.empresa_id OR NEW.producao_id IS NOT OLD.producao_id
  OR NEW.iniciada_em IS NOT OLD.iniciada_em
BEGIN
  SELECT RAISE(ABORT, 'EXECUCAO_TRANSICAO_INVALIDA');
END;

CREATE TRIGGER producao_execucao_itens_sem_delete BEFORE DELETE ON producao_execucao_itens
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- Item só muda enquanto a execução está aberta.
CREATE TRIGGER producao_execucao_itens_aberta BEFORE UPDATE ON producao_execucao_itens
WHEN (SELECT estado FROM producao_execucoes WHERE id = OLD.execucao_id AND empresa_id = OLD.empresa_id)
  NOT IN ('em_andamento', 'pausada')
BEGIN
  SELECT RAISE(ABORT, 'EXECUCAO_ENCERRADA');
END;
