-- Encanta Doces — migração 0006 (Fase 02B): fornecedores, compras, lotes, movimentos,
-- reservas, produções, alertas e preenchimento de assinaturas antigas. Somente aditiva;
-- D1 LOCAL; dados de teste fictícios. Chaves estrangeiras compostas por empresa.

-- ---------- tabela de coerência tipo × efeito (mesma do domínio: EFEITO_MOVIMENTO) ----------
CREATE TABLE _efeito_movimento (
  tipo TEXT PRIMARY KEY,
  fisico INTEGER NOT NULL CHECK (fisico IN (-1, 0, 1)),
  reservado INTEGER NOT NULL CHECK (reservado IN (-1, 0, 1)),
  exige_evidencia INTEGER NOT NULL CHECK (exige_evidencia IN (0, 1))
);

INSERT INTO _efeito_movimento (tipo, fisico, reservado, exige_evidencia) VALUES
  ('entrada_compra', 1, 0, 0), ('entrada_producao', 1, 0, 0), ('ajuste_positivo', 1, 0, 1),
  ('estorno_entrada', 1, 0, 1), ('consumo_producao', -1, 0, 0), ('saida_venda', -1, 0, 0),
  ('perda', -1, 0, 1), ('descarte', -1, 0, 1), ('ajuste_negativo', -1, 0, 1), ('estorno_saida', -1, 0, 1),
  ('reserva', 0, 1, 0), ('liberacao_reserva', 0, -1, 0), ('saida_venda_reservada', -1, -1, 0),
  ('consumo_producao_reservado', -1, -1, 0);

CREATE TRIGGER _efeito_movimento_imutavel BEFORE UPDATE ON _efeito_movimento
BEGIN
  SELECT RAISE(ABORT, 'TABELA_DE_REGRAS_IMUTAVEL');
END;

-- ---------- insumos: classificação de validade e estoque mínimo (opcional, aprovado) ----------
ALTER TABLE insumos ADD COLUMN validade_aplicavel TEXT
  CHECK (validade_aplicavel IS NULL OR validade_aplicavel IN ('obrigatoria', 'nao_aplicavel'));
ALTER TABLE insumos ADD COLUMN estoque_minimo_milesimos INTEGER
  CHECK (estoque_minimo_milesimos IS NULL OR estoque_minimo_milesimos >= 0);

-- ---------- custos: origem unívoca por item de compra ----------
ALTER TABLE precos_insumo ADD COLUMN compra_item_id TEXT;
CREATE UNIQUE INDEX precos_insumo_origem_compra ON precos_insumo (compra_item_id) WHERE compra_item_id IS NOT NULL;

-- ---------- fornecedores ----------
CREATE TABLE fornecedores (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  nome TEXT NOT NULL,
  nome_normalizado TEXT NOT NULL,
  contato_oficial TEXT,
  condicoes TEXT,
  proposta_id TEXT,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (empresa_id, nome_normalizado)
);

