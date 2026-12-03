-- Pesquisa externa (Tavily): contador mensal de créditos. MIGRAÇÃO ADITIVA. A funcionalidade nasce
-- DESLIGADA; esta tabela só é usada quando o operador a liga e confirma o plano gratuito.
-- Um crédito = uma busca básica. A reserva é atômica e nunca passa do limite configurado.
CREATE TABLE pesquisa_consumo (
  mes TEXT PRIMARY KEY CHECK (mes GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
  creditos INTEGER NOT NULL DEFAULT 0 CHECK (creditos >= 0),
  chamadas INTEGER NOT NULL DEFAULT 0 CHECK (chamadas >= 0),
  atualizado_em INTEGER NOT NULL
);
