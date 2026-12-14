-- Tábula em modo RPG: a confirmação de leitura de cada fala fica no servidor, para retomar exatamente
-- onde a proprietária parou (atualizar a página, trocar de aparelho). MIGRAÇÃO ADITIVA.
-- `tabula_falas` é imutável por gatilho, por isso a leitura vive em tabela própria.
CREATE TABLE tabula_leituras (
  empresa_id TEXT NOT NULL,
  rodada_id TEXT NOT NULL,
  ordem INTEGER NOT NULL CHECK (ordem BETWEEN 1 AND 8),
  lida_em INTEGER NOT NULL,
  PRIMARY KEY (empresa_id, rodada_id, ordem),
  FOREIGN KEY (rodada_id, empresa_id) REFERENCES tabula_rodadas (id, empresa_id)
);
