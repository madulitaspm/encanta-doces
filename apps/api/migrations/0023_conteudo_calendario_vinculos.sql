-- D02 (calendário editorial: Ideia, Rascunho, Revisão, Aprovado, Programado, Publicado), D01 (vínculo com produto) e
-- D09 (vínculo de campanha com meta). Reconstrói `conteudos` preservando todos os registros: estados antigos são
-- convertidos de forma segura (planejado/em_producao -> rascunho; aguardando_aprovacao -> revisao;
-- publicado_manualmente -> publicado). `cancelado` é mantido para não perder histórico. O histórico imutável
-- (registro_historico) NÃO é alterado: versões antigas continuam com o estado que tinham.
-- Nada é publicado: "programado" e "publicado" são apenas registros manuais da proprietária.

ALTER TABLE conteudos RENAME TO conteudos_antigo;
DROP INDEX conteudos_data;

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
  status TEXT NOT NULL CHECK (status IN ('ideia', 'rascunho', 'revisao', 'aprovado', 'programado', 'publicado', 'cancelado')),
  campanha_id TEXT,
  produto_id TEXT,
  meta_id TEXT,
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id)
);

INSERT INTO conteudos (id, empresa_id, categoria, titulo, plataforma, formato, data_prevista, legenda, objetivo, status, campanha_id, produto_id, meta_id, versao, proposta_id, criado_em, atualizado_em)
SELECT id, empresa_id, categoria, titulo, plataforma, formato, data_prevista, legenda, objetivo,
       CASE status
         WHEN 'planejado' THEN 'rascunho'
         WHEN 'em_producao' THEN 'rascunho'
         WHEN 'aguardando_aprovacao' THEN 'revisao'
         WHEN 'publicado_manualmente' THEN 'publicado'
         ELSE status
       END,
       campanha_id, NULL, NULL, versao, proposta_id, criado_em, atualizado_em
  FROM conteudos_antigo;

DROP TABLE conteudos_antigo;
CREATE INDEX conteudos_data ON conteudos (empresa_id, data_prevista);
CREATE INDEX conteudos_produto ON conteudos (empresa_id, produto_id);
CREATE INDEX conteudos_meta ON conteudos (empresa_id, meta_id);
