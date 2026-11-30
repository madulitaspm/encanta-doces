-- Integração IA 002. MIGRAÇÃO ADITIVA: tabela nova e colunas novas com valor padrão; nada é alterado.
-- Consumo GLOBAL da aplicação por dia UTC (a cota gratuita da Cloudflare reinicia à meia-noite UTC e
-- é da CONTA, não da empresa): o limite global vale além do limite por empresa.
CREATE TABLE agente_consumo_global (
  dia TEXT PRIMARY KEY,
  chamadas INTEGER NOT NULL DEFAULT 0,
  neurons_reservados INTEGER NOT NULL DEFAULT 0,
  neurons_estimados INTEGER NOT NULL DEFAULT 0,
  atualizado_em INTEGER NOT NULL
);

-- Tokens de raciocínio (contados à parte, como a documentação do modelo determina) e números citados
-- pelo guardião com a classificação conferida pelo servidor.
ALTER TABLE agente_consumo ADD COLUMN tokens_raciocinio INTEGER NOT NULL DEFAULT 0;
ALTER TABLE agente_respostas ADD COLUMN tokens_raciocinio INTEGER NOT NULL DEFAULT 0;
ALTER TABLE agente_respostas ADD COLUMN numeros TEXT NOT NULL DEFAULT '[]';
