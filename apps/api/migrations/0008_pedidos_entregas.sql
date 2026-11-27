-- Fase 02C-1 (Auditoria 011): pedidos, entregas, reservas de pedido, faturamento gerencial,
-- ocorrências de entrega divergente (B3), compromisso a receber (B2) e compromissos.
-- Migração ADITIVA (0001–0007 intactas). Valores em centavos; quantidades de produto em
-- unidades inteiras (lotes em milésimos = unidades × 1000). Históricos imutáveis, sem DELETE.

-- ---------- máquina de estados do pedido (p.21), paridade com o domínio ----------
CREATE TABLE _transicoes_pedido (
  de TEXT NOT NULL,
  para TEXT NOT NULL,
  PRIMARY KEY (de, para)
);
INSERT INTO _transicoes_pedido (de, para) VALUES
  ('rascunho', 'confirmado'), ('rascunho', 'cancelado'),
  ('confirmado', 'em_producao'), ('confirmado', 'pronto'), ('confirmado', 'entregue'), ('confirmado', 'cancelado'),
  ('em_producao', 'pronto'), ('em_producao', 'entregue'), ('em_producao', 'cancelado'),
  ('pronto', 'entregue'), ('pronto', 'cancelado'),
  ('entregue', 'encerrado'), ('entregue', 'devolvido'),
  ('devolvido', 'encerrado');

CREATE TRIGGER _transicoes_pedido_imutavel_upd BEFORE UPDATE ON _transicoes_pedido
BEGIN
  SELECT RAISE(ABORT, 'TABELA_DE_REGRAS_IMUTAVEL');
END;
CREATE TRIGGER _transicoes_pedido_imutavel_del BEFORE DELETE ON _transicoes_pedido
BEGIN
  SELECT RAISE(ABORT, 'TABELA_DE_REGRAS_IMUTAVEL');
END;
CREATE TRIGGER _transicoes_pedido_imutavel_ins BEFORE INSERT ON _transicoes_pedido
WHEN (SELECT COUNT(*) FROM _transicoes_pedido) >= 14
BEGIN
  SELECT RAISE(ABORT, 'TABELA_DE_REGRAS_IMUTAVEL');
END;

