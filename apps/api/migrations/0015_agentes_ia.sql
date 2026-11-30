-- Integração de IA generativa dos Guardiões. MIGRAÇÃO ADITIVA: só tabelas novas (e gatilhos delas).
-- Nada aqui altera dados existentes. Dados de teste são fictícios; nenhum dado real é gravado pelo GitHub.

-- Resposta de um guardião a uma mensagem da conversa (uma por mensagem). Muda UMA vez: pendente → final.
CREATE TABLE agente_respostas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  conversa_id TEXT NOT NULL,
  mensagem_id TEXT NOT NULL,
  usuario_id TEXT NOT NULL,
  guardiao TEXT NOT NULL CHECK (guardiao IN ('precificacao', 'financeiro', 'producao', 'atendimento', 'conteudo', 'vendas', 'planner')),
  estado TEXT NOT NULL CHECK (estado IN ('pendente', 'respondida', 'esclarecimento', 'indisponivel', 'falhou')),
  texto TEXT,
  fontes TEXT NOT NULL DEFAULT '[]',
  modelo TEXT,
  erro TEXT,
  tokens_entrada INTEGER NOT NULL DEFAULT 0,
  tokens_saida INTEGER NOT NULL DEFAULT 0,
  neurons_estimados INTEGER NOT NULL DEFAULT 0,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  UNIQUE (empresa_id, mensagem_id),
  UNIQUE (id, empresa_id),
  FOREIGN KEY (conversa_id, empresa_id) REFERENCES conversas (id, empresa_id)
);
CREATE INDEX agente_respostas_conversa ON agente_respostas (empresa_id, conversa_id, criado_em);

CREATE TRIGGER agente_respostas_so_pendente_muda BEFORE UPDATE ON agente_respostas
WHEN OLD.estado <> 'pendente'
BEGIN
  SELECT RAISE(ABORT, 'RESPOSTA_IMUTAVEL');
END;
CREATE TRIGGER agente_respostas_sem_delete BEFORE DELETE ON agente_respostas
BEGIN
  SELECT RAISE(ABORT, 'RESPOSTA_IMUTAVEL');
END;

-- Rastro VERIFICÁVEL do que o guardião fez (consultas, cálculos, propostas, consultas a outros
-- guardiões, memória, recusas). Só resumos: nunca o raciocínio interno do modelo. Imutável.
CREATE TABLE agente_chamadas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  resposta_id TEXT NOT NULL,
  ordem INTEGER NOT NULL,
  guardiao TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('ferramenta', 'guardiao', 'proposta', 'memoria', 'pesquisa', 'modelo')),
  nome TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('ok', 'negada', 'erro', 'limite', 'indisponivel')),
  argumentos TEXT,
  resumo TEXT,
  entrada_id TEXT,
  criado_em INTEGER NOT NULL,
  FOREIGN KEY (resposta_id, empresa_id) REFERENCES agente_respostas (id, empresa_id)
);
CREATE INDEX agente_chamadas_resposta ON agente_chamadas (empresa_id, resposta_id, ordem);
CREATE TRIGGER agente_chamadas_imutaveis BEFORE UPDATE ON agente_chamadas
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER agente_chamadas_sem_delete BEFORE DELETE ON agente_chamadas
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- Memória persistente de cada guardião, POR PESSOA: notas curtas que o guardião grava (com o
-- que a pessoa pediu para lembrar) e recupera nas conversas seguintes. Nunca atravessa pessoas.
CREATE TABLE agente_memorias (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  usuario_id TEXT NOT NULL,
  guardiao TEXT NOT NULL,
  conteudo TEXT NOT NULL CHECK (length(conteudo) BETWEEN 3 AND 500),
  resposta_id TEXT,
  criado_em INTEGER NOT NULL
);
CREATE INDEX agente_memorias_busca ON agente_memorias (empresa_id, usuario_id, guardiao, criado_em);

-- Consumo diário (chamadas, tokens, neurons estimados) por empresa: base do bloqueio preventivo
-- de custo zero. O limite diário vem da configuração; sem limite configurado, nenhuma chamada.
CREATE TABLE agente_consumo (
  empresa_id TEXT NOT NULL,
  dia TEXT NOT NULL,
  chamadas INTEGER NOT NULL DEFAULT 0,
  tokens_entrada INTEGER NOT NULL DEFAULT 0,
  tokens_saida INTEGER NOT NULL DEFAULT 0,
  neurons_reservados INTEGER NOT NULL DEFAULT 0,
  neurons_estimados INTEGER NOT NULL DEFAULT 0,
  atualizado_em INTEGER NOT NULL,
  PRIMARY KEY (empresa_id, dia)
);
