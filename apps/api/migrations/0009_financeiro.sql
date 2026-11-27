-- Fase 02C-2 (Auditoria 011; B1): financeiro SOMENTE empresarial. Contas, saldo inicial
-- versionado com fronteira, movimentos de caixa imutáveis, alocações (conciliação) com fatos
-- compensatórios. Migração ADITIVA. Centavos inteiros. Nada de movimentação bancária real.

-- ---------- efeito de cada tipo de movimento no caixa e no resultado (paridade com o domínio) ----------
CREATE TABLE _efeito_financeiro (
  tipo TEXT PRIMARY KEY,
  sinal INTEGER NOT NULL CHECK (sinal IN (-1, 1)),
  afeta_resultado INTEGER NOT NULL CHECK (afeta_resultado IN (0, 1)),
  natureza_alocavel TEXT CHECK (natureza_alocavel IS NULL OR natureza_alocavel IN ('receber', 'pagar')),
  contraparte_proprietaria INTEGER NOT NULL CHECK (contraparte_proprietaria IN (0, 1))
);
INSERT INTO _efeito_financeiro (tipo, sinal, afeta_resultado, natureza_alocavel, contraparte_proprietaria) VALUES
  ('recebimento', 1, 1, 'receber', 0),
  ('pagamento', -1, 1, 'pagar', 0),
  ('aporte', 1, 0, NULL, 1),
  ('retirada', -1, 0, NULL, 1),
  ('transferencia_saida', -1, 0, NULL, 0),
  ('transferencia_entrada', 1, 0, NULL, 0),
  ('taxa', -1, 1, NULL, 0),
  ('reembolso', -1, 0, NULL, 0);
CREATE TRIGGER _efeito_financeiro_imutavel_upd BEFORE UPDATE ON _efeito_financeiro
BEGIN
  SELECT RAISE(ABORT, 'TABELA_DE_REGRAS_IMUTAVEL');
END;
CREATE TRIGGER _efeito_financeiro_imutavel_del BEFORE DELETE ON _efeito_financeiro
BEGIN
  SELECT RAISE(ABORT, 'TABELA_DE_REGRAS_IMUTAVEL');
END;
CREATE TRIGGER _efeito_financeiro_imutavel_ins BEFORE INSERT ON _efeito_financeiro
WHEN (SELECT COUNT(*) FROM _efeito_financeiro) >= 8
BEGIN
  SELECT RAISE(ABORT, 'TABELA_DE_REGRAS_IMUTAVEL');
END;

-- ---------- contas EMPRESARIAIS (B1: nenhuma conta ou despesa pessoal) ----------
CREATE TABLE contas_financeiras (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  nome TEXT NOT NULL,
  nome_normalizado TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('caixa_fisico', 'conta_pagamento', 'conta_bancaria')),
  natureza TEXT NOT NULL DEFAULT 'empresarial' CHECK (natureza = 'empresarial'),
  ativa INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (empresa_id, nome_normalizado)
);
CREATE TRIGGER contas_financeiras_imutaveis BEFORE UPDATE ON contas_financeiras
WHEN NOT (NEW.ativa <> OLD.ativa AND NEW.id = OLD.id AND NEW.empresa_id = OLD.empresa_id AND NEW.nome = OLD.nome
  AND NEW.tipo = OLD.tipo AND NEW.natureza = OLD.natureza)
BEGIN
  SELECT RAISE(ABORT, 'CONTA_ALTERACAO_INVALIDA');