-- ---------- pedidos ----------
CREATE TABLE pedidos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  origem TEXT NOT NULL CHECK (origem IN ('pedido', 'balcao')),
  -- Cliente: somente o que foi INFORMADO (nada inventado; G-04-07).
  cliente_nome TEXT,
  cliente_contato TEXT,
  canal TEXT,
  data_pedido TEXT NOT NULL CHECK (data_pedido GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  data_entrega_prevista TEXT NOT NULL CHECK (data_entrega_prevista GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  modalidade TEXT NOT NULL CHECK (modalidade IN ('retirada', 'entrega')),
  estado TEXT NOT NULL CHECK (estado IN ('rascunho', 'confirmado', 'em_producao', 'pronto', 'entregue', 'encerrado', 'cancelado', 'devolvido')),
  observacoes TEXT,
  versao INTEGER NOT NULL DEFAULT 1 CHECK (versao >= 1),
  entrada_id TEXT,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (entrada_id, empresa_id) REFERENCES entradas (id, empresa_id)
);

CREATE TRIGGER pedidos_alteracao BEFORE UPDATE ON pedidos
WHEN NEW.versao <> OLD.versao + 1 OR NEW.id IS NOT OLD.id OR NEW.empresa_id IS NOT OLD.empresa_id
  OR NEW.origem IS NOT OLD.origem OR NEW.cliente_nome IS NOT OLD.cliente_nome
  OR NEW.cliente_contato IS NOT OLD.cliente_contato OR NEW.canal IS NOT OLD.canal
  OR NEW.data_pedido IS NOT OLD.data_pedido OR NEW.data_entrega_prevista IS NOT OLD.data_entrega_prevista
  OR NEW.modalidade IS NOT OLD.modalidade OR NEW.entrada_id IS NOT OLD.entrada_id
  OR NEW.proposta_id IS NOT OLD.proposta_id OR NEW.criado_em IS NOT OLD.criado_em
  OR (NEW.estado <> OLD.estado
      AND NOT EXISTS (SELECT 1 FROM _transicoes_pedido t WHERE t.de = OLD.estado AND t.para = NEW.estado))
BEGIN
  SELECT RAISE(ABORT, 'PEDIDO_ALTERACAO_INVALIDA');
END;
CREATE TRIGGER pedidos_sem_delete BEFORE DELETE ON pedidos
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- Preço acordado por EXCEÇÃO (desconto/preço sem vigente): decisão individual da proprietária.
CREATE TABLE precos_acordados (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  produto_id TEXT NOT NULL,
  preco_centavos INTEGER NOT NULL CHECK (preco_centavos >= 0),
  preco_vigente_centavos INTEGER,
  motivo TEXT NOT NULL CHECK (length(trim(motivo)) >= 3),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (produto_id, empresa_id) REFERENCES produtos (id, empresa_id)
);
CREATE TRIGGER precos_acordados_imutaveis BEFORE UPDATE ON precos_acordados
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER precos_acordados_sem_delete BEFORE DELETE ON precos_acordados
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

CREATE TABLE pedido_itens (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  ordem INTEGER NOT NULL CHECK (ordem >= 1),
  produto_id TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  preco_unitario_centavos INTEGER NOT NULL CHECK (preco_unitario_centavos >= 0),
  -- Snapshot de origem do preço: versão do produto (preço vigente) OU preço acordado por exceção.
  produto_versao INTEGER,
  preco_acordado_id TEXT,
  total_centavos INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (pedido_id, ordem),
  FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedidos (id, empresa_id),
  FOREIGN KEY (produto_id, empresa_id) REFERENCES produtos (id, empresa_id),
  FOREIGN KEY (preco_acordado_id, empresa_id) REFERENCES precos_acordados (id, empresa_id),
  CHECK (total_centavos = quantidade * preco_unitario_centavos),
  CHECK ((produto_versao IS NOT NULL) <> (preco_acordado_id IS NOT NULL))
);
CREATE TRIGGER pedido_itens_preco_acordado BEFORE INSERT ON pedido_itens
WHEN NEW.preco_acordado_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM precos_acordados a WHERE a.id = NEW.preco_acordado_id AND a.empresa_id = NEW.empresa_id
    AND a.produto_id = NEW.produto_id AND a.preco_centavos = NEW.preco_unitario_centavos)
BEGIN
  SELECT RAISE(ABORT, 'PRECO_ACORDADO_INCOMPATIVEL');
END;
CREATE TRIGGER pedido_itens_imutaveis BEFORE UPDATE ON pedido_itens
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER pedido_itens_sem_delete BEFORE DELETE ON pedido_itens
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- Cancelamento atinge SOMENTE o saldo não entregue (fato compensatório, nunca apaga o item).
CREATE TABLE pedido_cancelamentos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  pedido_item_id TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  motivo TEXT NOT NULL CHECK (length(trim(motivo)) >= 3),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  FOREIGN KEY (pedido_item_id, empresa_id) REFERENCES pedido_itens (id, empresa_id)
);

-- ---------- reservas de pedido: MESMO saldo reservado do lote (lotes.reservado_milesimos) ----------
CREATE TABLE reservas_pedido (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  lote_id TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  pedido_item_id TEXT NOT NULL,
  quantidade_milesimos INTEGER NOT NULL CHECK (quantidade_milesimos > 0),
  restante_milesimos INTEGER NOT NULL CHECK (restante_milesimos >= 0),
  estado TEXT NOT NULL CHECK (estado IN ('ativa', 'consumida', 'liberada')),
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (lote_id, empresa_id) REFERENCES lotes (id, empresa_id),
  FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedidos (id, empresa_id),
  FOREIGN KEY (pedido_item_id, empresa_id) REFERENCES pedido_itens (id, empresa_id),
  CHECK (restante_milesimos <= quantidade_milesimos),
  CHECK ((estado = 'ativa') = (restante_milesimos > 0))
);
CREATE INDEX reservas_pedido_item ON reservas_pedido (empresa_id, pedido_item_id, estado);
CREATE TRIGGER reservas_pedido_lote_do_produto BEFORE INSERT ON reservas_pedido
WHEN NOT EXISTS (
  SELECT 1 FROM lotes l JOIN pedido_itens i ON i.id = NEW.pedido_item_id AND i.empresa_id = NEW.empresa_id
   WHERE l.id = NEW.lote_id AND l.empresa_id = NEW.empresa_id AND l.item_tipo = 'produto'
     AND l.produto_id = i.produto_id AND i.pedido_id = NEW.pedido_id)
