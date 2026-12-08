-- F06: rotinas recorrentes (tarefas e lembretes). Aditiva. NENHUM valor de negócio é presumido:
-- frequência, intervalo, dias, início e fim vêm sempre da proprietária, pela Central.
CREATE TABLE rotinas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('tarefa', 'lembrete')),
  titulo TEXT NOT NULL CHECK (length(trim(titulo)) BETWEEN 3 AND 200),
  descricao TEXT CHECK (descricao IS NULL OR length(descricao) <= 500),
  responsavel TEXT NOT NULL CHECK (responsavel IN ('precificacao', 'financeiro', 'producao', 'atendimento', 'conteudo', 'vendas', 'planner')),
  frequencia TEXT NOT NULL CHECK (frequencia IN ('diaria', 'semanal', 'mensal', 'personalizada')),
  -- a cada N dias (diária/personalizada), semanas (semanal) ou meses (mensal)
  intervalo INTEGER NOT NULL CHECK (intervalo BETWEEN 1 AND 365),
  dias_semana TEXT CHECK (dias_semana IS NULL OR dias_semana GLOB '[0-6]*'),
  dia_do_mes INTEGER CHECK (dia_do_mes IS NULL OR dia_do_mes BETWEEN 1 AND 31),
  inicio TEXT NOT NULL CHECK (inicio GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  fim TEXT CHECK (fim IS NULL OR (fim GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]' AND fim >= inicio)),
  antecedencia_dias INTEGER CHECK (antecedencia_dias IS NULL OR antecedencia_dias BETWEEN 0 AND 30),
  estado TEXT NOT NULL CHECK (estado IN ('ativa', 'pausada', 'encerrada')),
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  CHECK (frequencia <> 'semanal' OR dias_semana IS NOT NULL),
  CHECK (frequencia <> 'mensal' OR dia_do_mes IS NOT NULL),
  CHECK (tipo = 'lembrete' OR antecedencia_dias IS NULL)
);
CREATE INDEX rotinas_busca ON rotinas (empresa_id, estado);
-- Só o estado muda (com versão +1); definição e histórico ficam intactos.
CREATE TRIGGER rotinas_alteracao BEFORE UPDATE ON rotinas
WHEN NOT (NEW.versao = OLD.versao + 1 AND NEW.id = OLD.id AND NEW.empresa_id = OLD.empresa_id
  AND NEW.tipo = OLD.tipo AND NEW.titulo = OLD.titulo AND NEW.frequencia = OLD.frequencia
  AND NEW.intervalo = OLD.intervalo AND NEW.dias_semana IS OLD.dias_semana AND NEW.dia_do_mes IS OLD.dia_do_mes
  AND NEW.inicio = OLD.inicio AND NEW.fim IS OLD.fim AND OLD.estado <> 'encerrada')
BEGIN
  SELECT RAISE(ABORT, 'ROTINA_ALTERACAO_INVALIDA');
END;
CREATE TRIGGER rotinas_sem_exclusao BEFORE DELETE ON rotinas
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- Cada ocorrência concluída (com evidência) ou dispensada (com motivo) fica registrada, imutável.
CREATE TABLE rotinas_ocorrencias (
  empresa_id TEXT NOT NULL,
  rotina_id TEXT NOT NULL,
  data TEXT NOT NULL CHECK (data GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  estado TEXT NOT NULL CHECK (estado IN ('concluida', 'dispensada')),
  evidencia TEXT CHECK (evidencia IS NULL OR length(trim(evidencia)) >= 3),
  motivo TEXT CHECK (motivo IS NULL OR length(trim(motivo)) >= 3),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  PRIMARY KEY (empresa_id, rotina_id, data),
  FOREIGN KEY (rotina_id, empresa_id) REFERENCES rotinas (id, empresa_id),
  CHECK (estado <> 'concluida' OR evidencia IS NOT NULL),
  CHECK (estado <> 'dispensada' OR motivo IS NOT NULL)
);
CREATE TRIGGER rotinas_ocorrencias_imutaveis BEFORE UPDATE ON rotinas_ocorrencias
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER rotinas_ocorrencias_sem_exclusao BEFORE DELETE ON rotinas_ocorrencias
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
