-- D03: biblioteca de materiais (CATÁLOGO). Aditiva. Guarda só METADADOS e a indicação de onde está o
-- arquivo original: o sistema não armazena, converte nem altera arquivos. A integridade do original
-- é protegida pelo hash SHA-256 informado (obrigatório para ativo aprovado). "Referência" e "ativo
-- aprovado" são naturezas distintas; nada vira ativo aprovado sem decisão da proprietária na Central.
-- Sem materiais de exemplo: nenhum ativo oficial é inventado.

CREATE TABLE materiais (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  categoria TEXT NOT NULL CHECK (categoria IN ('logotipo', 'fotografia', 'arte', 'identidade_visual', 'referencia', 'briefing', 'material_campanha', 'mascote')),
  natureza TEXT NOT NULL CHECK (natureza IN ('referencia', 'aprovado')),
  nome TEXT NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 200),
  descricao TEXT CHECK (descricao IS NULL OR length(descricao) <= 1000),
  etiquetas TEXT CHECK (etiquetas IS NULL OR length(etiquetas) <= 300),
  formato_arquivo TEXT CHECK (formato_arquivo IS NULL OR length(formato_arquivo) <= 20),
  localizacao TEXT CHECK (localizacao IS NULL OR length(trim(localizacao)) BETWEEN 1 AND 500),
  sha256 TEXT CHECK (sha256 IS NULL OR (length(sha256) = 64 AND sha256 NOT GLOB '*[^0-9a-f]*')),
  status TEXT NOT NULL CHECK (status IN ('ativo', 'arquivado')),
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  -- ativo aprovado identifica o original exato: onde está e qual é o seu hash
  CHECK (natureza = 'referencia' OR (localizacao IS NOT NULL AND sha256 IS NOT NULL))
);
CREATE INDEX materiais_busca ON materiais (empresa_id, categoria, natureza);

-- Histórico imutável de cada versão (inclusive troca de hash/localização).
CREATE TABLE materiais_historico (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  material_id TEXT NOT NULL,
  versao INTEGER NOT NULL,
  dados TEXT NOT NULL,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (empresa_id, material_id, versao)
);
CREATE TRIGGER materiais_historico_imutavel BEFORE UPDATE ON materiais_historico
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER materiais_historico_sem_exclusao BEFORE DELETE ON materiais_historico
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- Vínculo material ↔ conteúdo/campanha (muitos para muitos). Desvincular remove só o vínculo.
CREATE TABLE conteudo_materiais (
  empresa_id TEXT NOT NULL,
  conteudo_id TEXT NOT NULL,
  material_id TEXT NOT NULL,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  PRIMARY KEY (empresa_id, conteudo_id, material_id),
  FOREIGN KEY (conteudo_id, empresa_id) REFERENCES conteudos (id, empresa_id),
  FOREIGN KEY (material_id, empresa_id) REFERENCES materiais (id, empresa_id)
);