BEGIN
  SELECT RAISE(ABORT, 'RESERVA_LOTE_INCOMPATIVEL');
END;
CREATE TRIGGER reservas_pedido_alteracao BEFORE UPDATE ON reservas_pedido
WHEN NEW.versao <> OLD.versao + 1 OR OLD.estado <> 'ativa' OR NEW.lote_id IS NOT OLD.lote_id
  OR NEW.pedido_id IS NOT OLD.pedido_id OR NEW.pedido_item_id IS NOT OLD.pedido_item_id
  OR NEW.quantidade_milesimos IS NOT OLD.quantidade_milesimos
  OR NEW.restante_milesimos > OLD.restante_milesimos
BEGIN
  SELECT RAISE(ABORT, 'RESERVA_ALTERACAO_INVALIDA');
END;
CREATE TRIGGER reservas_pedido_sem_delete BEFORE DELETE ON reservas_pedido
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- ocorrência de entrega divergente (B3): fato relatado, NÃO faturamento ----------
CREATE TABLE ocorrencias_entrega (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  -- Identidade de negócio: pedido + data efetiva + itens/quantidades relatados.
  chave_negocio TEXT NOT NULL,
  data_efetiva TEXT NOT NULL CHECK (data_efetiva GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  evidencia TEXT NOT NULL CHECK (length(trim(evidencia)) >= 3),
  itens TEXT NOT NULL,
  valor_relatado_centavos INTEGER NOT NULL CHECK (valor_relatado_centavos >= 0),
  motivo TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('pendente', 'regularizada')),
  entrega_id TEXT,
  versao INTEGER NOT NULL DEFAULT 1,
  entrada_id TEXT,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (empresa_id, chave_negocio),
  FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedidos (id, empresa_id),
  CHECK ((estado = 'regularizada') = (entrega_id IS NOT NULL))
);
CREATE TRIGGER ocorrencias_entrega_alteracao BEFORE UPDATE ON ocorrencias_entrega
WHEN NOT (OLD.estado = 'pendente' AND NEW.estado = 'regularizada' AND NEW.versao = OLD.versao + 1
  AND NEW.id = OLD.id AND NEW.empresa_id = OLD.empresa_id AND NEW.pedido_id = OLD.pedido_id
  AND NEW.chave_negocio = OLD.chave_negocio AND NEW.data_efetiva = OLD.data_efetiva
  AND NEW.evidencia = OLD.evidencia AND NEW.itens = OLD.itens
  AND NEW.valor_relatado_centavos = OLD.valor_relatado_centavos AND NEW.motivo = OLD.motivo
  AND NEW.proposta_id = OLD.proposta_id AND NEW.criado_em = OLD.criado_em)
BEGIN
  SELECT RAISE(ABORT, 'OCORRENCIA_ALTERACAO_INVALIDA');
END;
CREATE TRIGGER ocorrencias_entrega_sem_delete BEFORE DELETE ON ocorrencias_entrega
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- entregas confirmadas ----------
CREATE TABLE entregas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  data_efetiva TEXT NOT NULL CHECK (data_efetiva GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  evidencia TEXT NOT NULL CHECK (length(trim(evidencia)) >= 3),
  ocorrencia_id TEXT,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedidos (id, empresa_id),
  FOREIGN KEY (ocorrencia_id, empresa_id) REFERENCES ocorrencias_entrega (id, empresa_id)
);
CREATE UNIQUE INDEX entregas_ocorrencia ON entregas (empresa_id, ocorrencia_id) WHERE ocorrencia_id IS NOT NULL;
-- Regularização preserva a data EFETIVA relatada (competência), nunca a da correção.
CREATE TRIGGER entregas_regularizacao_data BEFORE INSERT ON entregas
WHEN NEW.ocorrencia_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM ocorrencias_entrega o WHERE o.id = NEW.ocorrencia_id AND o.empresa_id = NEW.empresa_id
    AND o.pedido_id = NEW.pedido_id AND o.data_efetiva = NEW.data_efetiva AND o.estado = 'pendente')
