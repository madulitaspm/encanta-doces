-- Aditiva: integração comercial com a Hotmart (webhooks). Não altera nenhuma tabela existente.
-- Guarda só o necessário para liberar/suspender acesso e para o painel da Fundadora; nenhum dado de cartão.
-- `teste = 1` separa os registros de teste dos reais em todas as consultas do painel.
CREATE TABLE hotmart_eventos (
  id             TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 100),
  evento         TEXT NOT NULL CHECK (length(evento) BETWEEN 1 AND 60),
  criado_na_hotmart INTEGER NOT NULL,
  compra_id      TEXT,
  resultado      TEXT NOT NULL CHECK (resultado IN ('aplicado', 'fora_de_ordem', 'ignorado')),
  motivo         TEXT,
  teste          INTEGER NOT NULL DEFAULT 0 CHECK (teste IN (0, 1)),
  recebido_em    INTEGER NOT NULL
);
CREATE INDEX hotmart_eventos_por_data ON hotmart_eventos (recebido_em);

CREATE TABLE hotmart_compras (
  id               TEXT PRIMARY KEY,
  assinante_codigo TEXT,
  transacao        TEXT,
  email            TEXT NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
  produto_id       TEXT,
  estado           TEXT NOT NULL CHECK (estado IN
                     ('ativa', 'atrasada', 'cancelada', 'reembolsada', 'contestada', 'expirada')),
  acesso_ate       INTEGER,
  valor_centavos   INTEGER CHECK (valor_centavos IS NULL OR valor_centavos >= 0),
  moeda            TEXT,
  recorrencia      INTEGER,
  ultimo_evento_em INTEGER NOT NULL,
  empresa_id       TEXT,
  usuario_id       TEXT,
  vinculada_em     INTEGER,
  teste            INTEGER NOT NULL DEFAULT 0 CHECK (teste IN (0, 1)),
  criado_em        INTEGER NOT NULL,
  atualizado_em    INTEGER NOT NULL
);
CREATE UNIQUE INDEX hotmart_compras_transacao ON hotmart_compras (transacao) WHERE transacao IS NOT NULL;
CREATE UNIQUE INDEX hotmart_compras_assinante ON hotmart_compras (assinante_codigo) WHERE assinante_codigo IS NOT NULL;
CREATE INDEX hotmart_compras_email ON hotmart_compras (email);
CREATE INDEX hotmart_compras_empresa ON hotmart_compras (empresa_id) WHERE empresa_id IS NOT NULL;
