-- DADOS FICTÍCIOS para desenvolvimento LOCAL. Não representam a Encanta Doces real.
-- Uso: pnpm --filter @encanta/api db:seed:local
INSERT OR IGNORE INTO empresas (id, nome, ficticia, criado_em) VALUES
  ('emp-a', 'Empresa fictícia A', 1, 0),
  ('emp-b', 'Empresa fictícia B', 1, 0);
INSERT OR IGNORE INTO usuarios (id, empresa_id, identificador, perfil, ativo, criado_em) VALUES
  ('usr-dona', 'emp-a', 'dona', 'proprietaria', 1, 0),
  ('usr-dev-proprietaria', 'emp-a', 'dev-proprietaria', 'proprietaria', 1, 0),
  ('usr-dev-producao', 'emp-a', 'dev-producao', 'producao', 1, 0),
  ('usr-dev-atendimento', 'emp-a', 'dev-atendimento', 'atendimento', 1, 0),
  ('usr-dev-marketing', 'emp-a', 'dev-marketing', 'marketing', 1, 0),
  ('usr-inativa', 'emp-a', 'inativa', 'proprietaria', 0, 0),
  ('usr-dona-b', 'emp-b', 'dona-b', 'proprietaria', 1, 0);