BEGIN
  SELECT RAISE(ABORT, 'REGULARIZACAO_INCOMPATIVEL');
END;
CREATE TRIGGER entregas_imutaveis BEFORE UPDATE ON entregas
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER entregas_sem_delete BEFORE DELETE ON entregas
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

CREATE TABLE entrega_itens (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  entrega_id TEXT NOT NULL,
  pedido_item_id TEXT NOT NULL,
  lote_id TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  movimento_id TEXT NOT NULL UNIQUE,
  reserva_pedido_id TEXT,
  preco_unitario_centavos INTEGER NOT NULL CHECK (preco_unitario_centavos >= 0),
  valor_centavos INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (entrega_id, empresa_id) REFERENCES entregas (id, empresa_id),
  FOREIGN KEY (pedido_item_id, empresa_id) REFERENCES pedido_itens (id, empresa_id),
  FOREIGN KEY (lote_id, empresa_id) REFERENCES lotes (id, empresa_id),
  FOREIGN KEY (reserva_pedido_id, empresa_id) REFERENCES reservas_pedido (id, empresa_id),
  CHECK (valor_centavos = quantidade * preco_unitario_centavos)
);
-- Lote do MESMO produto do item; preço = preço acordado do item; movimento de saída existente.
CREATE TRIGGER entrega_itens_coerencia BEFORE INSERT ON entrega_itens
WHEN NOT EXISTS (
    SELECT 1 FROM pedido_itens i JOIN lotes l ON l.id = NEW.lote_id AND l.empresa_id = NEW.empresa_id
     WHERE i.id = NEW.pedido_item_id AND i.empresa_id = NEW.empresa_id AND l.item_tipo = 'produto'
       AND l.produto_id = i.produto_id AND i.preco_unitario_centavos = NEW.preco_unitario_centavos)
  OR NOT EXISTS (
    SELECT 1 FROM movimentos_estoque m WHERE m.id = NEW.movimento_id AND m.empresa_id = NEW.empresa_id
       AND m.lote_id = NEW.lote_id AND m.tipo IN ('saida_venda', 'saida_venda_reservada')
       AND m.quantidade_milesimos = NEW.quantidade * 1000)
BEGIN
  SELECT RAISE(ABORT, 'ENTREGA_ITEM_INCOERENTE');
END;
-- Nunca entregar além do pedido (entregue + cancelado ≤ quantidade): evita dupla entrega.
CREATE TRIGGER entrega_itens_limite BEFORE INSERT ON entrega_itens
WHEN (SELECT COALESCE(SUM(quantidade), 0) FROM entrega_itens WHERE pedido_item_id = NEW.pedido_item_id AND empresa_id = NEW.empresa_id)
   + (SELECT COALESCE(SUM(quantidade), 0) FROM pedido_cancelamentos WHERE pedido_item_id = NEW.pedido_item_id AND empresa_id = NEW.empresa_id)
   + NEW.quantidade > (SELECT quantidade FROM pedido_itens WHERE id = NEW.pedido_item_id AND empresa_id = NEW.empresa_id)
BEGIN
  SELECT RAISE(ABORT, 'ENTREGA_ACIMA_DO_PEDIDO');
