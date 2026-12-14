-- Cadastro em duas etapas e perfil empresarial (aditivo: só tabelas novas; nada existente é alterado).
-- Nome completo da PESSOA (separado do "nome de exibição" e da empresa).
CREATE TABLE perfil_pessoa (
  usuario_id TEXT PRIMARY KEY REFERENCES usuarios (id),
  nome_completo TEXT NOT NULL CHECK (length(nome_completo) BETWEEN 3 AND 120),
  atualizado_em INTEGER NOT NULL
);

-- Identidade da EMPRESA. `concluido_em` só é preenchido quando nome fantasia e ramo existem (etapa 2).
-- O CNPJ guarda só dígitos, é opcional e NUNCA é usado para autenticar nem para conceder privilégio.
CREATE TABLE empresa_perfil (
  empresa_id TEXT PRIMARY KEY REFERENCES empresas (id),
  nome_fantasia TEXT NOT NULL CHECK (length(nome_fantasia) BETWEEN 2 AND 80),
  cnpj TEXT CHECK (cnpj IS NULL OR (length(cnpj) = 14 AND cnpj NOT GLOB '*[^0-9]*')),
  sem_cnpj INTEGER NOT NULL DEFAULT 0 CHECK (sem_cnpj IN (0, 1)),
  ramos TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(ramos)),
  ramo_outro TEXT CHECK (ramo_outro IS NULL OR length(ramo_outro) BETWEEN 3 AND 80),
  dados TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(dados)),
  concluido_em INTEGER,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  CHECK (cnpj IS NULL OR sem_cnpj = 0)
);

-- Logotipo: imagem pequena validada pelos bytes (PNG, JPEG ou WebP; nunca SVG), uma por empresa.
CREATE TABLE empresa_logo (
  empresa_id TEXT PRIMARY KEY REFERENCES empresas (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('image/png', 'image/jpeg', 'image/webp')),
  bytes BLOB NOT NULL,
  tamanho INTEGER NOT NULL CHECK (tamanho BETWEEN 1 AND 131072),
  atualizado_em INTEGER NOT NULL
);