END;
CREATE TRIGGER contas_financeiras_sem_delete BEFORE DELETE ON contas_financeiras
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- saldo inicial confirmado, VERSIONADO, com fronteira explícita ----------
-- Fronteira: fim do dia local `data_referencia`. O saldo da conta soma SOMENTE movimentos com
-- data_caixa > data_referencia (os anteriores já estão incluídos no saldo informado).
CREATE TABLE saldos_iniciais (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  conta_id TEXT NOT NULL,
  numero INTEGER NOT NULL CHECK (numero >= 1),
  data_referencia TEXT NOT NULL CHECK (data_referencia GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  valor_centavos INTEGER NOT NULL,
  evidencia TEXT NOT NULL CHECK (length(trim(evidencia)) >= 3),
  vigente INTEGER NOT NULL CHECK (vigente IN (0, 1)),
  substitui_id TEXT,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (conta_id, numero),
  FOREIGN KEY (conta_id, empresa_id) REFERENCES contas_financeiras (id, empresa_id),
  FOREIGN KEY (substitui_id, empresa_id) REFERENCES saldos_iniciais (id, empresa_id)
);
CREATE UNIQUE INDEX saldos_iniciais_vigente ON saldos_iniciais (empresa_id, conta_id) WHERE vigente = 1;
CREATE TRIGGER saldos_iniciais_alteracao BEFORE UPDATE ON saldos_iniciais
WHEN NOT (OLD.vigente = 1 AND NEW.vigente = 0 AND NEW.id = OLD.id AND NEW.empresa_id = OLD.empresa_id
  AND NEW.conta_id = OLD.conta_id AND NEW.numero = OLD.numero AND NEW.data_referencia = OLD.data_referencia
  AND NEW.valor_centavos = OLD.valor_centavos AND NEW.evidencia = OLD.evidencia AND NEW.substitui_id IS OLD.substitui_id)
BEGIN
  SELECT RAISE(ABORT, 'SALDO_INICIAL_IMUTAVEL');
END;
CREATE TRIGGER saldos_iniciais_sem_delete BEFORE DELETE ON saldos_iniciais
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- movimentos de caixa (fatos confirmados, imutáveis) ----------
CREATE TABLE movimentos_financeiros (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  conta_id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('recebimento', 'pagamento', 'aporte', 'retirada', 'transferencia_saida', 'transferencia_entrada', 'taxa', 'reembolso', 'estorno')),
  data_caixa TEXT NOT NULL CHECK (data_caixa GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  valor_centavos INTEGER NOT NULL CHECK (valor_centavos > 0),
  delta_centavos INTEGER NOT NULL,
  meio TEXT,
  identificador_externo TEXT,
  contraparte TEXT CHECK (contraparte IS NULL OR contraparte IN ('proprietaria', 'cliente', 'fornecedor', 'terceiro')),
  descricao TEXT,
  transferencia_par_id TEXT,
  referencia_movimento_id TEXT,
  estorno_de TEXT UNIQUE,
  evidencia TEXT NOT NULL CHECK (length(trim(evidencia)) >= 3),
  entrada_id TEXT,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (conta_id, empresa_id) REFERENCES contas_financeiras (id, empresa_id),
  FOREIGN KEY (estorno_de, empresa_id) REFERENCES movimentos_financeiros (id, empresa_id),
  FOREIGN KEY (referencia_movimento_id, empresa_id) REFERENCES movimentos_financeiros (id, empresa_id),
  CHECK ((tipo = 'estorno') = (estorno_de IS NOT NULL))
);
-- Identidade FORTE: identificador externo normalizado por empresa e conta (sem UNIQUE sobre coincidência fraca).
CREATE UNIQUE INDEX movimentos_financeiros_identificador ON movimentos_financeiros (empresa_id, conta_id, identificador_externo)
  WHERE identificador_externo IS NOT NULL AND tipo <> 'estorno';
CREATE INDEX movimentos_financeiros_fracos ON movimentos_financeiros (empresa_id, conta_id, data_caixa, valor_centavos);

CREATE TRIGGER movimentos_financeiros_coerencia BEFORE INSERT ON movimentos_financeiros
WHEN (NEW.tipo <> 'estorno' AND NEW.delta_centavos <> (SELECT sinal FROM _efeito_financeiro WHERE tipo = NEW.tipo) * NEW.valor_centavos)
  OR (NEW.tipo <> 'estorno' AND (SELECT contraparte_proprietaria FROM _efeito_financeiro WHERE tipo = NEW.tipo) = 1
      AND NEW.contraparte IS NOT 'proprietaria')
  OR (NEW.tipo IN ('recebimento', 'pagamento', 'taxa', 'reembolso') AND NEW.contraparte IS 'proprietaria')
  -- Estorno: mesma conta, mesmo valor, delta oposto ao original.
  OR (NEW.tipo = 'estorno' AND NOT EXISTS (
        SELECT 1 FROM movimentos_financeiros o WHERE o.id = NEW.estorno_de AND o.empresa_id = NEW.empresa_id
          AND o.tipo <> 'estorno' AND o.conta_id = NEW.conta_id AND o.valor_centavos = NEW.valor_centavos
          AND o.delta_centavos = -NEW.delta_centavos))
  -- Conta empresarial ativa.
  OR NOT EXISTS (SELECT 1 FROM contas_financeiras c WHERE c.id = NEW.conta_id AND c.empresa_id = NEW.empresa_id AND c.ativa = 1)
BEGIN
  SELECT RAISE(ABORT, 'MOVIMENTO_FINANCEIRO_INCOERENTE');
END;
-- Transferência: o par (já inserido no mesmo lote) é da mesma empresa, de OUTRA conta, mesmo valor e tipo oposto.
CREATE TRIGGER movimentos_financeiros_transferencia BEFORE INSERT ON movimentos_financeiros
WHEN NEW.tipo = 'transferencia_entrada' AND NOT EXISTS (
  SELECT 1 FROM movimentos_financeiros s WHERE s.id = NEW.transferencia_par_id AND s.empresa_id = NEW.empresa_id
    AND s.tipo = 'transferencia_saida' AND s.conta_id <> NEW.conta_id AND s.valor_centavos = NEW.valor_centavos
    AND s.data_caixa = NEW.data_caixa AND s.transferencia_par_id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'TRANSFERENCIA_INCOERENTE');
END;
CREATE TRIGGER movimentos_financeiros_imutaveis BEFORE UPDATE ON movimentos_financeiros
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER movimentos_financeiros_sem_delete BEFORE DELETE ON movimentos_financeiros
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- alocações (conciliação): fatos positivos e estornos compensatórios ----------
CREATE TABLE alocacoes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  movimento_id TEXT NOT NULL,
  parcela_id TEXT NOT NULL,
  valor_centavos INTEGER NOT NULL CHECK (valor_centavos <> 0),
  estorno_de TEXT UNIQUE,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (movimento_id, empresa_id) REFERENCES movimentos_financeiros (id, empresa_id),
  FOREIGN KEY (parcela_id, empresa_id) REFERENCES parcelas (id, empresa_id),
  FOREIGN KEY (estorno_de, empresa_id) REFERENCES alocacoes (id, empresa_id),
  CHECK ((valor_centavos < 0) = (estorno_de IS NOT NULL))
);
CREATE INDEX alocacoes_parcela ON alocacoes (empresa_id, parcela_id);
CREATE INDEX alocacoes_movimento ON alocacoes (empresa_id, movimento_id);

