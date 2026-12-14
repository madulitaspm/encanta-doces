-- Grimorium beta: perfil de Fundadora e tema visual por empresa. MIGRAÇÃO ADITIVA.
-- A Fundadora é UMA conta, vinculada ao id interno do usuário (nunca ao e-mail digitado). A restrição
-- UNIQUE em `unica` (sempre 1) impede, por construção, uma segunda Fundadora.
CREATE TABLE fundadora (
  usuario_id TEXT PRIMARY KEY REFERENCES usuarios (id),
  unica INTEGER NOT NULL DEFAULT 1 CHECK (unica = 1) UNIQUE,
  designada_em INTEGER NOT NULL
);

-- Tema visual da empresa: 'grimorium' (padrão do produto) ou 'encanta' (planner pessoal da Fundadora).
ALTER TABLE empresas ADD COLUMN tema TEXT NOT NULL DEFAULT 'grimorium' CHECK (tema IN ('grimorium', 'encanta'));
