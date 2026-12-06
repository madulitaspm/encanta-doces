-- M10 (automação comercial LOCAL): sugestões geradas por regras determinísticas pelo Cron/fila.
-- Uma sugestão nunca publica, envia ou grava dado empresarial: só aponta algo para a proprietária.
CREATE TABLE social_sugestoes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('mensagem_sem_resposta', 'conteudo_sem_agenda', 'recompra_em_atraso', 'resultado_incerto')),
  item_id TEXT NOT NULL,
  janela TEXT NOT NULL,
  detalhes TEXT NOT NULL DEFAULT '{}',
  estado TEXT NOT NULL DEFAULT 'aberta' CHECK (estado IN ('aberta', 'resolvida')),
  criado_em INTEGER NOT NULL,
  resolvido_em INTEGER,
  UNIQUE (empresa_id, tipo, item_id, janela)
);
CREATE INDEX social_sugestoes_abertas ON social_sugestoes (empresa_id, estado, tipo);
