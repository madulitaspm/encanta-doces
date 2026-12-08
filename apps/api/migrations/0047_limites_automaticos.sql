-- Limites das sugestões automáticas. ADITIVA. Sem linha = regra INATIVA (nenhum valor padrão de
-- negócio é presumido). Só nasce/muda/some por proposta aprovada na Central.
CREATE TABLE limites_automaticos (
  empresa_id TEXT NOT NULL,
  chave TEXT NOT NULL CHECK (chave IN ('mensagem_sem_resposta_horas', 'conteudo_sem_agenda_dias')),
  valor INTEGER NOT NULL CHECK (valor >= 1 AND valor <= 720),
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT NOT NULL,
  atualizado_em INTEGER NOT NULL,
  PRIMARY KEY (empresa_id, chave)
);
