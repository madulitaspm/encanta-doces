-- OSS-3: atendimento por WhatsApp Business (modo simulado/local). Migração aditiva.
-- Consentimento: histórico (a linha mais recente vale). Sem registro = "desconhecido" (só responde dentro da janela).
CREATE TABLE whatsapp_consentimentos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  contato_externo TEXT NOT NULL CHECK (length(contato_externo) BETWEEN 1 AND 200),
  estado TEXT NOT NULL CHECK (estado IN ('concedido', 'revogado')),
  origem TEXT NOT NULL CHECK (origem IN ('cliente_pediu_parar', 'cliente_aceitou', 'proprietaria_registrou')),
  registrado_em INTEGER NOT NULL
);
CREATE INDEX whatsapp_consentimentos_contato ON whatsapp_consentimentos (empresa_id, contato_externo, registrado_em);

-- Janela de atendimento de 24 h (contada a partir da última mensagem DO CLIENTE) e atendimento humano.
CREATE TABLE whatsapp_conversas (
  empresa_id TEXT NOT NULL,
  contato_externo TEXT NOT NULL,
  ultima_do_cliente_em INTEGER NOT NULL,
  atendimento TEXT NOT NULL DEFAULT 'assistente' CHECK (atendimento IN ('assistente', 'humano')),
  atualizado_em INTEGER NOT NULL,
  PRIMARY KEY (empresa_id, contato_externo)
);

-- Confirmação de entrega/leitura e controle de custos (categoria e se é cobrável, como informado pela Meta).
CREATE TABLE whatsapp_status (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  mensagem_externa TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'delivered', 'read', 'failed')),
  ocorrido_em INTEGER NOT NULL,
  categoria TEXT,
  cobravel INTEGER CHECK (cobravel IS NULL OR cobravel IN (0, 1)),
  UNIQUE (empresa_id, mensagem_externa, status)
);
CREATE INDEX whatsapp_status_custo ON whatsapp_status (empresa_id, ocorrido_em);
