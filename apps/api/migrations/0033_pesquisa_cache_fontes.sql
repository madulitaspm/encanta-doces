-- D12: cache de pesquisa externa e registro de fontes. MIGRAÇÃO ADITIVA (só cria tabelas).
-- A pesquisa externa continua DESLIGADA por padrão; nada aqui chama a internet.
-- Cache: a mesma pergunta (normalizada) não gasta outro crédito dentro da validade.
CREATE TABLE pesquisa_cache (
  chave TEXT PRIMARY KEY,
  consulta TEXT NOT NULL,
  resultados TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  validade_ate INTEGER NOT NULL CHECK (validade_ate > criado_em),
  acertos INTEGER NOT NULL DEFAULT 0 CHECK (acertos >= 0)
);
-- Registro de fontes: de onde veio cada informação externa usada (somente acréscimo).
CREATE TABLE pesquisa_fontes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  consulta TEXT NOT NULL,
  url TEXT NOT NULL,
  dominio TEXT NOT NULL,
  titulo TEXT NOT NULL,
  obtida_em INTEGER NOT NULL
);
CREATE INDEX idx_pesquisa_fontes_data ON pesquisa_fontes (obtida_em);
CREATE TRIGGER pesquisa_fontes_sem_alterar BEFORE UPDATE ON pesquisa_fontes
BEGIN SELECT RAISE(ABORT, 'pesquisa_fontes: registro imutável'); END;
CREATE TRIGGER pesquisa_fontes_sem_apagar BEFORE DELETE ON pesquisa_fontes
BEGIN SELECT RAISE(ABORT, 'pesquisa_fontes: registro imutável'); END;
