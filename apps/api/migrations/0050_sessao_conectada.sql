-- "Manter conectado" (V1): sessão por senha de longa duração, só quando a usuária marca a opção.
-- MIGRAÇÃO ADITIVA: uma coluna com padrão 0 (sessões existentes não mudam) e recriação da visão de leitura.
ALTER TABLE sessoes_senha ADD COLUMN lembrar INTEGER NOT NULL DEFAULT 0 CHECK (lembrar IN (0, 1));

DROP VIEW sessoes_todas;
CREATE VIEW sessoes_todas AS
  SELECT id, usuario_id, credencial_id, token_hash, aparelho, criada_em, expira_em, ultimo_uso_em,
         verificada_em, revogada_em, motivo_revogacao, 0 AS lembrar
    FROM sessoes_web
  UNION ALL
  SELECT id, usuario_id, NULL, token_hash, aparelho, criada_em, expira_em, ultimo_uso_em,
         verificada_em, revogada_em, motivo_revogacao, lembrar
    FROM sessoes_senha;
