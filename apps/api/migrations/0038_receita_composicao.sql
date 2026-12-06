-- D15.1: receitas compostas (preparo-base reutilizado em outras receitas).
-- Aditiva. A composição é versionada e imutável; troca = nova composição vigente (a anterior fica
-- como histórico). O custo vem da ficha técnica mais recente da sub-receita (nunca zero).
CREATE TABLE receita_composicoes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  receita_id TEXT NOT NULL,
  numero INTEGER NOT NULL CHECK (numero >= 1),
  status TEXT NOT NULL CHECK (status IN ('vigente', 'substituida')),
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (receita_id, numero),
  FOREIGN KEY (receita_id, empresa_id) REFERENCES receitas (id, empresa_id)
);
CREATE UNIQUE INDEX receita_composicao_uma_vigente ON receita_composicoes (receita_id) WHERE status = 'vigente';

CREATE TABLE receita_composicao_itens (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  composicao_id TEXT NOT NULL,
  sub_receita_id TEXT NOT NULL,
  ordem INTEGER NOT NULL CHECK (ordem >= 1),
  -- Quantidade em milésimos de UNIDADE DE RENDIMENTO da sub-receita (1000 = 1 unidade rendida).
  quantidade_milesimos INTEGER NOT NULL CHECK (quantidade_milesimos > 0),
  UNIQUE (composicao_id, ordem),
  UNIQUE (composicao_id, sub_receita_id),
  FOREIGN KEY (composicao_id, empresa_id) REFERENCES receita_composicoes (id, empresa_id),
  FOREIGN KEY (sub_receita_id, empresa_id) REFERENCES receitas (id, empresa_id)
);
CREATE INDEX receita_composicao_sub ON receita_composicao_itens (empresa_id, sub_receita_id);

CREATE TRIGGER receita_composicoes_imutaveis BEFORE UPDATE ON receita_composicoes
WHEN NOT (OLD.status = 'vigente' AND NEW.status = 'substituida'
  AND NEW.id = OLD.id AND NEW.empresa_id = OLD.empresa_id AND NEW.receita_id = OLD.receita_id
  AND NEW.numero = OLD.numero AND NEW.proposta_id = OLD.proposta_id)
BEGIN
  SELECT RAISE(ABORT, 'COMPOSICAO_IMUTAVEL');
END;
CREATE TRIGGER receita_composicoes_sem_delete BEFORE DELETE ON receita_composicoes
BEGIN
  SELECT RAISE(ABORT, 'COMPOSICAO_IMUTAVEL');
END;
CREATE TRIGGER receita_composicao_itens_imutaveis BEFORE UPDATE ON receita_composicao_itens
BEGIN
  SELECT RAISE(ABORT, 'COMPOSICAO_IMUTAVEL');
END;
CREATE TRIGGER receita_composicao_itens_sem_delete BEFORE DELETE ON receita_composicao_itens
BEGIN
  SELECT RAISE(ABORT, 'COMPOSICAO_IMUTAVEL');
END;
