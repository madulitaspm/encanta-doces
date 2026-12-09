-- Nome de exibição ("Como você gostaria de ser chamada?"): preferência da PRÓPRIA pessoa.
-- Tabela nova e aditiva; não altera usuários, perfis, permissões nem a autenticação.
CREATE TABLE preferencias_usuario (
  usuario_id TEXT PRIMARY KEY REFERENCES usuarios (id),
  nome_exibicao TEXT CHECK (nome_exibicao IS NULL OR length(nome_exibicao) BETWEEN 1 AND 40),
  atualizado_em INTEGER NOT NULL
);
