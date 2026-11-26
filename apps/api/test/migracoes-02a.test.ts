/**
 * Fase 02A — banco: paridade domínio × triggers (Q10), imutabilidade, versão vigente única,
 * isolamento por chaves compostas e sem expiração padrão.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ESTADOS_DECISAO,
  ESTADOS_EXECUCAO,
  TRANSICOES_DECISAO,
  TRANSICOES_EXECUCAO,
} from '@encanta/domain';
import { criarBancoSemeado, type BancoTeste } from './d1';

let banco: BancoTeste;
let db: D1Database;
beforeEach(async () => {
  banco = await criarBancoSemeado();
  db = banco.db;
  await db.batch([
    db.prepare(
      `INSERT INTO grupos_aprovacao (id, empresa_id, correlacao_id, titulo, criado_em) VALUES ('g1', 'emp-a', 'c1', 't', 0)`,
    ),
    db.prepare(
      `INSERT INTO grupos_aprovacao (id, empresa_id, correlacao_id, titulo, criado_em) VALUES ('gb', 'emp-b', 'cb', 't', 0)`,
    ),
  ]);
});
afterEach(async () => banco.fechar());

const ok = async (sql: string, ...p: unknown[]) => {
  try {
    await db
      .prepare(sql)
      .bind(...p)
      .run();
    return true;
  } catch {
    return false;
  }
};
const novaProposta = (
  id: string,
  decisao: string,
  execucao = 'nao_iniciada',
  grupo = 'g1',
  empresa = 'emp-a',
) =>
  db
    .prepare(
      `INSERT INTO propostas (id, empresa_id, grupo_id, agente_id, action_type, nivel, objeto_tipo, objeto_id, expected_version,
         payload, estado_decisao, estado_execucao, criado_em, atualizado_em)
       VALUES (?, ?, ?, 'producao', 'receita.criar', 'aprovacao', 'receita', 'r', 0, '{}', ?, ?, 0, 0)`,
    )
    .bind(id, empresa, grupo, decisao, execucao)
    .run();

describe('paridade da máquina Q10: domínio × triggers do D1', () => {
  it('todas as transições de decisão (49 pares) coincidem', async () => {
    let i = 0;
    for (const de of ESTADOS_DECISAO)
      for (const para of ESTADOS_DECISAO) {
        if (de === para) continue;
        const id = `d${i++}`;
        await novaProposta(id, de);
        const banco = await ok(`UPDATE propostas SET estado_decisao = ? WHERE id = ?`, para, id);
        expect(banco, `${de}→${para}`).toBe(TRANSICOES_DECISAO[de].includes(para));
      }
  });
  it('todas as transições de execução coincidem (com decisão aprovada)', async () => {
    let i = 0;
    for (const de of ESTADOS_EXECUCAO)
      for (const para of ESTADOS_EXECUCAO) {
        if (de === para) continue;
        const id = `e${i++}`;
        await novaProposta(id, 'aprovada', de);
        const banco = await ok(`UPDATE propostas SET estado_execucao = ? WHERE id = ?`, para, id);
        expect(banco, `${de}→${para}`).toBe(TRANSICOES_EXECUCAO[de].includes(para));
      }
  });
  it('execução exige decisão aprovada; decisão não muda após efeitos', async () => {
    await novaProposta('p', 'pendente');
    expect(await ok(`UPDATE propostas SET estado_execucao = 'executando' WHERE id = 'p'`)).toBe(
      false,
    );
    await novaProposta('x', 'aprovada', 'parcial');
    expect(await ok(`UPDATE propostas SET estado_decisao = 'invalidada' WHERE id = 'x'`)).toBe(
      false,
    );
  });
  it('conteúdo da proposta e decisões são imutáveis', async () => {
    await novaProposta('p', 'pendente');
    expect(await ok(`UPDATE propostas SET payload = '{"x":1}' WHERE id = 'p'`)).toBe(false);
    expect(await ok(`UPDATE propostas SET expected_version = 9 WHERE id = 'p'`)).toBe(false);
    expect(await ok(`DELETE FROM propostas WHERE id = 'p'`)).toBe(false);
    expect(
      await ok(
        `INSERT INTO decisoes (id, empresa_id, proposta_id, acao, usuario_id, versao_proposta, impressao, criado_em) VALUES ('d', 'emp-a', 'p', 'adiar', 'usr-dona', 1, 'i', 0)`,
      ),
    ).toBe(true);
    expect(await ok(`UPDATE decisoes SET acao = 'aprovar' WHERE id = 'd'`)).toBe(false);
    expect(
      await ok(
        `INSERT INTO decisoes (id, empresa_id, proposta_id, acao, usuario_id, versao_proposta, impressao, criado_em) VALUES ('d2', 'emp-a', 'p', 'aprovar', 'usr-dona', 1, 'j', 0)`,
      ),
    ).toBe(false); // clique duplo
  });
  it('sem expiração padrão; prazo exige justificativa', async () => {
    await novaProposta('p', 'pendente');
    expect(await db.prepare(`SELECT expira_em FROM propostas WHERE id = 'p'`).first()).toEqual({
      expira_em: null,
    });
    expect(await ok(`UPDATE propostas SET expira_em = 5 WHERE id = 'p'`)).toBe(false);
  });
  it('efeito obrigatório não pode ser excluído; concluída exige efeitos obrigatórios concluídos', async () => {
    await novaProposta('p', 'aprovada');
    await db
      .prepare(
        `INSERT INTO proposta_efeitos (id, empresa_id, proposta_id, ordem, etapa, tipo, dados, chave_idempotencia, obrigatorio, excluivel) VALUES ('ef', 'emp-a', 'p', 1, 1, 'x', '{}', 'k1', 1, 0)`,
      )
      .run();
    expect(await ok(`UPDATE proposta_efeitos SET estado = 'excluido' WHERE id = 'ef'`)).toBe(false);
    await db.prepare(`UPDATE propostas SET estado_execucao = 'executando' WHERE id = 'p'`).run();
    expect(await ok(`UPDATE propostas SET estado_execucao = 'concluida' WHERE id = 'p'`)).toBe(
      false,
    );
    expect(
      await ok(
        `INSERT INTO proposta_efeitos (id, empresa_id, proposta_id, ordem, etapa, tipo, dados, chave_idempotencia, obrigatorio, excluivel) VALUES ('e2', 'emp-a', 'p', 2, 1, 'x', '{}', 'k2', 1, 1)`,
      ),
    ).toBe(false);
  });
  it('dependência para si mesma é recusada', async () => {
    await novaProposta('p', 'pendente');
    expect(await ok(`INSERT INTO proposta_dependencias VALUES ('emp-a', 'p', 'p', 1)`)).toBe(false);
  });
});

describe('isolamento por empresa no banco (chaves compostas)', () => {
  it('não é possível referenciar objetos de outra empresa', async () => {
    await db
      .prepare(
        `INSERT INTO insumos (id, empresa_id, nome, nome_normalizado, tipo, dimensao, criado_em) VALUES ('ins-b', 'emp-b', 'x', 'x', 'ingrediente', 'massa', 0)`,
      )
      .run();
    expect(
      await ok(
        `INSERT INTO insumo_aliases (id, empresa_id, insumo_id, alias_normalizado, criado_em) VALUES ('a', 'emp-a', 'ins-b', 'y', 0)`,
      ),
    ).toBe(false);
    expect(
      await ok(
        `INSERT INTO precos_insumo (id, empresa_id, insumo_id, preco_centavos, conteudo_milesimos, dimensao, data_referencia, qualidade, registrado_em) VALUES ('p', 'emp-a', 'ins-b', 1, 1, 'massa', '2026-11-01', 'confirmado', 0)`,
      ),
    ).toBe(false);
    expect(
      await ok(
        `INSERT INTO propostas (id, empresa_id, grupo_id, agente_id, action_type, nivel, objeto_tipo, objeto_id, expected_version, payload, criado_em, atualizado_em) VALUES ('x', 'emp-a', 'gb', 'producao', 'a.b', 'aprovacao', 'receita', 'r', 0, '{}', 0, 0)`,
      ),
    ).toBe(false);
    expect(
      await ok(
        `INSERT INTO decisoes (id, empresa_id, proposta_id, acao, usuario_id, versao_proposta, impressao, criado_em) VALUES ('d', 'emp-b', 'nada', 'adiar', 'usr-dona', 1, 'i', 0)`,
      ),
    ).toBe(false);
  });
});

describe('receitas: versões imutáveis e uma única vigente', () => {
  beforeEach(async () => {
    await db.batch([
      db.prepare(
        `INSERT INTO insumos (id, empresa_id, nome, nome_normalizado, tipo, dimensao, criado_em) VALUES ('i1', 'emp-a', 'x', 'x', 'ingrediente', 'massa', 0)`,
      ),
      db.prepare(
        `INSERT INTO receitas (id, empresa_id, nome, nome_normalizado, criado_em) VALUES ('r1', 'emp-a', 'R', 'r', 0)`,
      ),
    ]);
  });
  const versao = (id: string, numero: number, status = 'vigente') =>
    `INSERT INTO receita_versoes (id, empresa_id, receita_id, numero, preparo_qualidade, rendimento_unidades, rendimento_qualidade,
       tempo_qualidade, perda_qualidade, energia_qualidade, qtd_itens, status, proposta_id, criada_em)
     VALUES ('${id}', 'emp-a', 'r1', ${numero}, 'a_confirmar', 10, 'confirmado', 'a_confirmar', 'a_confirmar', 'a_confirmar', 1, '${status}', 'p', 0)`;
  it('uma única vigente por receita', async () => {
    expect(await ok(versao('v1', 1))).toBe(true);
    expect(await ok(versao('v2', 2))).toBe(false);
    expect(await ok(`UPDATE receita_versoes SET status = 'substituida' WHERE id = 'v1'`)).toBe(
      true,
    );
    expect(await ok(versao('v2', 2))).toBe(true);
  });
  it('conteúdo imutável e transição só vigente→substituída', async () => {
    await ok(versao('v1', 1));
    expect(await ok(`UPDATE receita_versoes SET rendimento_unidades = 12 WHERE id = 'v1'`)).toBe(
      false,
    );
    expect(
      await ok(`UPDATE receita_versoes SET status = 'substituida', preparo = 'x' WHERE id = 'v1'`),
    ).toBe(false);
    expect(await ok(`DELETE FROM receita_versoes WHERE id = 'v1'`)).toBe(false);
    await ok(`UPDATE receita_versoes SET status = 'substituida' WHERE id = 'v1'`);
    expect(await ok(`UPDATE receita_versoes SET status = 'vigente' WHERE id = 'v1'`)).toBe(false);
  });
  it('valor desconhecido nunca é zero: NULL exige qualidade a_confirmar', async () => {
    expect(
      await ok(`INSERT INTO receita_versoes (id, empresa_id, receita_id, numero, preparo_qualidade, rendimento_unidades, rendimento_qualidade,
         tempo_qualidade, perda_qualidade, energia_qualidade, qtd_itens, status, proposta_id, criada_em)
       VALUES ('vx', 'emp-a', 'r1', 1, 'a_confirmar', NULL, 'confirmado', 'a_confirmar', 'a_confirmar', 'a_confirmar', 1, 'vigente', 'p', 0)`),
    ).toBe(false);
  });
  it('itens imutáveis, dimensão compatível e histórico de custos append-only', async () => {
    await ok(versao('v1', 1));
    expect(
      await ok(
        `INSERT INTO receita_itens (id, empresa_id, receita_versao_id, insumo_id, ordem, quantidade_milesimos, dimensao) VALUES ('it', 'emp-a', 'v1', 'i1', 1, 10, 'volume')`,
      ),
    ).toBe(false);
    expect(
      await ok(
        `INSERT INTO receita_itens (id, empresa_id, receita_versao_id, insumo_id, ordem, quantidade_milesimos, dimensao) VALUES ('it', 'emp-a', 'v1', 'i1', 1, 10, 'massa')`,
      ),
    ).toBe(true);
    expect(await ok(`UPDATE receita_itens SET quantidade_milesimos = 20 WHERE id = 'it'`)).toBe(
      false,
    );
    await ok(
      `INSERT INTO precos_insumo (id, empresa_id, insumo_id, preco_centavos, conteudo_milesimos, dimensao, data_referencia, qualidade, registrado_em) VALUES ('pi', 'emp-a', 'i1', 100, 1000, 'massa', '2026-11-01', 'confirmado', 0)`,
    );
    expect(await ok(`UPDATE precos_insumo SET preco_centavos = 1 WHERE id = 'pi'`)).toBe(false);
    expect(await ok(`DELETE FROM precos_insumo WHERE id = 'pi'`)).toBe(false);
  });
});