-- ---------- compras (documento; pagamento NUNCA presumido) ----------
CREATE TABLE compras (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  fornecedor_id TEXT NOT NULL,
  chave_nfe TEXT CHECK (chave_nfe IS NULL OR (length(chave_nfe) = 44 AND chave_nfe NOT GLOB '*[^0-9]*')),
  numero_normalizado TEXT,
  serie_normalizada TEXT,
  data_compra TEXT NOT NULL CHECK (data_compra GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  total_centavos INTEGER CHECK (total_centavos IS NULL OR total_centavos >= 0),
  pagamento_informado TEXT,
  status_pagamento TEXT NOT NULL DEFAULT 'nao_confirmado' CHECK (status_pagamento = 'nao_confirmado'),
  hash_documento TEXT,
  entrada_id TEXT,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (fornecedor_id, empresa_id) REFERENCES fornecedores (id, empresa_id),
  FOREIGN KEY (entrada_id, empresa_id) REFERENCES entradas (id, empresa_id)
);

-- Restrições ATÔMICAS somente sobre identificação forte (nunca sobre coincidência fraca).
CREATE UNIQUE INDEX compras_chave_nfe ON compras (empresa_id, chave_nfe) WHERE chave_nfe IS NOT NULL;
CREATE UNIQUE INDEX compras_chave_negocio ON compras (empresa_id, fornecedor_id, numero_normalizado, serie_normalizada)
  WHERE numero_normalizado IS NOT NULL AND serie_normalizada IS NOT NULL;
CREATE INDEX compras_fracas ON compras (empresa_id, fornecedor_id, data_compra, total_centavos);

CREATE TABLE compra_itens (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  compra_id TEXT NOT NULL,
  insumo_id TEXT NOT NULL,
  ordem INTEGER NOT NULL CHECK (ordem >= 1),
  quantidade_milesimos INTEGER NOT NULL CHECK (quantidade_milesimos > 0),
  dimensao TEXT NOT NULL CHECK (dimensao IN ('massa', 'volume', 'unidade')),
  preco_total_centavos INTEGER NOT NULL CHECK (preco_total_centavos >= 0),
  lote_fornecedor TEXT,
  UNIQUE (id, empresa_id),
  UNIQUE (compra_id, ordem),
  FOREIGN KEY (compra_id, empresa_id) REFERENCES compras (id, empresa_id),
  FOREIGN KEY (insumo_id, empresa_id) REFERENCES insumos (id, empresa_id)
);

CREATE TRIGGER compra_itens_dimensao BEFORE INSERT ON compra_itens
WHEN (SELECT dimensao FROM insumos WHERE id = NEW.insumo_id) IS NOT NEW.dimensao
BEGIN
  SELECT RAISE(ABORT, 'DIMENSAO_INCOMPATIVEL');
END;

-- ---------- produções (planejada NÃO movimenta estoque) ----------
CREATE TABLE producoes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  receita_versao_id TEXT NOT NULL,
  produto_id TEXT,
  unidades_planejadas INTEGER CHECK (unidades_planejadas IS NULL OR unidades_planejadas > 0),
  data_planejada TEXT,
  estado TEXT NOT NULL CHECK (estado IN ('planejada', 'realizada', 'cancelada')),
  unidades_produzidas INTEGER CHECK (unidades_produzidas IS NULL OR unidades_produzidas >= 0),
  perdas_unidades INTEGER CHECK (perdas_unidades IS NULL OR perdas_unidades >= 0),
  evidencia TEXT,
  lote_produto_id TEXT,
  versao INTEGER NOT NULL DEFAULT 1 CHECK (versao >= 1),
  proposta_planejamento_id TEXT,
  proposta_realizacao_id TEXT,
  criado_em INTEGER NOT NULL,
  realizada_em INTEGER,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (receita_versao_id, empresa_id) REFERENCES receita_versoes (id, empresa_id),
  FOREIGN KEY (produto_id, empresa_id) REFERENCES produtos (id, empresa_id),
  CHECK (estado <> 'realizada' OR (unidades_produzidas IS NOT NULL AND length(trim(evidencia)) > 0 AND evidencia IS NOT NULL))
);

CREATE TRIGGER producoes_transicao BEFORE UPDATE ON producoes
WHEN NOT (OLD.estado = 'planejada' AND NEW.estado IN ('realizada', 'cancelada') AND NEW.versao = OLD.versao + 1
  AND NEW.receita_versao_id = OLD.receita_versao_id AND NEW.empresa_id = OLD.empresa_id)
BEGIN
  SELECT RAISE(ABORT, 'PRODUCAO_TRANSICAO_INVALIDA');
END;

