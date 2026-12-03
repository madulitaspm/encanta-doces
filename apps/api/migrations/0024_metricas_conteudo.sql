-- D04: métricas MANUAIS de conteúdo e campanha. Aditiva. Só nasce por proposta aprovada na Central.
-- Nenhuma métrica é inventada nem importada: cada valor é informado pela proprietária com evidência.
-- Valor desconhecido fica NULL (nunca zero). Conversões só existem com evidência própria de atribuição.
-- Registros são imutáveis; correção = novo registro que "substitui" o anterior (o anterior permanece).

CREATE TABLE metricas_conteudo (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  conteudo_id TEXT NOT NULL,
  plataforma TEXT NOT NULL CHECK (length(trim(plataforma)) BETWEEN 1 AND 60),
  periodo_inicio TEXT NOT NULL CHECK (periodo_inicio GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  periodo_fim TEXT NOT NULL CHECK (periodo_fim GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]' AND periodo_fim >= periodo_inicio),
  alcance INTEGER CHECK (alcance IS NULL OR alcance >= 0),
  visualizacoes INTEGER CHECK (visualizacoes IS NULL OR visualizacoes >= 0),
  curtidas INTEGER CHECK (curtidas IS NULL OR curtidas >= 0),
  comentarios INTEGER CHECK (comentarios IS NULL OR comentarios >= 0),
  compartilhamentos INTEGER CHECK (compartilhamentos IS NULL OR compartilhamentos >= 0),
  conversoes INTEGER CHECK (conversoes IS NULL OR conversoes >= 0),
  evidencia TEXT NOT NULL CHECK (length(trim(evidencia)) >= 3),
  evidencia_conversoes TEXT CHECK (evidencia_conversoes IS NULL OR length(trim(evidencia_conversoes)) >= 3),
  substitui_id TEXT,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (conteudo_id, empresa_id) REFERENCES conteudos (id, empresa_id),
  CHECK (conversoes IS NULL OR evidencia_conversoes IS NOT NULL),
  CHECK (alcance IS NOT NULL OR visualizacoes IS NOT NULL OR curtidas IS NOT NULL OR comentarios IS NOT NULL OR compartilhamentos IS NOT NULL OR conversoes IS NOT NULL)
);
CREATE INDEX metricas_conteudo_idx ON metricas_conteudo (empresa_id, conteudo_id, periodo_inicio);
CREATE UNIQUE INDEX metricas_conteudo_substituicao ON metricas_conteudo (empresa_id, substitui_id) WHERE substitui_id IS NOT NULL;
CREATE TRIGGER metricas_conteudo_imutavel BEFORE UPDATE ON metricas_conteudo
BEGIN
  SELECT RAISE(ABORT, 'METRICA_IMUTAVEL');
END;
CREATE TRIGGER metricas_conteudo_sem_exclusao BEFORE DELETE ON metricas_conteudo
BEGIN
  SELECT RAISE(ABORT, 'METRICA_IMUTAVEL');
END;
