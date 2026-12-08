-- F06: alertas das rotinas recorrentes, gerados pelo Cron (mesmo molde de alertas_compromissos).
-- Idempotente: um alerta ABERTO por rotina + data + janela (índice único parcial; INSERT OR IGNORE).
-- Resolvidos ficam no histórico, imutáveis.
CREATE TABLE alertas_rotinas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  rotina_id TEXT NOT NULL,
  data_ocorrencia TEXT NOT NULL CHECK (data_ocorrencia GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  janela TEXT NOT NULL CHECK (janela IN ('lembrete', 'hoje', 'atrasada')),
  chave_base TEXT NOT NULL,
  chave_dedupe TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'aberto' CHECK (estado IN ('aberto', 'resolvido')),
  criado_em INTEGER NOT NULL,
  resolvido_em INTEGER,
  UNIQUE (empresa_id, chave_dedupe),
  FOREIGN KEY (rotina_id, empresa_id) REFERENCES rotinas (id, empresa_id)
);
CREATE UNIQUE INDEX alertas_rotinas_ativo ON alertas_rotinas (empresa_id, chave_base) WHERE estado = 'aberto';
CREATE TRIGGER alertas_rotinas_historico BEFORE UPDATE ON alertas_rotinas
WHEN NOT (OLD.estado = 'aberto' AND NEW.estado = 'resolvido' AND NEW.resolvido_em IS NOT NULL
  AND NEW.id = OLD.id AND NEW.empresa_id = OLD.empresa_id AND NEW.rotina_id = OLD.rotina_id
  AND NEW.data_ocorrencia = OLD.data_ocorrencia AND NEW.janela = OLD.janela
  AND NEW.chave_base = OLD.chave_base AND NEW.chave_dedupe = OLD.chave_dedupe)
BEGIN
  SELECT RAISE(ABORT, 'ALERTA_HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER alertas_rotinas_sem_delete BEFORE DELETE ON alertas_rotinas
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
