-- Cadastro aberto (V1): contas criadas pelo próprio usuário ficam marcadas e isoladas na sua empresa.
-- Aditivo: contas existentes (inclusive a da proprietária original) ficam com 0. Os fluxos de
-- primeiro acesso, código temporário e "esqueci minha senha" só enxergam contas com autocadastro = 0.
ALTER TABLE usuarios ADD COLUMN autocadastro INTEGER NOT NULL DEFAULT 0 CHECK (autocadastro IN (0, 1));
