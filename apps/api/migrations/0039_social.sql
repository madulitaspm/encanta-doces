-- M01–M14 (desenvolvimento LOCAL): contas sociais SIMULADAS, publicações aprovadas na Central,
-- central unificada de mensagens, métricas coletadas e busca FTS5 no histórico de atendimento.
-- Migração aditiva. Nenhuma integração externa é ativada: `modo` só aceita 'simulado'.

CREATE TABLE social_contas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  plataforma TEXT NOT NULL CHECK (plataforma IN ('instagram', 'facebook', 'whatsapp')),
  nome TEXT NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 120),
  modo TEXT NOT NULL CHECK (modo = 'simulado'),
  ativa INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id)
);

-- Versão EXATA aprovada: legenda, mídia (hash), conta, plataforma e horário não mudam depois de gravados.
-- Mudar qualquer um exige nova proposta (nova linha). `tentativas_envio` nunca passa de 1: uma chamada de
-- publicação jamais é repetida; resultado incerto vai para reconciliação ou intervenção humana.
CREATE TABLE social_publicacoes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  conteudo_id TEXT NOT NULL,
  conteudo_versao INTEGER NOT NULL,
  conta_id TEXT NOT NULL,
  plataforma TEXT NOT NULL CHECK (plataforma IN ('instagram', 'facebook', 'whatsapp')),
  legenda TEXT NOT NULL CHECK (length(legenda) BETWEEN 1 AND 2200),
  material_id TEXT,
  material_sha256 TEXT CHECK (material_sha256 IS NULL OR length(material_sha256) = 64),
  agendada_para INTEGER NOT NULL,
  hash_aprovado TEXT NOT NULL CHECK (length(hash_aprovado) = 64),
  estado TEXT NOT NULL CHECK (estado IN ('agendada', 'publicando', 'publicada', 'incerta', 'requer_intervencao', 'falhou', 'cancelada', 'nao_publicada')),
  tentativas_envio INTEGER NOT NULL DEFAULT 0 CHECK (tentativas_envio BETWEEN 0 AND 1),
  id_externo TEXT,
  motivo TEXT CHECK (motivo IS NULL OR length(motivo) <= 500),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id)
);
CREATE INDEX social_publicacoes_devidas ON social_publicacoes (estado, agendada_para);
CREATE INDEX social_publicacoes_conteudo ON social_publicacoes (empresa_id, conteudo_id);
-- Prevenção de duplicidade: só uma publicação ativa por conteúdo e conta.
CREATE UNIQUE INDEX social_publicacoes_ativa ON social_publicacoes (empresa_id, conteudo_id, conta_id)
  WHERE estado IN ('agendada', 'publicando', 'incerta', 'requer_intervencao');
CREATE TRIGGER social_publicacoes_conteudo_imutavel
BEFORE UPDATE OF empresa_id, conteudo_id, conteudo_versao, conta_id, plataforma, legenda, material_id, material_sha256, agendada_para, hash_aprovado, proposta_id
ON social_publicacoes
BEGIN
  SELECT RAISE(ABORT, 'VERSAO_APROVADA_IMUTAVEL');
END;
CREATE TRIGGER social_publicacoes_sem_reenvio
BEFORE UPDATE OF tentativas_envio ON social_publicacoes
WHEN NEW.tentativas_envio < OLD.tentativas_envio
BEGIN
  SELECT RAISE(ABORT, 'ENVIO_NAO_REPETIDO');
END;
CREATE TRIGGER social_publicacoes_sem_exclusao BEFORE DELETE ON social_publicacoes
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- Central unificada: mensagens de Instagram, Facebook e WhatsApp numa só caixa. Deduplicação por id externo.
CREATE TABLE social_mensagens (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  conta_id TEXT NOT NULL,
  plataforma TEXT NOT NULL CHECK (plataforma IN ('instagram', 'facebook', 'whatsapp')),
  id_externo TEXT NOT NULL CHECK (length(id_externo) BETWEEN 1 AND 200),
  contato_externo TEXT NOT NULL CHECK (length(contato_externo) BETWEEN 1 AND 200),
  texto TEXT NOT NULL CHECK (length(texto) BETWEEN 1 AND 4000),
  recebida_em INTEGER NOT NULL,
  cliente_id TEXT,
  estado TEXT NOT NULL DEFAULT 'nova' CHECK (estado IN ('nova', 'lida', 'tratada')),
  criado_em INTEGER NOT NULL,
  UNIQUE (empresa_id, plataforma, id_externo)
);
CREATE INDEX social_mensagens_caixa ON social_mensagens (empresa_id, estado, recebida_em);
CREATE VIRTUAL TABLE social_mensagens_fts USING fts5(
  texto, content='social_mensagens', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2'
);
CREATE TRIGGER social_mensagens_indexar AFTER INSERT ON social_mensagens
BEGIN
  INSERT INTO social_mensagens_fts(rowid, texto) VALUES (NEW.rowid, NEW.texto);
END;

-- Métricas coletadas por adaptador. `origem` separa dado simulado de dado real: totais ignoram 'simulado'.
CREATE TABLE social_metricas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  publicacao_id TEXT NOT NULL,
  coletada_em INTEGER NOT NULL,
  origem TEXT NOT NULL CHECK (origem IN ('simulado', 'api')),
  alcance INTEGER CHECK (alcance IS NULL OR alcance >= 0),
  curtidas INTEGER CHECK (curtidas IS NULL OR curtidas >= 0),
  comentarios INTEGER CHECK (comentarios IS NULL OR comentarios >= 0),
  compartilhamentos INTEGER CHECK (compartilhamentos IS NULL OR compartilhamentos >= 0)
);
CREATE INDEX social_metricas_pub ON social_metricas (empresa_id, publicacao_id, coletada_em);

-- D06: busca FTS5 no histórico de atendimento (mesmo padrão da memória dos Guardiões).
CREATE VIRTUAL TABLE atendimentos_fts USING fts5(
  observacoes, content='atendimentos', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2'
);
CREATE TRIGGER atendimentos_indexar AFTER INSERT ON atendimentos
BEGIN
  INSERT INTO atendimentos_fts(rowid, observacoes) VALUES (NEW.rowid, NEW.observacoes);
END;
CREATE TRIGGER atendimentos_reindexar AFTER UPDATE OF observacoes ON atendimentos
BEGIN
  INSERT INTO atendimentos_fts(atendimentos_fts, rowid, observacoes) VALUES ('delete', OLD.rowid, OLD.observacoes);
  INSERT INTO atendimentos_fts(rowid, observacoes) VALUES (NEW.rowid, NEW.observacoes);
END;
INSERT INTO atendimentos_fts(atendimentos_fts) VALUES ('rebuild');
