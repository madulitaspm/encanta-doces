-- D06: configuração dos canais de atendimento (WhatsApp, Instagram, E-mail): tom, horário, mensagens
-- padrão e orientações para o Mensageiro. Aditiva. Só nasce/muda por proposta aprovada na Central.
-- É CONFIGURAÇÃO DE TEXTO: nada é enviado, agendado ou integrado a serviço externo. Campos não
-- informados ficam vazios (nenhum horário, tom ou mensagem é inventado).
CREATE TABLE canais_config (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  canal TEXT NOT NULL CHECK (canal IN ('whatsapp', 'instagram', 'email')),
  tom TEXT CHECK (tom IS NULL OR length(tom) <= 500),
  horario_atendimento TEXT CHECK (horario_atendimento IS NULL OR length(horario_atendimento) <= 300),
  mensagem_saudacao TEXT CHECK (mensagem_saudacao IS NULL OR length(mensagem_saudacao) <= 1000),
  mensagem_fora_horario TEXT CHECK (mensagem_fora_horario IS NULL OR length(mensagem_fora_horario) <= 1000),
  mensagem_encerramento TEXT CHECK (mensagem_encerramento IS NULL OR length(mensagem_encerramento) <= 1000),
  orientacoes TEXT CHECK (orientacoes IS NULL OR length(orientacoes) <= 2000),
  versao INTEGER NOT NULL DEFAULT 1,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  UNIQUE (empresa_id, canal)
);

CREATE TABLE canais_config_historico (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  canal TEXT NOT NULL,
  versao INTEGER NOT NULL,
  dados TEXT NOT NULL,
  proposta_id TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  UNIQUE (empresa_id, canal, versao)
);
CREATE TRIGGER canais_config_historico_imutavel BEFORE UPDATE ON canais_config_historico
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
CREATE TRIGGER canais_config_historico_sem_exclusao BEFORE DELETE ON canais_config_historico
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;
