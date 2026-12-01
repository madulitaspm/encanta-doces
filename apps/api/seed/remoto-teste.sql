-- DADOS FICTÍCIOS para o ambiente REMOTO DE TESTES (D1 `encanta-doces-test`). NÃO é a Encanta Doces real.
-- Só cria a empresa de teste e os perfis; nenhum e-mail aqui: quem entra é definido pela variável
-- ACESSO_USUARIOS (email=identificador) e pela política do Cloudflare Access. Idempotente.
-- Aplicar SOMENTE com autorização específica (migrações e seed remotos).
INSERT OR IGNORE INTO empresas (id, nome, ficticia, criado_em) VALUES
  ('emp-teste', 'Encanta Doces — AMBIENTE DE TESTES (dados fictícios)', 1, 0);
INSERT OR IGNORE INTO usuarios (id, empresa_id, identificador, perfil, ativo, criado_em) VALUES
  ('usr-teste-proprietaria', 'emp-teste', 'teste-proprietaria', 'proprietaria', 1, 0),
  ('usr-teste-producao', 'emp-teste', 'teste-producao', 'producao', 1, 0),
  ('usr-teste-atendimento', 'emp-teste', 'teste-atendimento', 'atendimento', 1, 0),
  ('usr-teste-marketing', 'emp-teste', 'teste-marketing', 'marketing', 1, 0);
