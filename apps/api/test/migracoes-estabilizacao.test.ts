/**
 * Migração 0014 (estabilização) é ADITIVA: aplica sobre uma base 0013 com conversas e mensagens
 * já gravadas, sem alterá-las; e a restauração de um backup (cópia exata do banco) preserva tudo.
 * Dados FICTÍCIOS.
 */
import { describe, expect, it } from 'vitest';
import { aplicarMigracao, criarBancoTeste, MIGRACOES, semearDev } from './d1';

describe('migração 0014 sobre base 0013 existente', () => {
  it('não altera conversas/mensagens já gravadas e passa a impor os vínculos', async () => {
    const b = await criarBancoTeste(MIGRACOES.filter((x) => x < 'migrations/0014'));
    try {
      const db = b.db;
      await semearDev(db);
      await db.batch([
        db.prepare(
          `INSERT INTO conversas (id, empresa_id, sala, autor_id, criado_em) VALUES ('c1', 'emp-a', 'producao', 'usr-dev-producao', 1)`,
        ),
        db.prepare(
          `INSERT INTO mensagens (id, empresa_id, conversa_id, autor_id, conteudo, criado_em) VALUES ('m1', 'emp-a', 'c1', 'usr-dev-producao', 'antes da 0014', 2)`,
        ),
        // histórico antigo que a 0014 não pode quebrar: várias mensagens sem entrada
        db.prepare(
          `INSERT INTO mensagens (id, empresa_id, conversa_id, autor_id, conteudo, criado_em) VALUES ('m2', 'emp-a', 'c1', 'usr-dev-producao', 'outra', 3)`,
        ),
      ]);
      const antes = await db
        .prepare(`SELECT id, conteudo, entrada_id, criado_em FROM mensagens ORDER BY id`)
        .all();
      await aplicarMigracao(db, 'migrations/0014_conversas_vinculos.sql');
      const depois = await db
        .prepare(`SELECT id, conteudo, entrada_id, criado_em FROM mensagens ORDER BY id`)
        .all();
      expect(depois.results).toEqual(antes.results);
      // a imposição vale daqui em diante
      await expect(
        db
          .prepare(
            `INSERT INTO mensagens (id, empresa_id, conversa_id, autor_id, conteudo, criado_em) VALUES ('m3', 'emp-a', 'c1', 'usr-dev-proprietaria', 'x', 4)`,
          )
          .run(),
      ).rejects.toThrow(/MENSAGEM_DE_OUTRA_PESSOA/);
      // várias mensagens SEM entrada continuam permitidas (índice parcial)
      await db
        .prepare(
          `INSERT INTO mensagens (id, empresa_id, conversa_id, autor_id, conteudo, criado_em) VALUES ('m4', 'emp-a', 'c1', 'usr-dev-producao', 'sem entrada', 5)`,
        )
        .run();
    } finally {
      await b.fechar();
    }
  });

  it('as migrações são aditivas: nenhuma 0013/0014 remove ou reescreve tabela existente', async () => {
    const { readFileSync } = await import('node:fs');
    // Exceção única, autorizada pela proprietária (D02): 0023 reconstrói `conteudos` para trocar o
    // conjunto de estados do calendário, copiando todos os registros (ver teste de preservação abaixo).
    const RECONSTRUCAO_AUTORIZADA = 'migrations/0023_conteudo_calendario_vinculos.sql';
    for (const m of MIGRACOES.filter(
      (x) => x >= 'migrations/0013' && x !== RECONSTRUCAO_AUTORIZADA,
    )) {
      const sql = readFileSync(new URL(`../${m}`, import.meta.url), 'utf8').replace(/--.*$/gm, '');
      expect(sql, m).not.toMatch(/\bDROP\s+(TABLE|COLUMN|INDEX|TRIGGER)\b/i);
      expect(sql, m).not.toMatch(/\bDELETE\s+FROM\b/i);
      expect(sql, m).not.toMatch(/\bUPDATE\s+\w+\s+SET\b/i);
      expect(sql, m).not.toMatch(/ALTER\s+TABLE\s+\w+\s+(DROP|RENAME)\b/i);
    }
  });

  it('0023 só reconstrói `conteudos`, copia todas as linhas e não toca o histórico imutável', async () => {
    const { readFileSync } = await import('node:fs');
    const sql = readFileSync(
      new URL('../migrations/0023_conteudo_calendario_vinculos.sql', import.meta.url),
      'utf8',
    ).replace(/--.*$/gm, '');
    expect(sql).not.toMatch(/\bDELETE\s+FROM\b|\bUPDATE\s+\w+\s+SET\b/i);
    expect(sql).not.toMatch(/registro_historico/);
    expect(sql).toMatch(/INSERT INTO conteudos[\s\S]*FROM conteudos_antigo;/);
    const tabelasRemovidas = [...sql.matchAll(/DROP\s+TABLE\s+(\w+)/gi)].map((x) => x[1]);
    expect(tabelasRemovidas).toEqual(['conteudos_antigo']);
  });
});
