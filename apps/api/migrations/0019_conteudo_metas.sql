-- Fase de conclusão: conteúdo/campanhas e metas (clientes/atendimento aguardam decisão do catálogo). Aditiva (nenhuma tabela
-- anterior é alterada). Tudo nasce por proposta aprovada na Central; nada é publicado nem enviado.

CREATE TABLE conteudos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  categoria TEXT NOT NULL CHECK (categoria IN ('publicacao', 'campanha')),
  titulo TEXT NOT NULL CHECK (length(trim(titulo)) BETWEEN 1 AND 200),
  plataforma TEXT NOT NULL CHECK (length(trim(plataforma)) BETWEEN 1 AND 60),
  formato TEXT NOT NULL CHECK (length(trim(formato)) BETWEEN 1 AND 60),
  data_prevista TEXT CHECK (data_prevista IS NULL OR data_prevista GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  legenda TEXT CHECK (legenda IS NULL OR length(legenda) <= 2200),
  objetivo TEXT CHECK (objetivo IS NULL OR length(objetivo) <= 500),
  status TEXT NOT NULL CHECK (status IN ('ideia', 'planejado', 'em_producao', 'aguardando_aprovacao', 'aprovado', 'publicado_manualmente', 'cancelado')),
  campanha_id TEXT,
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id)
);
CREATE INDEX conteudos_data ON conteudos (empresa_id, data_prevista);

CREATE TABLE metas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  categoria TEXT NOT NULL CHECK (categoria IN ('faturamento', 'vendas', 'producao', 'personalizada')),
  nome TEXT NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 120),
  inicio TEXT NOT NULL CHECK (inicio GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  fim TEXT NOT NULL CHECK (fim GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]' AND fim >= inicio),
  alvo INTEGER NOT NULL CHECK (alvo > 0),
  unidade TEXT CHECK (unidade IS NULL OR length(unidade) <= 40),
  status TEXT NOT NULL CHECK (status IN ('ativa', 'encerrada', 'cancelada')),
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id)
);

-- Progresso de metas personalizadas: só valores informados com evidência (nada é inferido).
CREATE TABLE meta_registros (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  meta_id TEXT NOT NULL,
  data TEXT NOT NULL CHECK (data GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  valor INTEGER NOT NULL CHECK (valor >= 0),
  evidencia TEXT NOT NULL CHECK (length(trim(evidencia)) >= 3),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (meta_id, empresa_id) REFERENCES metas (id, empresa_id)
);

-- Histórico imutável de cada versão de conteúdo, meta, cliente e atendimento.
CREATE TABLE registro_historico (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  tabela TEXT NOT NULL CHECK (tabela IN ('conteudos', 'metas')),
  registro_id TEXT NOT NULL,
  versao INTEGER NOT NULL,
  dados TEXT NOT NULL,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (empresa_id, tabela, registro_id, versao)
);
CREATE TRIGGER registro_historico_imutavel BEFORE UPDATE ON registro_historico
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER registro_historico_sem_delete BEFORE DELETE ON registro_historico
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
