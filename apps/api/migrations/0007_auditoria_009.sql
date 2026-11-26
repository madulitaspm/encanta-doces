-- Auditoria 009 — correções pontuais da Fase 02B. Migração ADITIVA (0001–0006 intactas).

-- ---------- 3. alertas recorrentes: histórico preservado, dedupe só entre ATIVOS ----------
-- chave_base = domínio + item + janela. Um único alerta ABERTO por chave_base (índice parcial);
-- quando a condição volta após resolução, um NOVO alerta é criado e o antigo permanece.
ALTER TABLE alertas ADD COLUMN chave_base TEXT;
UPDATE alertas SET chave_base = chave_dedupe WHERE chave_base IS NULL;
CREATE UNIQUE INDEX alertas_ativo_unico ON alertas (empresa_id, chave_base) WHERE estado = 'aberto';

CREATE TRIGGER alertas_chave_base_obrigatoria BEFORE INSERT ON alertas
WHEN NEW.chave_base IS NULL
BEGIN
  SELECT RAISE(ABORT, 'ALERTA_SEM_CHAVE_BASE');
END;

-- Histórico: só aberto → resolvido, demais campos imutáveis; sem DELETE nem reabertura.
CREATE TRIGGER alertas_historico BEFORE UPDATE ON alertas
WHEN NOT (OLD.estado = 'aberto' AND NEW.estado = 'resolvido' AND NEW.resolvido_em IS NOT NULL
  AND NEW.id = OLD.id AND NEW.empresa_id = OLD.empresa_id AND NEW.dominio = OLD.dominio
  AND NEW.item_tipo = OLD.item_tipo AND NEW.item_id = OLD.item_id AND NEW.janela = OLD.janela
  AND NEW.chave_dedupe = OLD.chave_dedupe AND NEW.chave_base IS OLD.chave_base
  AND NEW.detalhes = OLD.detalhes AND NEW.criado_em = OLD.criado_em)
BEGIN
  SELECT RAISE(ABORT, 'ALERTA_HISTORICO_IMUTAVEL');
END;

CREATE TRIGGER alertas_sem_delete BEFORE DELETE ON alertas
BEGIN
  SELECT RAISE(ABORT, 'HISTORICO_IMUTAVEL');
END;

-- ---------- 4. "não aplicável" só para EMBALAGEM classificada (nunca alimento) ----------
CREATE TRIGGER insumos_nao_aplicavel_embalagem_ins BEFORE INSERT ON insumos
WHEN NEW.validade_aplicavel = 'nao_aplicavel' AND NEW.tipo IS NOT 'embalagem'
BEGIN
  SELECT RAISE(ABORT, 'NAO_APLICAVEL_SO_EMBALAGEM');
END;

CREATE TRIGGER insumos_nao_aplicavel_embalagem_upd BEFORE UPDATE OF validade_aplicavel, tipo ON insumos
WHEN NEW.validade_aplicavel = 'nao_aplicavel' AND NEW.tipo IS NOT 'embalagem'
BEGIN
  SELECT RAISE(ABORT, 'NAO_APLICAVEL_SO_EMBALAGEM');
END;

-- Lote com validade ou conservação "não aplicável" exige embalagem classificada NA MESMA empresa,
-- na inserção e em qualquer correção desses campos.
CREATE TRIGGER lotes_nao_aplicavel_classificado_ins BEFORE INSERT ON lotes
WHEN (NEW.validade_status = 'nao_aplicavel' OR NEW.conservacao_status = 'nao_aplicavel')
  AND NOT EXISTS (SELECT 1 FROM insumos i WHERE i.empresa_id = NEW.empresa_id AND i.id = NEW.insumo_id
                   AND i.tipo = 'embalagem' AND i.validade_aplicavel = 'nao_aplicavel')
BEGIN
  SELECT RAISE(ABORT, 'NAO_APLICAVEL_SEM_CLASSIFICACAO');
END;

CREATE TRIGGER lotes_nao_aplicavel_classificado_upd BEFORE UPDATE OF validade_status, conservacao_status ON lotes
WHEN (NEW.validade_status = 'nao_aplicavel' OR NEW.conservacao_status = 'nao_aplicavel')
  AND (NEW.validade_status IS NOT OLD.validade_status OR NEW.conservacao_status IS NOT OLD.conservacao_status)
  AND NOT EXISTS (SELECT 1 FROM insumos i WHERE i.empresa_id = NEW.empresa_id AND i.id = NEW.insumo_id
                   AND i.tipo = 'embalagem' AND i.validade_aplicavel = 'nao_aplicavel')
BEGIN
  SELECT RAISE(ABORT, 'NAO_APLICAVEL_SEM_CLASSIFICACAO');
END;
