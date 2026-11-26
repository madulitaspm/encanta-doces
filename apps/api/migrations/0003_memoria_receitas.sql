-- Encanta Doces — migração 0003 (Fase 02A): memória empresarial, insumos, embalagens,
-- produtos, receitas versionadas, histórico de custos e fichas técnicas.
-- Somente aditiva. Aplicada apenas em D1 LOCAL. Dados de teste são fictícios.
-- Isolamento: toda tabela tem empresa_id; referências usam chaves estrangeiras COMPOSTAS
-- (id, empresa_id), de modo que o banco recusa vínculos entre empresas diferentes.
-- Valores desconhecidos são NULL com qualidade 'a_confirmar' — nunca zero.

CREATE TABLE empresas (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  fuso TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  ficticia INTEGER NOT NULL DEFAULT 0 CHECK (ficticia IN (0, 1)),
  criado_em INTEGER NOT NULL
);

CREATE TABLE usuarios (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  identificador TEXT NOT NULL UNIQUE,
  perfil TEXT NOT NULL CHECK (perfil IN ('proprietaria', 'producao', 'atendimento', 'marketing')),
  ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id)
);

CREATE TABLE entradas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('texto', 'estruturada')),
  texto_original TEXT,
  conteudo TEXT,
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  chave_idempotencia TEXT,
  autor_id TEXT NOT NULL,
  recebida_em INTEGER NOT NULL,
  simulacao INTEGER NOT NULL DEFAULT 0 CHECK (simulacao IN (0, 1)),
  status TEXT NOT NULL CHECK (status IN ('recebida', 'processada', 'falhou')),
  erro TEXT,
  correlacao_id TEXT NOT NULL UNIQUE,
  UNIQUE (id, empresa_id),
  UNIQUE (empresa_id, chave_idempotencia),
  FOREIGN KEY (autor_id, empresa_id) REFERENCES usuarios (id, empresa_id),
  CHECK (texto_original IS NOT NULL OR conteudo IS NOT NULL)
);

-- Hash é apenas indício de reenvio (ADR 0003): índice comum, não UNIQUE.
CREATE INDEX entradas_hash ON entradas (empresa_id, sha256);

CREATE TABLE insumos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  nome TEXT NOT NULL,
  nome_normalizado TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('ingrediente', 'embalagem')),
  dimensao TEXT NOT NULL CHECK (dimensao IN ('massa', 'volume', 'unidade')),
  alergenicos TEXT,
  alergenicos_qualidade TEXT NOT NULL DEFAULT 'a_confirmar'
    CHECK (alergenicos_qualidade IN ('confirmado', 'estimado', 'a_confirmar')),
  versao INTEGER NOT NULL DEFAULT 1 CHECK (versao >= 1),
  origem_entrada_id TEXT,
  proposta_id TEXT,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (empresa_id, nome_normalizado),
  FOREIGN KEY (origem_entrada_id, empresa_id) REFERENCES entradas (id, empresa_id)
);

CREATE TABLE insumo_aliases (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  insumo_id TEXT NOT NULL,
  alias_normalizado TEXT NOT NULL,
  proposta_id TEXT,
  criado_em INTEGER NOT NULL,
  UNIQUE (empresa_id, alias_normalizado),
  FOREIGN KEY (insumo_id, empresa_id) REFERENCES insumos (id, empresa_id)
);

CREATE TABLE precos_insumo (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  insumo_id TEXT NOT NULL,
  preco_centavos INTEGER NOT NULL CHECK (preco_centavos >= 0),
  conteudo_milesimos INTEGER NOT NULL CHECK (conteudo_milesimos > 0),
  dimensao TEXT NOT NULL CHECK (dimensao IN ('massa', 'volume', 'unidade')),
  data_referencia TEXT NOT NULL CHECK (data_referencia GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  fornecedor_texto TEXT,
  qualidade TEXT NOT NULL CHECK (qualidade IN ('confirmado', 'estimado')),
  origem_entrada_id TEXT,
  proposta_id TEXT,
  registrado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (insumo_id, empresa_id) REFERENCES insumos (id, empresa_id),
  FOREIGN KEY (origem_entrada_id, empresa_id) REFERENCES entradas (id, empresa_id)
);

CREATE INDEX precos_insumo_busca ON precos_insumo (empresa_id, insumo_id, data_referencia);

-- Parâmetros de custo versionados. Enquanto Q7 não for decidida, toda versão é provisória.
CREATE TABLE parametros_custo (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  numero INTEGER NOT NULL CHECK (numero >= 1),
  valor_hora_centavos INTEGER CHECK (valor_hora_centavos IS NULL OR valor_hora_centavos >= 0),
  taxa_percentual_pb INTEGER CHECK (taxa_percentual_pb IS NULL OR (taxa_percentual_pb >= 0 AND taxa_percentual_pb < 10000)),
  tarifa_fixa_centavos INTEGER CHECK (tarifa_fixa_centavos IS NULL OR tarifa_fixa_centavos >= 0),
  provisorio INTEGER NOT NULL DEFAULT 1 CHECK (provisorio IN (0, 1)),
  vigente INTEGER NOT NULL DEFAULT 1 CHECK (vigente IN (0, 1)),
  proposta_id TEXT,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (empresa_id, numero)
);

CREATE UNIQUE INDEX parametros_um_vigente ON parametros_custo (empresa_id) WHERE vigente = 1;

CREATE TABLE produtos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  nome TEXT NOT NULL,
  nome_normalizado TEXT NOT NULL,
  sabor TEXT,
  categoria TEXT,
  ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  versao INTEGER NOT NULL DEFAULT 1 CHECK (versao >= 1),
  proposta_id TEXT,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (empresa_id, nome_normalizado)
);