CREATE TRIGGER producoes_sem_delete BEFORE DELETE ON producoes
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- lotes (saldo materializado = soma dos movimentos; reconciliável) ----------
CREATE TABLE lotes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  item_tipo TEXT NOT NULL CHECK (item_tipo IN ('insumo', 'produto')),
  insumo_id TEXT,
  produto_id TEXT,
  origem_tipo TEXT NOT NULL CHECK (origem_tipo IN ('compra', 'producao', 'ajuste')),
  compra_item_id TEXT,
  producao_id TEXT,
  fabricado_em TEXT,
  validade TEXT CHECK (validade IS NULL OR validade GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  validade_status TEXT NOT NULL CHECK (validade_status IN ('confirmada', 'a_confirmar', 'nao_aplicavel')),
  conservacao TEXT,
  conservacao_status TEXT NOT NULL CHECK (conservacao_status IN ('adequada', 'inadequada', 'a_confirmar', 'nao_aplicavel')),
  alergenicos TEXT,
  estado TEXT NOT NULL CHECK (estado IN ('disponivel', 'bloqueado', 'descartado', 'esgotado')),
  saldo_milesimos INTEGER NOT NULL CHECK (saldo_milesimos >= 0),
  reservado_milesimos INTEGER NOT NULL DEFAULT 0 CHECK (reservado_milesimos >= 0),
  versao INTEGER NOT NULL DEFAULT 1 CHECK (versao >= 1),
  proposta_id TEXT,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (insumo_id, empresa_id) REFERENCES insumos (id, empresa_id),
  FOREIGN KEY (produto_id, empresa_id) REFERENCES produtos (id, empresa_id),
  FOREIGN KEY (compra_item_id, empresa_id) REFERENCES compra_itens (id, empresa_id),
  FOREIGN KEY (producao_id, empresa_id) REFERENCES producoes (id, empresa_id),
  CHECK (reservado_milesimos <= saldo_milesimos),
  CHECK ((item_tipo = 'insumo') = (insumo_id IS NOT NULL) AND (item_tipo = 'produto') = (produto_id IS NOT NULL)),
  -- Validade só existe quando CONFIRMADA (nunca inventada); não aplicável não tem data.
  CHECK ((validade_status = 'confirmada') = (validade IS NOT NULL)),
  -- Produto alimentício: validade sempre aplicável.
  CHECK (item_tipo = 'insumo' OR validade_status <> 'nao_aplicavel'),
  -- Liberação exige dados de segurança confirmados (Auditoria 008).
  CHECK (estado <> 'disponivel' OR (validade_status IN ('confirmada', 'nao_aplicavel')
                                    AND conservacao_status IN ('adequada', 'nao_aplicavel')))
);

CREATE INDEX lotes_item ON lotes (empresa_id, item_tipo, insumo_id, produto_id, estado, validade);

-- Validade 'nao_aplicavel' só para insumo classificado explicitamente como tal.
CREATE TRIGGER lotes_validade_aplicavel BEFORE INSERT ON lotes
WHEN NEW.validade_status = 'nao_aplicavel'
  AND (SELECT validade_aplicavel FROM insumos WHERE id = NEW.insumo_id) IS NOT 'nao_aplicavel'
BEGIN
  SELECT RAISE(ABORT, 'VALIDADE_NAO_APLICAVEL_SEM_CLASSIFICACAO');
END;

CREATE TABLE lote_confirmacoes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  lote_id TEXT NOT NULL,
  versao_lote INTEGER NOT NULL,
  validade_anterior TEXT,
  validade_nova TEXT,
  validade_status_novo TEXT NOT NULL,
  conservacao_nova TEXT,
  conservacao_status_novo TEXT NOT NULL,
  evidencia TEXT NOT NULL CHECK (length(trim(evidencia)) > 0),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (lote_id, versao_lote),
  FOREIGN KEY (lote_id, empresa_id) REFERENCES lotes (id, empresa_id)
);

