-- Encanta Doces — migração 0001 (Fase 01: fundação técnica)
-- Tabelas de infraestrutura: guardas de lote, auditoria imutável, outbox de eventos,
-- fila de tarefas com lease, registro de efeitos idempotentes e consumo de IA.
-- Não contém tabelas de negócio (Fase 02). Aplicada apenas em D1 LOCAL nesta fase.
-- Convenções: tempo em epoch ms (INTEGER, UTC); dinheiro em centavos; custo de IA em micro-USD.

-- Guarda de lote: inserir ok = NULL aborta o batch inteiro; ok não nulo é descartado
-- (RAISE(IGNORE)), de modo que a tabela permanece vazia.
CREATE TABLE _guarda (
  rotulo TEXT NOT NULL,
  ok INTEGER
);

CREATE TRIGGER _guarda_falha BEFORE INSERT ON _guarda
WHEN NEW.ok IS NULL
BEGIN
  SELECT RAISE(ABORT, 'GUARDA_FALHOU');
END;

CREATE TRIGGER _guarda_passa BEFORE INSERT ON _guarda
WHEN NEW.ok IS NOT NULL
BEGIN
  SELECT RAISE(IGNORE);
END;

CREATE TABLE auditoria (
  id TEXT PRIMARY KEY,
  ocorrido_em INTEGER NOT NULL,
  ator_tipo TEXT NOT NULL CHECK (ator_tipo IN ('usuario', 'guardiao', 'sistema')),
  ator_id TEXT NOT NULL,
  acao TEXT NOT NULL,
  entidade TEXT NOT NULL,
  entidade_id TEXT NOT NULL,
  antes TEXT,
  depois TEXT,
  fonte TEXT,
  motivo TEXT
);

CREATE TRIGGER auditoria_sem_update BEFORE UPDATE ON auditoria
BEGIN
  SELECT RAISE(ABORT, 'AUDITORIA_IMUTAVEL');
END;

CREATE TRIGGER auditoria_sem_delete BEFORE DELETE ON auditoria
BEGIN
  SELECT RAISE(ABORT, 'AUDITORIA_IMUTAVEL');
END;

CREATE INDEX auditoria_entidade ON auditoria (entidade, entidade_id);

CREATE TABLE eventos (
  id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,
  objeto_tipo TEXT NOT NULL,
  objeto_id TEXT NOT NULL,
  objeto_versao INTEGER NOT NULL,
  correlacao_id TEXT NOT NULL,
  causa_id TEXT,
  profundidade INTEGER NOT NULL DEFAULT 0 CHECK (profundidade BETWEEN 0 AND 8),
  payload TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'despachado')),
  criado_em INTEGER NOT NULL
);

CREATE INDEX eventos_pendentes ON eventos (status, criado_em);

CREATE TABLE tarefas (
  id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  chave_dedupe TEXT UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pendente', 'executando', 'concluida', 'falhou')),
  tentativas INTEGER NOT NULL DEFAULT 0,
  max_tentativas INTEGER NOT NULL DEFAULT 5 CHECK (max_tentativas > 0),
  lease_dono TEXT,
  lease_ate INTEGER,
  proxima_tentativa_em INTEGER NOT NULL,
  ultimo_erro TEXT,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL
);

CREATE INDEX tarefas_fila ON tarefas (status, proxima_tentativa_em);

CREATE TABLE execucoes_efeitos (
  chave TEXT PRIMARY KEY,
  tarefa_id TEXT,
  executado_em INTEGER NOT NULL,
  resultado TEXT
);

CREATE TABLE ia_consumo (
  id TEXT PRIMARY KEY,
  periodo_dia TEXT NOT NULL,
  periodo_mes TEXT NOT NULL,
  provedor TEXT NOT NULL,
  simulacao INTEGER NOT NULL CHECK (simulacao IN (0, 1)),
  proposito TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('reservado', 'liquidado', 'cancelado')),
  custo_estimado_micro_usd INTEGER NOT NULL CHECK (custo_estimado_micro_usd >= 0),
  custo_real_micro_usd INTEGER CHECK (custo_real_micro_usd >= 0),
  tokens_entrada INTEGER,
  tokens_saida INTEGER,
  criado_em INTEGER NOT NULL,
  liquidado_em INTEGER
);

CREATE INDEX ia_consumo_dia ON ia_consumo (periodo_dia, status);
CREATE INDEX ia_consumo_mes ON ia_consumo (periodo_mes, status);