-- Preço de venda: histórico append-only; o vigente é o mais recente. Só muda por
-- execução de proposta individual aprovada (Auditoria 005, decisão 2).
CREATE TABLE precos_produto (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  produto_id TEXT NOT NULL,
  preco_centavos INTEGER NOT NULL CHECK (preco_centavos > 0),
  proposta_id TEXT NOT NULL,
  registrado_em INTEGER NOT NULL,
  FOREIGN KEY (produto_id, empresa_id) REFERENCES produtos (id, empresa_id)
);

CREATE INDEX precos_produto_busca ON precos_produto (empresa_id, produto_id, registrado_em);

CREATE TABLE receitas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  produto_id TEXT,
  nome TEXT NOT NULL,
  -- Nome NÃO é identidade: receitas distintas podem ter nomes iguais (Auditoria 005).
  nome_normalizado TEXT NOT NULL,
  versao_vigente_id TEXT,
  versao INTEGER NOT NULL DEFAULT 1 CHECK (versao >= 1),
  origem_entrada_id TEXT,
  proposta_id TEXT,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (produto_id, empresa_id) REFERENCES produtos (id, empresa_id)
);

CREATE INDEX receitas_nome ON receitas (empresa_id, nome_normalizado);

CREATE TABLE receita_versoes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  receita_id TEXT NOT NULL,
  numero INTEGER NOT NULL CHECK (numero >= 1),
  preparo TEXT,
  preparo_qualidade TEXT NOT NULL CHECK (preparo_qualidade IN ('confirmado', 'estimado', 'a_confirmar')),
  rendimento_unidades INTEGER CHECK (rendimento_unidades IS NULL OR rendimento_unidades > 0),
  rendimento_qualidade TEXT NOT NULL CHECK (rendimento_qualidade IN ('confirmado', 'estimado', 'a_confirmar')),
  tempo_minutos INTEGER CHECK (tempo_minutos IS NULL OR tempo_minutos >= 0),
  tempo_qualidade TEXT NOT NULL CHECK (tempo_qualidade IN ('confirmado', 'estimado', 'a_confirmar')),
  perda_pb INTEGER CHECK (perda_pb IS NULL OR (perda_pb >= 0 AND perda_pb < 10000)),
  perda_qualidade TEXT NOT NULL CHECK (perda_qualidade IN ('confirmado', 'estimado', 'a_confirmar')),
  energia_centavos INTEGER CHECK (energia_centavos IS NULL OR energia_centavos >= 0),
  energia_qualidade TEXT NOT NULL CHECK (energia_qualidade IN ('confirmado', 'estimado', 'a_confirmar')),
  -- 1 somente quando a proprietária confirmou que a receita não usa embalagem.
  embalagem_dispensada INTEGER NOT NULL DEFAULT 0 CHECK (embalagem_dispensada IN (0, 1)),
  qtd_itens INTEGER NOT NULL CHECK (qtd_itens >= 1),
  status TEXT NOT NULL CHECK (status IN ('vigente', 'substituida')),
  origem_entrada_id TEXT,
  proposta_id TEXT NOT NULL,
  criada_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (receita_id, numero),
  FOREIGN KEY (receita_id, empresa_id) REFERENCES receitas (id, empresa_id),
  CHECK ((rendimento_unidades IS NULL) = (rendimento_qualidade = 'a_confirmar')),
  CHECK ((tempo_minutos IS NULL) = (tempo_qualidade = 'a_confirmar')),
  CHECK ((perda_pb IS NULL) = (perda_qualidade = 'a_confirmar')),
  CHECK ((energia_centavos IS NULL) = (energia_qualidade = 'a_confirmar'))
);

-- Uma única versão vigente por receita.
CREATE UNIQUE INDEX receita_uma_vigente ON receita_versoes (receita_id) WHERE status = 'vigente';

CREATE TABLE receita_itens (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  receita_versao_id TEXT NOT NULL,
  insumo_id TEXT NOT NULL,
  ordem INTEGER NOT NULL CHECK (ordem >= 1),
  quantidade_milesimos INTEGER NOT NULL CHECK (quantidade_milesimos > 0),
  dimensao TEXT NOT NULL CHECK (dimensao IN ('massa', 'volume', 'unidade')),
  UNIQUE (receita_versao_id, ordem),
  FOREIGN KEY (receita_versao_id, empresa_id) REFERENCES receita_versoes (id, empresa_id),
  FOREIGN KEY (insumo_id, empresa_id) REFERENCES insumos (id, empresa_id)
);

