/** Migração 0023 sobre base 0022 com conteúdos e histórico ANTIGOS (dados fictícios). */
import { describe, expect, it } from 'vitest';
import { aplicarMigracao, criarBancoTeste, MIGRACOES, semearDev } from './d1';

const ANTIGOS = [
  ['ideia', 'ideia'],
  ['planejado', 'rascunho'],
  ['em_producao', 'rascunho'],
  ['aguardando_aprovacao', 'revisao'],
  ['aprovado', 'aprovado'],
  ['publicado_manualmente', 'publicado'],
  ['cancelado', 'cancelado'],
] as const;

describe('migração 0023 com registros antigos', () => {
  it('converte estados, preserva todos os campos e não toca o histórico imutável', async () => {
    const b = await criarBancoTeste(MIGRACOES.filter((x) => x < 'migrations/0023'));
    try {
      const db = b.db;
      await semearDev(db);
      for (const [i, [antigo]] of ANTIGOS.entries()) {
        await db
          .prepare(
            `INSERT INTO conteudos (id, empresa_id, categoria, titulo, plataforma, formato, data_prevista, legenda, objetivo, status, campanha_id, versao, proposta_id, criado_em, atualizado_em)
             VALUES (?, 'emp-a', ?, ?, 'instagram', 'post', '2027-01-1${i}', 'Legenda fictícia', 'Objetivo fictício', ?, NULL, ?, 'prop-x', 10, 20)`,
          )
          .bind(`c${i}`, i === 6 ? 'campanha' : 'publicacao', `Conteúdo ${antigo}`, antigo, i + 1)
          .run();
        await db
          .prepare(
            `INSERT INTO registro_historico (id, empresa_id, tabela, registro_id, versao, dados, proposta_id, criado_em)
             VALUES (?, 'emp-a', 'conteudos', ?, 1, ?, 'prop-x', 10)`,
          )
          .bind(`h${i}`, `c${i}`, JSON.stringify({ titulo: `Conteúdo ${antigo}`, status: antigo }))
          .run();
      }
      const histAntes = (await db.prepare(`SELECT * FROM registro_historico ORDER BY id`).all())
        .results;
      await aplicarMigracao(db, 'migrations/0023_conteudo_calendario_vinculos.sql');
      const lista = (
        await db
          .prepare(`SELECT * FROM conteudos ORDER BY id`)
          .all<Record<string, unknown>>()
      ).results;
      expect(lista).toHaveLength(ANTIGOS.length);
      for (const [i, [antigo, novo]] of ANTIGOS.entries()) {
        const c = lista[i]!;
        expect(c.status, antigo).toBe(novo);
        expect(c.titulo).toBe(`Conteúdo ${antigo}`);
        expect(c.legenda).toBe('Legenda fictícia');
        expect(c.data_prevista).toBe(`2027-01-1${i}`);
        expect(c.versao).toBe(i + 1);
        expect(c.criado_em).toBe(10);
        expect(c.produto_id).toBeNull();
        expect(c.meta_id).toBeNull();
      }
      const histDepois = (await db.prepare(`SELECT * FROM registro_historico ORDER BY id`).all())
        .results;
      expect(histDepois).toEqual(histAntes); // versões antigas intactas
      // o histórico continua imutável e a tabela nova recusa estados desconhecidos
      await expect(
        db.prepare(`UPDATE registro_historico SET dados = '{}' WHERE id = 'h0'`).run(),
      ).rejects.toThrow(/HISTORICO_IMUTAVEL/);
      await expect(
        db.prepare(`UPDATE conteudos SET status = 'planejado' WHERE id = 'c0'`).run(),
      ).rejects.toThrow();
    } finally {
      await b.fechar();
    }
  });
});