END;
CREATE TRIGGER pedido_cancelamentos_limite BEFORE INSERT ON pedido_cancelamentos
WHEN (SELECT COALESCE(SUM(quantidade), 0) FROM entrega_itens WHERE pedido_item_id = NEW.pedido_item_id AND empresa_id = NEW.empresa_id)
   + (SELECT COALESCE(SUM(quantidade), 0) FROM pedido_cancelamentos WHERE pedido_item_id = NEW.pedido_item_id AND empresa_id = NEW.empresa_id)
   + NEW.quantidade > (SELECT quantidade FROM pedido_itens WHERE id = NEW.pedido_item_id AND empresa_id = NEW.empresa_id)
BEGIN
  SELECT RAISE(ABORT, 'CANCELAMENTO_ACIMA_DO_SALDO');
END;
CREATE TRIGGER entrega_itens_imutaveis BEFORE UPDATE ON entrega_itens
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER entrega_itens_sem_delete BEFORE DELETE ON entrega_itens
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER pedido_cancelamentos_imutaveis BEFORE UPDATE ON pedido_cancelamentos
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER pedido_cancelamentos_sem_delete BEFORE DELETE ON pedido_cancelamentos
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- devoluções: comercial ≠ retorno físico; NUNCA volta ao estoque vendável ----------
CREATE TABLE devolucoes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  entrega_item_id TEXT NOT NULL,
  pedido_id TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  tipo TEXT NOT NULL CHECK (tipo IN ('comercial', 'fisica')),
  -- Destino físico: alimento devolvido é descartado/registrado ou não retornou; nunca revenda.
  destino_fisico TEXT NOT NULL CHECK (destino_fisico IN ('nao_retornou', 'descarte_registrado')),
  data_efetiva TEXT NOT NULL CHECK (data_efetiva GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  motivo TEXT NOT NULL CHECK (length(trim(motivo)) >= 3),
  evidencia TEXT NOT NULL CHECK (length(trim(evidencia)) >= 3),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (entrega_item_id, empresa_id) REFERENCES entrega_itens (id, empresa_id),
  FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedidos (id, empresa_id),
  CHECK (tipo = 'fisica' OR destino_fisico = 'nao_retornou')
);
CREATE TRIGGER devolucoes_limite BEFORE INSERT ON devolucoes
WHEN (SELECT COALESCE(SUM(quantidade), 0) FROM devolucoes WHERE entrega_item_id = NEW.entrega_item_id AND empresa_id = NEW.empresa_id)
   + NEW.quantidade > (SELECT quantidade FROM entrega_itens WHERE id = NEW.entrega_item_id AND empresa_id = NEW.empresa_id)
BEGIN
  SELECT RAISE(ABORT, 'DEVOLUCAO_ACIMA_DO_ENTREGUE');
END;
CREATE TRIGGER devolucoes_imutaveis BEFORE UPDATE ON devolucoes
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER devolucoes_sem_delete BEFORE DELETE ON devolucoes
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- faturamento gerencial (Q9): fatos imutáveis, um reconhecimento por item entregue ----------
CREATE TABLE faturamento_fatos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('reconhecimento', 'devolucao')),
  sinal INTEGER NOT NULL CHECK ((tipo = 'reconhecimento' AND sinal = 1) OR (tipo = 'devolucao' AND sinal = -1)),
  pedido_id TEXT NOT NULL,
  entrega_item_id TEXT NOT NULL,
  devolucao_id TEXT,
  competencia TEXT NOT NULL CHECK (competencia GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  valor_centavos INTEGER NOT NULL CHECK (valor_centavos >= 0),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedidos (id, empresa_id),
  FOREIGN KEY (entrega_item_id, empresa_id) REFERENCES entrega_itens (id, empresa_id),
  FOREIGN KEY (devolucao_id, empresa_id) REFERENCES devolucoes (id, empresa_id),
  CHECK ((tipo = 'devolucao') = (devolucao_id IS NOT NULL))
);
CREATE UNIQUE INDEX faturamento_reconhecimento_unico ON faturamento_fatos (empresa_id, entrega_item_id) WHERE tipo = 'reconhecimento';
CREATE UNIQUE INDEX faturamento_devolucao_unica ON faturamento_fatos (empresa_id, devolucao_id) WHERE devolucao_id IS NOT NULL;
CREATE INDEX faturamento_competencia ON faturamento_fatos (empresa_id, competencia);
-- Valor e competência coerentes com o fato de origem (entrega ou devolução).
CREATE TRIGGER faturamento_coerencia BEFORE INSERT ON faturamento_fatos
WHEN (NEW.tipo = 'reconhecimento' AND NOT EXISTS (
        SELECT 1 FROM entrega_itens ei JOIN entregas e ON e.id = ei.entrega_id AND e.empresa_id = ei.empresa_id
         WHERE ei.id = NEW.entrega_item_id AND ei.empresa_id = NEW.empresa_id AND ei.valor_centavos = NEW.valor_centavos
           AND e.data_efetiva = NEW.competencia AND e.pedido_id = NEW.pedido_id))
  OR (NEW.tipo = 'devolucao' AND NOT EXISTS (
        SELECT 1 FROM devolucoes d JOIN entrega_itens ei ON ei.id = d.entrega_item_id AND ei.empresa_id = d.empresa_id
         WHERE d.id = NEW.devolucao_id AND d.empresa_id = NEW.empresa_id AND d.entrega_item_id = NEW.entrega_item_id
           AND d.quantidade * ei.preco_unitario_centavos = NEW.valor_centavos AND d.data_efetiva = NEW.competencia))
