-- Fase 03E / controles C5 e C6. MIGRAÇÃO ADITIVA: só cria tabelas novas; nenhum registro existente
-- é alterado, e a trilha de auditoria (tabela `auditoria`) não é tocada.
-- Dados 100% fictícios; aplicada apenas em D1 LOCAL.

-- C5: conversas e mensagens por AUTORIA. A conversa pertence a quem a criou; nada é lido por outra
-- pessoa (404 uniforme na API). Mensagens são imutáveis.
CREATE TABLE conversas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  sala TEXT NOT NULL CHECK (sala IN ('precificacao', 'financeiro', 'producao', 'atendimento', 'conteudo', 'vendas', 'planner')),
  autor_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  FOREIGN KEY (autor_id, empresa_id) REFERENCES usuarios (id, empresa_id)
);
CREATE INDEX conversas_autor ON conversas (empresa_id, autor_id, criado_em);

CREATE TABLE mensagens (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  conversa_id TEXT NOT NULL,
  autor_id TEXT NOT NULL,
  conteudo TEXT NOT NULL CHECK (length(conteudo) BETWEEN 1 AND 4000),
  entrada_id TEXT,
  chave_idempotencia TEXT,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (empresa_id, conversa_id, chave_idempotencia),
  FOREIGN KEY (conversa_id, empresa_id) REFERENCES conversas (id, empresa_id),
  FOREIGN KEY (autor_id, empresa_id) REFERENCES usuarios (id, empresa_id),
  FOREIGN KEY (entrada_id, empresa_id) REFERENCES entradas (id, empresa_id)
);
CREATE INDEX mensagens_conversa ON mensagens (empresa_id, conversa_id, criado_em);

CREATE TRIGGER mensagens_sem_update BEFORE UPDATE ON mensagens
BEGIN
  SELECT RAISE(ABORT, 'MENSAGEM_IMUTAVEL');
END;
CREATE TRIGGER mensagens_sem_delete BEFORE DELETE ON mensagens
BEGIN
  SELECT RAISE(ABORT, 'MENSAGEM_IMUTAVEL');
END;
CREATE TRIGGER conversas_sem_update BEFORE UPDATE ON conversas
BEGIN
  SELECT RAISE(ABORT, 'CONVERSA_IMUTAVEL');
END;
CREATE TRIGGER conversas_sem_delete BEFORE DELETE ON conversas
BEGIN
  SELECT RAISE(ABORT, 'CONVERSA_IMUTAVEL');
END;

-- C6: trilha de AUDITORIA DE LEITURA (D6/N3). Gravada ANTES de devolver o conteúdo de terceiros;
-- imutável. Não guarda o conteúdo lido, só quem leu o quê, de quem e quando.
CREATE TABLE auditoria_leituras (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas (id),
  leitor_id TEXT NOT NULL,
  alvo_tipo TEXT NOT NULL CHECK (alvo_tipo IN ('conversa', 'entrada')),
  alvo_id TEXT NOT NULL,
  autor_id TEXT NOT NULL,
  ocorrido_em INTEGER NOT NULL,
  FOREIGN KEY (leitor_id, empresa_id) REFERENCES usuarios (id, empresa_id),
  FOREIGN KEY (autor_id, empresa_id) REFERENCES usuarios (id, empresa_id)
);
CREATE INDEX auditoria_leituras_alvo ON auditoria_leituras (empresa_id, alvo_tipo, alvo_id);
CREATE INDEX auditoria_leituras_tempo ON auditoria_leituras (empresa_id, ocorrido_em);

CREATE TRIGGER auditoria_leituras_sem_update BEFORE UPDATE ON auditoria_leituras
BEGIN
  SELECT RAISE(ABORT, 'AUDITORIA_IMUTAVEL');
END;
CREATE TRIGGER auditoria_leituras_sem_delete BEFORE DELETE ON auditoria_leituras
BEGIN
  SELECT RAISE(ABORT, 'AUDITORIA_IMUTAVEL');
END;
