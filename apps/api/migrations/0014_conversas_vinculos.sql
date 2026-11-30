-- Estabilização / A018-02: vínculo EFETIVO entre conversa, mensagem e entrada. MIGRAÇÃO ADITIVA:
-- só índice e gatilhos de INSERT; nenhum registro existente é alterado.
--  * uma entrada só pode estar ligada a UMA mensagem;
--  * a mensagem só pode ser da autora/autor da conversa;
--  * a entrada ligada à mensagem só pode ser da mesma autora/autor (sem encaminhar entrada alheia).
CREATE UNIQUE INDEX mensagens_entrada_unica ON mensagens (empresa_id, entrada_id) WHERE entrada_id IS NOT NULL;

CREATE TRIGGER mensagens_autor_da_conversa BEFORE INSERT ON mensagens
BEGIN
  SELECT RAISE(ABORT, 'MENSAGEM_DE_OUTRA_PESSOA')
   WHERE NOT EXISTS (SELECT 1 FROM conversas c WHERE c.id = NEW.conversa_id AND c.empresa_id = NEW.empresa_id AND c.autor_id = NEW.autor_id);
END;

CREATE TRIGGER mensagens_vinculo_entrada BEFORE INSERT ON mensagens
WHEN NEW.entrada_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'ENTRADA_DE_OUTRA_PESSOA')
   WHERE NOT EXISTS (SELECT 1 FROM entradas e WHERE e.id = NEW.entrada_id AND e.empresa_id = NEW.empresa_id AND e.autor_id = NEW.autor_id);
END;