BEGIN
  SELECT RAISE(ABORT, 'FATURAMENTO_INCOERENTE');
END;
CREATE TRIGGER faturamento_imutavel BEFORE UPDATE ON faturamento_fatos
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER faturamento_sem_delete BEFORE DELETE ON faturamento_fatos
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- títulos (compromisso a receber/pagar), parcelas e ajustes auditáveis ----------
CREATE TABLE titulos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  natureza TEXT NOT NULL CHECK (natureza IN ('receber', 'pagar')),
  origem_tipo TEXT NOT NULL CHECK (origem_tipo IN ('pedido', 'compra', 'despesa', 'renegociacao', 'outro')),
  origem_id TEXT NOT NULL,
  competencia TEXT NOT NULL CHECK (competencia GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  descricao TEXT NOT NULL,
  categoria TEXT NOT NULL DEFAULT 'a_classificar',
  contraparte TEXT,
  valor_original_centavos INTEGER NOT NULL CHECK (valor_original_centavos >= 0),
  estado TEXT NOT NULL CHECK (estado IN ('aberto', 'cancelado', 'renegociado')),
  renegocia_titulo_id TEXT,
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (renegocia_titulo_id, empresa_id) REFERENCES titulos (id, empresa_id)
);
-- Um compromisso por pedido e um título a pagar por compra (sem obrigação duplicada; T-04).
CREATE UNIQUE INDEX titulos_origem_unica ON titulos (empresa_id, origem_tipo, origem_id, natureza)
  WHERE origem_tipo IN ('pedido', 'compra');
CREATE TRIGGER titulos_alteracao BEFORE UPDATE ON titulos
WHEN NOT (NEW.versao = OLD.versao + 1 AND OLD.estado = 'aberto' AND NEW.estado IN ('cancelado', 'renegociado')
  AND NEW.id = OLD.id AND NEW.empresa_id = OLD.empresa_id AND NEW.natureza = OLD.natureza
  AND NEW.origem_tipo = OLD.origem_tipo AND NEW.origem_id = OLD.origem_id AND NEW.competencia = OLD.competencia
  AND NEW.descricao = OLD.descricao AND NEW.categoria = OLD.categoria AND NEW.contraparte IS OLD.contraparte
  AND NEW.valor_original_centavos = OLD.valor_original_centavos
  AND NEW.renegocia_titulo_id IS OLD.renegocia_titulo_id AND NEW.proposta_id = OLD.proposta_id)
BEGIN
  SELECT RAISE(ABORT, 'TITULO_ALTERACAO_INVALIDA');
END;
CREATE TRIGGER titulos_sem_delete BEFORE DELETE ON titulos
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

