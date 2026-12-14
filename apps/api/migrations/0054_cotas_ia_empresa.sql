-- Cota diária de IA configurável por empresa (Grimorium beta). MIGRAÇÃO ADITIVA.
-- Sem linha aqui, vale o padrão da instalação (IA_LIMITE_NEURONS_EMPRESA_DIA). A reserva atômica nunca
-- deixa a cota da empresa passar do teto GLOBAL da aplicação, e o teto global nunca passa da franquia
-- gratuita da conta Cloudflare.
CREATE TABLE ia_cotas_empresa (
  empresa_id TEXT PRIMARY KEY REFERENCES empresas (id),
  limite_neurons_dia INTEGER NOT NULL CHECK (limite_neurons_dia BETWEEN 0 AND 10000),
  definido_em INTEGER NOT NULL,
  definido_por TEXT NOT NULL
);
