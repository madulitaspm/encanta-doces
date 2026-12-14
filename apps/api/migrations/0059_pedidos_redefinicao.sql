-- Aditiva: pedido de redefinição de senha feito pela própria pessoa (sem e-mail). Uma linha por pessoa;
-- a Fundadora vê o pedido no painel, confere a identidade fora do sistema e emite o código (que limpa o pedido).
CREATE TABLE pedidos_redefinicao (
  usuario_id TEXT PRIMARY KEY REFERENCES usuarios (id),
  pedido_em INTEGER NOT NULL
);