CREATE TABLE parcelas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  titulo_id TEXT NOT NULL,
  numero INTEGER NOT NULL CHECK (numero >= 1),
  vencimento TEXT NOT NULL CHECK (vencimento GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  valor_centavos INTEGER NOT NULL CHECK (valor_centavos > 0),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (titulo_id, numero),
  FOREIGN KEY (titulo_id, empresa_id) REFERENCES titulos (id, empresa_id)
);
CREATE TRIGGER parcelas_imutaveis BEFORE UPDATE ON parcelas
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER parcelas_sem_delete BEFORE DELETE ON parcelas
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- Ajuste auditável da obrigação líquida (cancelamento, devolução, renegociação): nunca apaga.
CREATE TABLE parcela_ajustes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  parcela_id TEXT NOT NULL,
  valor_centavos INTEGER NOT NULL CHECK (valor_centavos <> 0),
  motivo TEXT NOT NULL CHECK (motivo IN ('cancelamento', 'devolucao', 'renegociacao')),
  referencia_tipo TEXT NOT NULL,
  referencia_id TEXT NOT NULL,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  FOREIGN KEY (parcela_id, empresa_id) REFERENCES parcelas (id, empresa_id)
);
CREATE TRIGGER parcela_ajustes_liquido_nao_negativo BEFORE INSERT ON parcela_ajustes
WHEN (SELECT valor_centavos FROM parcelas WHERE id = NEW.parcela_id AND empresa_id = NEW.empresa_id)
   + (SELECT COALESCE(SUM(valor_centavos), 0) FROM parcela_ajustes WHERE parcela_id = NEW.parcela_id AND empresa_id = NEW.empresa_id)
   + NEW.valor_centavos < 0
BEGIN
  SELECT RAISE(ABORT, 'PARCELA_LIQUIDA_NEGATIVA');
END;
CREATE TRIGGER parcela_ajustes_imutaveis BEFORE UPDATE ON parcela_ajustes
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER parcela_ajustes_sem_delete BEFORE DELETE ON parcela_ajustes
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- compromissos persistentes (entrega prevista, obrigações, tarefas) ----------
CREATE TABLE compromissos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('entrega', 'pedido', 'fornecedor', 'obrigacao', 'tarefa', 'campanha')),
  origem_tipo TEXT NOT NULL,
  origem_id TEXT NOT NULL,
  responsavel TEXT NOT NULL CHECK (responsavel IN ('precificacao', 'financeiro', 'producao', 'atendimento', 'conteudo', 'vendas', 'planner')),
  descricao TEXT NOT NULL,
  prazo TEXT CHECK (prazo IS NULL OR prazo GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  estado TEXT NOT NULL CHECK (estado IN ('pendente', 'concluido', 'cancelado')),
  evidencia_conclusao TEXT,
  motivo_cancelamento TEXT,
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  concluido_em INTEGER,
  UNIQUE (id, empresa_id),
  CHECK (estado <> 'concluido' OR length(trim(COALESCE(evidencia_conclusao, ''))) >= 3),
  CHECK (estado <> 'cancelado' OR length(trim(COALESCE(motivo_cancelamento, ''))) >= 3)
);
CREATE UNIQUE INDEX compromissos_origem ON compromissos (empresa_id, tipo, origem_tipo, origem_id)
  WHERE origem_tipo IN ('pedido');
CREATE TRIGGER compromissos_alteracao BEFORE UPDATE ON compromissos
WHEN NOT (OLD.estado = 'pendente' AND NEW.estado IN ('concluido', 'cancelado') AND NEW.versao = OLD.versao + 1
  AND NEW.id = OLD.id AND NEW.empresa_id = OLD.empresa_id AND NEW.tipo = OLD.tipo
  AND NEW.origem_tipo = OLD.origem_tipo AND NEW.origem_id = OLD.origem_id AND NEW.responsavel = OLD.responsavel
  AND NEW.descricao = OLD.descricao AND NEW.prazo IS OLD.prazo AND NEW.proposta_id = OLD.proposta_id)
BEGIN
  SELECT RAISE(ABORT, 'COMPROMISSO_ALTERACAO_INVALIDA');
END;
CREATE TRIGGER compromissos_sem_delete BEFORE DELETE ON compromissos
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
