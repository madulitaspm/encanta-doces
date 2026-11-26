/**
 * Fase 02B — banco: paridade tipo × sinal (domínio × D1), migração 0006 sobre base existente,
 * backfill determinístico das assinaturas pré-0005 (ressalva da Auditoria 007/008),
 * verificação estática de escopo por empresa nas novas pastas.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { assinaturaItens, EFEITO_MOVIMENTO, EXIGE_EVIDENCIA } from '@encanta/domain';
import {
  aplicarMigracao,
  criarBancoSemeado,
  criarBancoTeste,
  MIGRACOES,
  semearDev,
  type BancoTeste,
} from './d1';
import { preencherAssinaturas } from '../src/manutencao/assinaturas';

let banco: BancoTeste | undefined;
afterEach(async () => {
  await banco?.fechar();
  banco = undefined;
});

const ok = async (db: D1Database, sql: string, ...p: unknown[]) => {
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

describe('paridade dos movimentos: domínio × tabela _efeito_movimento × trigger', () => {
  it('mesmos tipos, mesmos sinais e mesma exigência de evidência', async () => {
    banco = await criarBancoSemeado();
    const r = await banco.db
      .prepare(
        `SELECT tipo, fisico, reservado, exige_evidencia FROM _efeito_movimento ORDER BY tipo`,
      )
      .all<{ tipo: string; fisico: number; reservado: number; exige_evidencia: number }>();
    const dominio = Object.entries(EFEITO_MOVIMENTO)
      .map(([tipo, e]) => ({
        tipo,
        fisico: e.fisico,
        reservado: e.reservado,
        exige_evidencia: EXIGE_EVIDENCIA.has(tipo as never) ? 1 : 0,
      }))
      .sort((a, b) => (a.tipo < b.tipo ? -1 : 1));
    expect(r.results).toEqual(dominio);
    expect(await ok(banco.db, `UPDATE _efeito_movimento SET fisico = 1 WHERE tipo = 'perda'`)).toBe(
      false,
    );
  });

  it('o trigger recusa delta incoerente com o tipo para TODOS os tipos', async () => {
    banco = await criarBancoSemeado();
    const db = banco.db;
    await db.batch([
      db.prepare(
        `INSERT INTO insumos (id, empresa_id, nome, nome_normalizado, tipo, dimensao, criado_em) VALUES ('i1', 'emp-a', 'x', 'x', 'ingrediente', 'massa', 0)`,
      ),
      db.prepare(
        `INSERT INTO lotes (id, empresa_id, item_tipo, insumo_id, origem_tipo, validade, validade_status, conservacao_status, estado, saldo_milesimos, criado_em)
         VALUES ('l1', 'emp-a', 'insumo', 'i1', 'ajuste', '2030-01-01', 'confirmada', 'adequada', 'disponivel', 10, 0)`,
      ),
    ]);
    let n = 0;
    for (const [tipo, e] of Object.entries(EFEITO_MOVIMENTO)) {
      const ins = (fisico: number, reservado: number) =>
        ok(
          db,
          `INSERT INTO movimentos_estoque (id, empresa_id, lote_id, tipo, quantidade_milesimos, delta_fisico, delta_reservado, referencia_tipo, referencia_id, evidencia, motivo, estorno_de, proposta_id, criado_em)
           VALUES (?, 'emp-a', 'l1', ?, 1, ?, ?, 'teste', 'x', 'evidência fictícia', 'motivo fictício', NULL, 'p', 0)`,
          `m${n++}`,
          tipo,
          fisico,
          reservado,
        );
      expect(await ins(-e.fisico || 1, e.reservado), `${tipo} com físico invertido`).toBe(false);
      expect(await ins(e.fisico, -e.reservado || 1), `${tipo} com reservado invertido`).toBe(false);
    }
  });
});

describe('migração 0006 sobre base com registros e backfill das assinaturas pré-0005', () => {
  const ate0005 = MIGRACOES.filter((m) => m < 'migrations/0006');

  async function baseAntiga() {
    banco = await criarBancoTeste(ate0005);
    const db = banco.db;
    await semearDev(db);
    // Versão gravada antes da 0005 não tinha assinatura (dados FICTÍCIOS).
    await db.batch([
      db.prepare(
        `INSERT INTO insumos (id, empresa_id, nome, nome_normalizado, tipo, dimensao, criado_em) VALUES ('i1', 'emp-a', 'a', 'a', 'ingrediente', 'massa', 0)`,
      ),
      db.prepare(
        `INSERT INTO insumos (id, empresa_id, nome, nome_normalizado, tipo, dimensao, criado_em) VALUES ('i2', 'emp-a', 'b', 'b', 'ingrediente', 'massa', 0)`,
      ),
      db.prepare(
        `INSERT INTO receitas (id, empresa_id, nome, nome_normalizado, criado_em) VALUES ('r1', 'emp-a', 'R', 'r', 0)`,
      ),
      db.prepare(
        `INSERT INTO receita_versoes (id, empresa_id, receita_id, numero, preparo_qualidade, rendimento_unidades, rendimento_qualidade,
           tempo_qualidade, perda_qualidade, energia_qualidade, qtd_itens, status, proposta_id, criada_em)
         VALUES ('v1', 'emp-a', 'r1', 1, 'a_confirmar', 10, 'confirmado', 'a_confirmar', 'a_confirmar', 'a_confirmar', 2, 'vigente', 'p', 0)`,
      ),
      db.prepare(
        `INSERT INTO receita_itens (id, empresa_id, receita_versao_id, insumo_id, ordem, quantidade_milesimos, dimensao) VALUES ('ri1', 'emp-a', 'v1', 'i2', 1, 500000, 'massa')`,
      ),
      db.prepare(
        `INSERT INTO receita_itens (id, empresa_id, receita_versao_id, insumo_id, ordem, quantidade_milesimos, dimensao) VALUES ('ri2', 'emp-a', 'v1', 'i1', 2, 1000000, 'massa')`,
      ),
    ]);
    return db;
  }

  it('a 0006 aplica sobre base existente; o backfill preenche uma vez, de forma determinística, e depois é imutável', async () => {
    const db = await baseAntiga();
    expect(
      (await db
        .prepare(`SELECT assinatura FROM receita_versoes WHERE id = 'v1'`)
        .first<{ assinatura: string | null }>())!.assinatura,
    ).toBeNull();
    // Antes da 0006 nem o preenchimento NULL → valor era possível.
    expect(await ok(db, `UPDATE receita_versoes SET assinatura = 'x' WHERE id = 'v1'`)).toBe(false);
    await aplicarMigracao(db, 'migrations/0006_compras_estoque.sql');
    const r1 = await preencherAssinaturas(db, 1);
    expect(r1.preenchidas).toBe(1);
    const esperada = assinaturaItens(
      [
        { insumoId: 'i2', quantidadeMilesimos: 500000n },
        { insumoId: 'i1', quantidadeMilesimos: 1000000n },
      ],
      10,
    );
    const v = (await db
      .prepare(`SELECT assinatura FROM receita_versoes WHERE id = 'v1'`)
      .first<{ assinatura: string }>())!;
    expect(v.assinatura).toBe(esperada);
    // Idempotente: segunda execução não muda nem audita de novo.
    expect((await preencherAssinaturas(db, 2)).preenchidas).toBe(0);
    expect(
      (await db
        .prepare(
          `SELECT COUNT(*) AS n FROM auditoria WHERE acao = 'receita_versao.assinatura_preenchida'`,
        )
        .first<{ n: number }>())!.n,
    ).toBe(1);
    // Depois de preenchida, imutável; demais campos continuam imutáveis.
    expect(await ok(db, `UPDATE receita_versoes SET assinatura = 'outra' WHERE id = 'v1'`)).toBe(
      false,
    );
    expect(await ok(db, `UPDATE receita_versoes SET assinatura = NULL WHERE id = 'v1'`)).toBe(
      false,
    );
    expect(
      await ok(db, `UPDATE receita_versoes SET rendimento_unidades = 11 WHERE id = 'v1'`),
    ).toBe(false);
    expect(
      await ok(
        db,
        `UPDATE receita_versoes SET assinatura = NULL, rendimento_unidades = 11 WHERE id = 'v1'`,
      ),
    ).toBe(false);
    // A transição vigente → substituída continua permitida (assinatura preservada).
    expect(await ok(db, `UPDATE receita_versoes SET status = 'substituida' WHERE id = 'v1'`)).toBe(
      true,
    );
  });

  it('a guarda por composição passa a enxergar a versão antiga depois do backfill', async () => {
    const db = await baseAntiga();
    await aplicarMigracao(db, 'migrations/0006_compras_estoque.sql');
    const esperada = assinaturaItens(
      [
        { insumoId: 'i1', quantidadeMilesimos: 1000000n },
        { insumoId: 'i2', quantidadeMilesimos: 500000n },
      ],
      10,
    );
    const conta = () =>
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM receita_versoes WHERE empresa_id = 'emp-a' AND status = 'vigente' AND assinatura = ?`,
        )
        .bind(esperada)
        .first<{ n: number }>();
    expect((await conta())!.n).toBe(0);
    await preencherAssinaturas(db, 1);
    expect((await conta())!.n).toBe(1);
  });
});

describe('escopo por empresa em todo SQL da 02B (verificação estática)', () => {
  it('toda consulta às tabelas da 02B filtra por empresa_id', () => {
    const raiz = fileURLToPath(new URL('../src/', import.meta.url));
    const pastas = [
      'central',
      'memoria',
      'guardioes',
      'entradas',
      'alertas',
      'manutencao',
      'http/rotas-02b.ts',
    ];
    const arquivos = pastas.flatMap((p) => {
      const c = join(raiz, p);
      return statSync(c).isDirectory()
        ? readdirSync(c)
            .filter((f) => f.endsWith('.ts'))
            .map((f) => join(c, f))
        : [c];
    });
    const tabelas =
      /\b(fornecedores|compras|compra_itens|lotes|lote_confirmacoes|movimentos_estoque|reservas|producoes|producao_consumos|alertas)\b/;
    const violacoes: string[] = [];
    for (const arq of arquivos)
      for (const sql of readFileSync(arq, 'utf8').match(/`[^`]*`/g) ?? [])
        if (
          /\b(SELECT|UPDATE|INSERT|DELETE)\b/.test(sql) &&
          tabelas.test(sql) &&
          !/empresa_id/.test(sql)
        )
          violacoes.push(`${arq.replace(raiz, '')}: ${sql.slice(0, 80)}`);
    expect(violacoes).toEqual([]);
  });
});
