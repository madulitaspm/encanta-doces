-- Tabelas EXCLUSIVAS do spike do D1 (Fase 01). Não fazem parte do esquema de negócio.
CREATE TABLE spike_produtos (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  preco_centavos INTEGER NOT NULL CHECK (preco_centavos >= 0),
  versao INTEGER NOT NULL CHECK (versao >= 1)
);

CREATE TABLE spike_estoque (
  produto_id TEXT PRIMARY KEY REFERENCES spike_produtos (id),
  saldo INTEGER NOT NULL CHECK (saldo >= 0)
);

CREATE TABLE spike_movimentos (
  id TEXT PRIMARY KEY,
  produto_id TEXT NOT NULL REFERENCES spike_produtos (id),
  tipo TEXT NOT NULL,
  sinal INTEGER NOT NULL CHECK (sinal IN (-1, 1)),
  quantidade INTEGER NOT NULL CHECK (quantidade > 0)
);
