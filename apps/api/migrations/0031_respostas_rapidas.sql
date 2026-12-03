-- D06: respostas rápidas (modelos de mensagem) do Mensageiro. Aditiva. Só nasce/muda por proposta
-- aprovada. São MODELOS de texto: nada é enviado. Variáveis são só as autorizadas (validadas na
-- entrada) e são preenchidas em leitura, sem gravar dados pessoais no modelo.
CREATE TABLE respostas_rapidas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  canal TEXT CHECK (canal IS NULL OR canal IN ('whatsapp', 'instagram', 'email')),
  titulo TEXT NOT NULL CHECK (length(titulo) BETWEEN 1 AND 100),
  texto TEXT NOT NULL CHECK (length(texto) BETWEEN 1 AND 2000),
  ativa INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  UNIQUE (id, empresa_id),
  UNIQUE (empresa_id, titulo)
);
CREATE TABLE respostas_rapidas_historico (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  resposta_id TEXT NOT NULL,
  versao INTEGER NOT NULL,
  dados TEXT NOT NULL,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (resposta_id, versao)
);
CREATE TRIGGER respostas_rapidas_historico_imutavel BEFORE UPDATE ON respostas_rapidas_historico
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER respostas_rapidas_historico_sem_exclusao BEFORE DELETE ON respostas_rapidas_historico
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