CREATE INDEX receita_itens_insumo ON receita_itens (empresa_id, insumo_id);

-- Item deve ter a mesma dimensão do insumo (sem conversão implícita massa↔volume).
CREATE TRIGGER receita_itens_dimensao BEFORE INSERT ON receita_itens
WHEN (SELECT dimensao FROM insumos WHERE id = NEW.insumo_id) IS NOT NEW.dimensao
BEGIN
  SELECT RAISE(ABORT, 'DIMENSAO_INCOMPATIVEL');
END;

CREATE TABLE fichas_tecnicas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  receita_versao_id TEXT NOT NULL,
  parametros_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('incompleta', 'provisoria', 'completa')),
  total_exato TEXT,
  unitario_exato TEXT,
  total_centavos INTEGER,
  unitario_centavos INTEGER,
  componentes TEXT,
  precos_usados TEXT NOT NULL DEFAULT '[]',
  faltantes TEXT NOT NULL DEFAULT '[]',
  inconsistencias TEXT NOT NULL DEFAULT '[]',
  premissas TEXT NOT NULL DEFAULT '[]',
  contem_estimativa INTEGER NOT NULL DEFAULT 0 CHECK (contem_estimativa IN (0, 1)),
  -- Impressão dos dados usados: recálculo idêntico não gera nova ficha (idempotência).
  impressao TEXT NOT NULL,
  origem TEXT NOT NULL CHECK (origem IN ('aprovacao', 'recalculo')),
  causa TEXT NOT NULL,
  calculada_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (receita_versao_id, empresa_id) REFERENCES receita_versoes (id, empresa_id),
  FOREIGN KEY (parametros_id, empresa_id) REFERENCES parametros_custo (id, empresa_id),
  CHECK ((status = 'incompleta') = (unitario_exato IS NULL))
);

CREATE INDEX fichas_versao ON fichas_tecnicas (empresa_id, receita_versao_id, calculada_em);

-- Imutabilidade do conteúdo (Auditoria 005): só transições legítimas de estado.
CREATE TRIGGER receita_versoes_imutaveis BEFORE UPDATE ON receita_versoes
WHEN NOT (OLD.status = 'vigente' AND NEW.status = 'substituida'
  AND NEW.id = OLD.id AND NEW.empresa_id = OLD.empresa_id AND NEW.receita_id = OLD.receita_id
  AND NEW.numero = OLD.numero AND NEW.preparo IS OLD.preparo
  AND NEW.rendimento_unidades IS OLD.rendimento_unidades AND NEW.tempo_minutos IS OLD.tempo_minutos
  AND NEW.perda_pb IS OLD.perda_pb AND NEW.energia_centavos IS OLD.energia_centavos
  AND NEW.embalagem_dispensada = OLD.embalagem_dispensada AND NEW.qtd_itens = OLD.qtd_itens
  AND NEW.proposta_id = OLD.proposta_id)
BEGIN
  SELECT RAISE(ABORT, 'VERSAO_IMUTAVEL');
END;

CREATE TRIGGER receita_versoes_sem_delete BEFORE DELETE ON receita_versoes
BEGIN
  SELECT RAISE(ABORT, 'VERSAO_IMUTAVEL');
END;

CREATE TRIGGER receita_itens_imutaveis BEFORE UPDATE ON receita_itens
BEGIN
  SELECT RAISE(ABORT, 'ITEM_IMUTAVEL');
END;

CREATE TRIGGER receita_itens_sem_delete BEFORE DELETE ON receita_itens
BEGIN
  SELECT RAISE(ABORT, 'ITEM_IMUTAVEL');
END;

CREATE TRIGGER precos_insumo_imutaveis BEFORE UPDATE ON precos_insumo
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

CREATE TRIGGER precos_insumo_sem_delete BEFORE DELETE ON precos_insumo
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

CREATE TRIGGER precos_produto_imutaveis BEFORE UPDATE ON precos_produto
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

CREATE TRIGGER precos_produto_sem_delete BEFORE DELETE ON precos_produto
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

CREATE TRIGGER fichas_imutaveis BEFORE UPDATE ON fichas_tecnicas
BEGIN
  SELECT RAISE(ABORT, 'FICHA_IMUTAVEL');
END;

CREATE TRIGGER fichas_sem_delete BEFORE DELETE ON fichas_tecnicas
BEGIN
  SELECT RAISE(ABORT, 'FICHA_IMUTAVEL');
END;

CREATE TRIGGER aliases_imutaveis BEFORE UPDATE ON insumo_aliases
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

CREATE TRIGGER parametros_imutaveis BEFORE UPDATE ON parametros_custo
WHEN NOT (OLD.vigente = 1 AND NEW.vigente = 0 AND NEW.id = OLD.id AND NEW.numero = OLD.numero
  AND NEW.valor_hora_centavos IS OLD.valor_hora_centavos AND NEW.taxa_percentual_pb IS OLD.taxa_percentual_pb
  AND NEW.tarifa_fixa_centavos IS OLD.tarifa_fixa_centavos AND NEW.provisorio = OLD.provisorio)
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