-- Lote: toda alteração incrementa a versão (concorrência); identidade e origem imutáveis;
-- validade/conservação só mudam com confirmação aprovada registrada para a NOVA versão.
CREATE TRIGGER lotes_alteracao BEFORE UPDATE ON lotes
WHEN NEW.versao <> OLD.versao + 1 OR NEW.id IS NOT OLD.id OR NEW.empresa_id IS NOT OLD.empresa_id
  OR NEW.item_tipo IS NOT OLD.item_tipo OR NEW.insumo_id IS NOT OLD.insumo_id OR NEW.produto_id IS NOT OLD.produto_id
  OR NEW.origem_tipo IS NOT OLD.origem_tipo OR NEW.compra_item_id IS NOT OLD.compra_item_id
  OR NEW.producao_id IS NOT OLD.producao_id OR NEW.fabricado_em IS NOT OLD.fabricado_em
  OR NEW.alergenicos IS NOT OLD.alergenicos
  OR ((NEW.validade IS NOT OLD.validade OR NEW.validade_status IS NOT OLD.validade_status
       OR NEW.conservacao IS NOT OLD.conservacao OR NEW.conservacao_status IS NOT OLD.conservacao_status)
      AND NOT EXISTS (SELECT 1 FROM lote_confirmacoes c WHERE c.lote_id = NEW.id AND c.versao_lote = NEW.versao))
  OR (OLD.estado = 'descartado' AND NEW.estado <> 'descartado')
BEGIN
  SELECT RAISE(ABORT, 'LOTE_ALTERACAO_INVALIDA');
END;

CREATE TRIGGER lotes_sem_delete BEFORE DELETE ON lotes
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- movimentos (append-only; deltas coerentes com o tipo) ----------
CREATE TABLE movimentos_estoque (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  lote_id TEXT NOT NULL,
  tipo TEXT NOT NULL REFERENCES _efeito_movimento (tipo),
  quantidade_milesimos INTEGER NOT NULL CHECK (quantidade_milesimos > 0),
  delta_fisico INTEGER NOT NULL,
  delta_reservado INTEGER NOT NULL,
  referencia_tipo TEXT NOT NULL,
  referencia_id TEXT NOT NULL,
  evidencia TEXT,
  motivo TEXT,
  autor_id TEXT,
  estorno_de TEXT,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (lote_id, empresa_id) REFERENCES lotes (id, empresa_id),
  FOREIGN KEY (estorno_de, empresa_id) REFERENCES movimentos_estoque (id, empresa_id)
);

CREATE UNIQUE INDEX movimentos_um_estorno ON movimentos_estoque (estorno_de) WHERE estorno_de IS NOT NULL;
CREATE INDEX movimentos_lote ON movimentos_estoque (empresa_id, lote_id, criado_em);

CREATE TRIGGER movimentos_coerencia BEFORE INSERT ON movimentos_estoque
WHEN NEW.delta_fisico <> (SELECT fisico FROM _efeito_movimento WHERE tipo = NEW.tipo) * NEW.quantidade_milesimos
  OR NEW.delta_reservado <> (SELECT reservado FROM _efeito_movimento WHERE tipo = NEW.tipo) * NEW.quantidade_milesimos
  OR ((SELECT exige_evidencia FROM _efeito_movimento WHERE tipo = NEW.tipo) = 1
      AND (NEW.evidencia IS NULL OR length(trim(NEW.evidencia)) = 0))
  OR (NEW.tipo IN ('estorno_entrada', 'estorno_saida') AND NEW.estorno_de IS NULL)
BEGIN
  SELECT RAISE(ABORT, 'MOVIMENTO_INCOERENTE');
END;

CREATE TRIGGER movimentos_imutaveis BEFORE UPDATE ON movimentos_estoque
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

CREATE TRIGGER movimentos_sem_delete BEFORE DELETE ON movimentos_estoque
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- reservas (destino explícito) ----------
CREATE TABLE reservas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  lote_id TEXT NOT NULL,
  producao_id TEXT NOT NULL,
  quantidade_milesimos INTEGER NOT NULL CHECK (quantidade_milesimos > 0),
  restante_milesimos INTEGER NOT NULL CHECK (restante_milesimos >= 0),
  estado TEXT NOT NULL CHECK (estado IN ('ativa', 'consumida', 'liberada')),
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (lote_id, empresa_id) REFERENCES lotes (id, empresa_id),
  FOREIGN KEY (producao_id, empresa_id) REFERENCES producoes (id, empresa_id),
  CHECK (restante_milesimos <= quantidade_milesimos),
  CHECK ((estado = 'ativa') = (restante_milesimos > 0))
);

