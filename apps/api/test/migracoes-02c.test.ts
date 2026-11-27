/**
 * Fase 02C — migrações aditivas sobre base 02B com dados FICTÍCIOS e escopo por empresa no SQL.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { aplicarMigracao, criarBancoTeste, MIGRACOES, semearDev } from './d1';

describe('migrações 02C sobre base 02B existente', () => {
  it('aplicam sobre lotes, movimentos e alertas já gravados sem alterá-los', async () => {
    const b = await criarBancoTeste(MIGRACOES.filter((x) => x < 'migrations/0008'));
    try {
      const db = b.db;
      await semearDev(db);
      await db.batch([
        db.prepare(
          `INSERT INTO produtos (id, empresa_id, nome, nome_normalizado, criado_em) VALUES ('pr', 'emp-a', 'P', 'p', 0)`,
        ),
        db.prepare(
          `INSERT INTO lotes (id, empresa_id, item_tipo, produto_id, origem_tipo, validade, validade_status, conservacao_status, estado, saldo_milesimos, criado_em)
           VALUES ('l1', 'emp-a', 'produto', 'pr', 'ajuste', '2030-01-01', 'confirmada', 'adequada', 'disponivel', 5000, 0)`,
        ),
      ]);
      for (const m of MIGRACOES.filter((x) => x >= 'migrations/0008')) await aplicarMigracao(db, m);
      expect(
        (await db
          .prepare(`SELECT saldo_milesimos FROM lotes WHERE id = 'l1'`)
          .first<{ saldo_milesimos: number }>())!.saldo_milesimos,
      ).toBe(5000);
      expect(
        (await db.prepare(`SELECT COUNT(*) n FROM _transicoes_pedido`).first<{ n: number }>())!.n,
      ).toBe(14);
    } finally {
      await b.fechar();
    }
  });
});

describe('escopo por empresa em todo SQL da 02C (verificação estática)', () => {
  it('toda consulta às tabelas da 02C filtra por empresa_id', () => {
    const raiz = fileURLToPath(new URL('../src/', import.meta.url));
    const pastas = [
      'central',
      'memoria',
      'guardioes',
      'entradas',
      'alertas',
      'http',
      'indicadores',
      'fechamentos',
    ];
    const arquivos = pastas
      .map((p) => join(raiz, p))
      .filter((c) => {
        try {
          return statSync(c).isDirectory();
        } catch {
          return false;
        }
      })
      .flatMap((c) =>
        readdirSync(c)
          .filter((f) => f.endsWith('.ts'))
          .map((f) => join(c, f)),
      );
    const tabelas =
      /\b(pedidos|pedido_itens|precos_acordados|pedido_cancelamentos|reservas_pedido|ocorrencias_entrega|entregas|entrega_itens|devolucoes|faturamento_fatos|titulos|parcelas|parcela_ajustes|compromissos|contas_financeiras|saldos_iniciais|movimentos_financeiros|alocacoes|alertas_financeiros|alertas_compromissos|fechamentos)\b/;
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
