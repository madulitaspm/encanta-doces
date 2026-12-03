-- D10: configuração descritiva da empresa por domínio (identificação, horários, comunicação).
-- Aditiva. Só nasce/muda por proposta aprovada na Central (Planner). Nenhum campo financeiro: os
-- parâmetros financeiros continuam em `parametros_custo` (Q7). Nada é presumido: domínio sem registro
-- é "pendente", e campo ausente é "não informado" (nunca valor padrão inventado).
CREATE TABLE empresa_config (
  empresa_id TEXT NOT NULL,
  dominio TEXT NOT NULL CHECK (dominio IN ('identificacao', 'horarios', 'comunicacao')),
  dados TEXT NOT NULL CHECK (json_valid(dados)),
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  PRIMARY KEY (empresa_id, dominio)
);
CREATE TABLE empresa_config_historico (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  dominio TEXT NOT NULL,
  versao INTEGER NOT NULL,
  dados TEXT NOT NULL,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (empresa_id, dominio, versao)
);
CREATE TRIGGER empresa_config_historico_imutavel BEFORE UPDATE ON empresa_config_historico
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER empresa_config_historico_sem_exclusao BEFORE DELETE ON empresa_config_historico
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