CREATE TRIGGER reservas_alteracao BEFORE UPDATE ON reservas
WHEN NEW.versao <> OLD.versao + 1 OR OLD.estado <> 'ativa' OR NEW.lote_id IS NOT OLD.lote_id
  OR NEW.producao_id IS NOT OLD.producao_id OR NEW.quantidade_milesimos IS NOT OLD.quantidade_milesimos
  OR NEW.restante_milesimos > OLD.restante_milesimos
BEGIN
  SELECT RAISE(ABORT, 'RESERVA_ALTERACAO_INVALIDA');
END;

-- Vínculo do lote acabado com os lotes efetivamente consumidos (rastreabilidade).
CREATE TABLE producao_consumos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  producao_id TEXT NOT NULL,
  insumo_id TEXT NOT NULL,
  lote_id TEXT NOT NULL,
  quantidade_milesimos INTEGER NOT NULL CHECK (quantidade_milesimos > 0),
  movimento_id TEXT NOT NULL,
  FOREIGN KEY (producao_id, empresa_id) REFERENCES producoes (id, empresa_id),
  FOREIGN KEY (insumo_id, empresa_id) REFERENCES insumos (id, empresa_id),
  FOREIGN KEY (lote_id, empresa_id) REFERENCES lotes (id, empresa_id),
  FOREIGN KEY (movimento_id, empresa_id) REFERENCES movimentos_estoque (id, empresa_id)
);

CREATE TRIGGER producao_consumos_imutaveis BEFORE UPDATE ON producao_consumos
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- alertas (deduplicados por empresa/domínio/item/janela) ----------
CREATE TABLE alertas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  dominio TEXT NOT NULL CHECK (dominio IN ('validade_alimentar', 'estoque_minimo')),
  item_tipo TEXT NOT NULL,
  item_id TEXT NOT NULL,
  janela TEXT NOT NULL,
  chave_dedupe TEXT NOT NULL,
  detalhes TEXT NOT NULL DEFAULT '{}',
  estado TEXT NOT NULL DEFAULT 'aberto' CHECK (estado IN ('aberto', 'resolvido')),
  criado_em INTEGER NOT NULL,
  resolvido_em INTEGER,
  UNIQUE (empresa_id, chave_dedupe)
);

-- ---------- ressalva da Auditoria 007: preenchimento único das assinaturas antigas ----------
-- Recria as guardas de imutabilidade da versão permitindo APENAS NULL → assinatura, com todo
-- o resto idêntico. Depois de preenchida, a assinatura é imutável. Migrações antigas intactas.
DROP TRIGGER receita_versoes_imutaveis;
DROP TRIGGER receita_versoes_assinatura_imutavel;

CREATE TRIGGER receita_versoes_imutaveis BEFORE UPDATE ON receita_versoes
WHEN NOT (
  NEW.id = OLD.id AND NEW.empresa_id = OLD.empresa_id AND NEW.receita_id = OLD.receita_id
  AND NEW.numero = OLD.numero AND NEW.preparo IS OLD.preparo
  AND NEW.rendimento_unidades IS OLD.rendimento_unidades AND NEW.tempo_minutos IS OLD.tempo_minutos
  AND NEW.perda_pb IS OLD.perda_pb AND NEW.energia_centavos IS OLD.energia_centavos
  AND NEW.embalagem_dispensada = OLD.embalagem_dispensada AND NEW.qtd_itens = OLD.qtd_itens
  AND NEW.proposta_id = OLD.proposta_id
  AND ((OLD.status = 'vigente' AND NEW.status = 'substituida' AND NEW.assinatura IS OLD.assinatura)
       OR (NEW.status = OLD.status AND OLD.assinatura IS NULL AND NEW.assinatura IS NOT NULL)))
BEGIN
  SELECT RAISE(ABORT, 'VERSAO_IMUTAVEL');
END;

CREATE TRIGGER receita_versoes_assinatura_imutavel BEFORE UPDATE OF assinatura ON receita_versoes
WHEN OLD.assinatura IS NOT NULL AND NEW.assinatura IS NOT OLD.assinatura
BEGIN
  SELECT RAISE(ABORT, 'VERSAO_IMUTAVEL');
END;