-- Alocação positiva: natureza compatível, título aberto, movimento não estornado e limites líquidos.
CREATE TRIGGER alocacoes_limites BEFORE INSERT ON alocacoes
WHEN NEW.valor_centavos > 0 AND (
  NOT EXISTS (
    SELECT 1 FROM movimentos_financeiros mv JOIN _efeito_financeiro ef ON ef.tipo = mv.tipo
      JOIN parcelas pa ON pa.id = NEW.parcela_id AND pa.empresa_id = NEW.empresa_id
      JOIN titulos t ON t.id = pa.titulo_id AND t.empresa_id = pa.empresa_id
     WHERE mv.id = NEW.movimento_id AND mv.empresa_id = NEW.empresa_id
       AND ef.natureza_alocavel = t.natureza AND t.estado = 'aberto')
  OR EXISTS (SELECT 1 FROM movimentos_financeiros e WHERE e.estorno_de = NEW.movimento_id AND e.empresa_id = NEW.empresa_id)
  OR (SELECT COALESCE(SUM(valor_centavos), 0) FROM alocacoes WHERE movimento_id = NEW.movimento_id AND empresa_id = NEW.empresa_id)
     + NEW.valor_centavos > (SELECT valor_centavos FROM movimentos_financeiros WHERE id = NEW.movimento_id AND empresa_id = NEW.empresa_id)
  OR (SELECT COALESCE(SUM(valor_centavos), 0) FROM alocacoes WHERE parcela_id = NEW.parcela_id AND empresa_id = NEW.empresa_id)
     + NEW.valor_centavos >
     (SELECT valor_centavos FROM parcelas WHERE id = NEW.parcela_id AND empresa_id = NEW.empresa_id)
     + (SELECT COALESCE(SUM(valor_centavos), 0) FROM parcela_ajustes WHERE parcela_id = NEW.parcela_id AND empresa_id = NEW.empresa_id))
BEGIN
  SELECT RAISE(ABORT, 'ALOCACAO_INVALIDA');
END;
-- Estorno de alocação: compensa exatamente a original (mesmo movimento e parcela), uma única vez.
CREATE TRIGGER alocacoes_estorno BEFORE INSERT ON alocacoes
WHEN NEW.valor_centavos < 0 AND NOT EXISTS (
  SELECT 1 FROM alocacoes o WHERE o.id = NEW.estorno_de AND o.empresa_id = NEW.empresa_id AND o.valor_centavos > 0
    AND o.movimento_id = NEW.movimento_id AND o.parcela_id = NEW.parcela_id AND o.valor_centavos = -NEW.valor_centavos)
BEGIN
  SELECT RAISE(ABORT, 'ESTORNO_ALOCACAO_INVALIDO');
END;
CREATE TRIGGER alocacoes_imutaveis BEFORE UPDATE ON alocacoes
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER alocacoes_sem_delete BEFORE DELETE ON alocacoes
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
