/**
 * Spike do D1 (Fase 01) — executado em D1 LOCAL (workerd via Miniflare).
 * Demonstra atomicidade, rollback, guardas de versão/existência, concorrência,
 * idempotência, outbox e fila de tarefas com lease e retomada.
 * Rastreabilidade: RNF-04, RNF-05, RNF-11, T-11, T-12; condicionantes 1, 2 e 5 da Auditoria 002.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarBancoTeste, type BancoTeste } from '../test/d1';
import { executarLote, guardaVersao, registroEfeito } from '../src/db/lote';
import {
  enfileirar,
  processarPendentes,
  reivindicar,
  type Manipulador,
} from '../src/engine/tarefas';

let banco: BancoTeste;
let db: D1Database;

beforeEach(async () => {
  banco = await criarBancoTeste([
    'migrations/0001_fundacao.sql',
    'spike/migrations/0001_spike_negocio.sql',
  ]);
  db = banco.db;
  await db.batch([
    db.prepare(`INSERT INTO spike_produtos VALUES ('p1', 'Bolo de pote (fictício)', 1290, 1)`),
    db.prepare(`INSERT INTO spike_estoque VALUES ('p1', 10)`),
  ]);
});

afterEach(async () => {
  await banco.fechar();
});

const contar = async (tabela: string) =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).first<{ n: number }>())!.n;
const produto = () =>
  db.prepare(`SELECT * FROM spike_produtos WHERE id = 'p1'`).first<{
    preco_centavos: number;
    versao: number;
  }>();
const saldo = async () =>
  (await db.prepare(`SELECT saldo FROM spike_estoque WHERE produto_id = 'p1'`).first<{
    saldo: number;
  }>())!.saldo;

/** Lote típico: guarda de versão, atualização do objeto e efeitos dependentes. */
function loteAlteracaoPreco(versaoEsperada: number, novoPreco: number, idProduto = 'p1') {
  return [
    guardaVersao(db, 'spike_produtos', idProduto, versaoEsperada),
    db
      .prepare(
        `UPDATE spike_produtos SET preco_centavos = ?, versao = versao + 1 WHERE id = ? AND versao = ?`,
      )
      .bind(novoPreco, idProduto, versaoEsperada),
    db
      .prepare(
        `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id)
         VALUES (?, 0, 'usuario', 'teste', 'alterar_preco', 'spike_produtos', ?)`,
      )
      .bind(crypto.randomUUID(), idProduto),
    db
      .prepare(
        `INSERT INTO eventos (id, tipo, objeto_tipo, objeto_id, objeto_versao, correlacao_id, criado_em)
         VALUES (?, 'preco.alterado', 'produto', ?, ?, 'c1', 0)`,
      )
      .bind(crypto.randomUUID(), idProduto, versaoEsperada + 1),
  ];
}

describe('S-01 atomicidade e rollback', () => {
  it('reverte todas as instruções quando a última falha', async () => {
    const r = await executarLote(db, [
      db.prepare(`UPDATE spike_produtos SET preco_centavos = 1390 WHERE id = 'p1'`),
      db.prepare(`INSERT INTO spike_movimentos VALUES ('m1', 'p1', 'entrada', 1, 5)`),
      db.prepare(`INSERT INTO spike_movimentos VALUES ('m2', 'p1', 'entrada', 1, 0)`), // CHECK quantidade > 0
    ]);
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.motivo).toBe('RESTRICAO');
    expect((await produto())!.preco_centavos).toBe(1290);
    expect(await contar('spike_movimentos')).toBe(0);
  });
});

describe('S-02 guarda de versão correta', () => {
  it('confirma objeto e efeitos dependentes e incrementa a versão uma vez', async () => {
    const r = await executarLote(db, loteAlteracaoPreco(1, 1390));
    expect(r.ok).toBe(true);
    expect(await produto()).toMatchObject({ preco_centavos: 1390, versao: 2 });
    expect(await contar('auditoria')).toBe(1);
    expect(await contar('eventos')).toBe(1);
    expect(await contar('_guarda')).toBe(0);
  });
});

describe('S-03 guarda com versão incorreta', () => {
  it('UPDATE condicionado sem guarda afeta 0 linhas e NÃO gera erro (risco documentado)', async () => {
    const r = await db
      .prepare(`UPDATE spike_produtos SET preco_centavos = 1 WHERE id = 'p1' AND versao = 99`)
      .run();
    expect(r.success).toBe(true);
    expect(r.meta.changes).toBe(0);
  });

  it('sem guarda, efeitos dependentes seriam confirmados mesmo com versão errada', async () => {
    const semGuarda = loteAlteracaoPreco(99, 1).slice(1);
    const r = await executarLote(db, semGuarda);
    expect(r.ok).toBe(true);
    expect((await produto())!.preco_centavos).toBe(1290); // objeto intacto
    expect(await contar('auditoria')).toBe(1); // ...mas efeito dependente indevido persistiu
  });

  it('com guarda, aborta o lote e nenhum efeito dependente persiste', async () => {
    const r = await executarLote(db, loteAlteracaoPreco(99, 1));
    expect(r).toMatchObject({ ok: false, motivo: 'GUARDA_FALHOU' });
    expect(await produto()).toMatchObject({ preco_centavos: 1290, versao: 1 });
    expect(await contar('auditoria')).toBe(0);
    expect(await contar('eventos')).toBe(0);
  });

  it('versão antiga após uma alteração válida é rejeitada (aprovação antiga — T-11)', async () => {
    expect((await executarLote(db, loteAlteracaoPreco(1, 1390))).ok).toBe(true);
    const antiga = await executarLote(db, loteAlteracaoPreco(1, 1490));
    expect(antiga).toMatchObject({ ok: false, motivo: 'GUARDA_FALHOU' });
    expect(await produto()).toMatchObject({ preco_centavos: 1390, versao: 2 });
    expect(await contar('eventos')).toBe(1);
  });
});

describe('S-10 guarda quando o registro não existe (condicionante 1)', () => {
  it('aborta o lote e nenhum efeito dependente persiste', async () => {
    const r = await executarLote(db, loteAlteracaoPreco(1, 1390, 'inexistente'));
    expect(r).toMatchObject({ ok: false, motivo: 'GUARDA_FALHOU' });
    expect(await contar('auditoria')).toBe(0);
    expect(await contar('eventos')).toBe(0);
  });

  it('id inexistente com versão 0 ou negativa também aborta', async () => {
    for (const v of [0, -1]) {
      expect(await executarLote(db, loteAlteracaoPreco(v, 1, 'inexistente'))).toMatchObject({
        ok: false,
        motivo: 'GUARDA_FALHOU',
      });
    }
    expect(await contar('auditoria')).toBe(0);
  });

  it('rejeita nome de tabela fora do padrão de identificador', () => {
    expect(() => guardaVersao(db, 'x; DROP TABLE auditoria', 'p1', 1)).toThrow();
  });
});

describe('S-04 concorrência otimista', () => {
  it('duas aprovações simultâneas na mesma versão: exatamente uma vence', async () => {
    const [a, b] = await Promise.all([
      executarLote(db, loteAlteracaoPreco(1, 1390)),
      executarLote(db, loteAlteracaoPreco(1, 1490)),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const perdedor = a.ok ? b : a;
    expect(perdedor).toMatchObject({ ok: false, motivo: 'GUARDA_FALHOU' });
    expect((await produto())!.versao).toBe(2);
    expect(await contar('eventos')).toBe(1);
    expect(await contar('auditoria')).toBe(1);
  });

  it('dez tentativas concorrentes: uma vence, nove são rejeitadas', async () => {
    const r = await Promise.all(
      Array.from({ length: 10 }, (_, i) => executarLote(db, loteAlteracaoPreco(1, 1300 + i))),
    );
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(await contar('eventos')).toBe(1);
  });
});

describe('S-05 idempotência de efeitos', () => {
  const baixa = (chave: string) => [
    registroEfeito(db, chave, null, 0),
    db.prepare(`INSERT INTO spike_movimentos VALUES (?, 'p1', 'saida', -1, 2)`).bind(chave),
    db.prepare(`UPDATE spike_estoque SET saldo = saldo - 2 WHERE produto_id = 'p1'`),
  ];

  it('reexecução (duplo clique / retry) não duplica efeitos', async () => {
    expect((await executarLote(db, baixa('venda:v1:baixa:p1:v1'))).ok).toBe(true);
    const repetida = await executarLote(db, baixa('venda:v1:baixa:p1:v1'));
    expect(repetida).toMatchObject({ ok: false, motivo: 'EFEITO_JA_EXECUTADO' });
    expect(await saldo()).toBe(8);
    expect(await contar('spike_movimentos')).toBe(1);
  });

  it('execuções simultâneas do mesmo efeito: apenas uma é confirmada', async () => {
    const r = await Promise.all(
      Array.from({ length: 5 }, () => executarLote(db, baixa('venda:v2:baixa:p1:v1'))),
    );
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(await saldo()).toBe(8);
  });

  it('operações legítimas semelhantes com chaves distintas são ambas registradas', async () => {
    expect((await executarLote(db, baixa('venda:v3:baixa:p1:v1'))).ok).toBe(true);
    expect((await executarLote(db, baixa('venda:v4:baixa:p1:v1'))).ok).toBe(true);
    expect(await saldo()).toBe(6);
  });
});

describe('S-07 estoque negativo', () => {
  it('lote que deixaria saldo negativo é rejeitado por completo', async () => {
    const r = await executarLote(db, [
      registroEfeito(db, 'venda:v9', null, 0),
      db.prepare(`INSERT INTO spike_movimentos VALUES ('m9', 'p1', 'saida', -1, 11)`),
      db.prepare(`UPDATE spike_estoque SET saldo = saldo - 11 WHERE produto_id = 'p1'`),
    ]);
    expect(r).toMatchObject({ ok: false, motivo: 'RESTRICAO' });
    expect(await saldo()).toBe(10);
    expect(await contar('spike_movimentos')).toBe(0);
    expect(await contar('execucoes_efeitos')).toBe(0);
  });
});

describe('S-08 auditoria append-only', () => {
  it('UPDATE e DELETE na auditoria são bloqueados', async () => {
    await executarLote(db, loteAlteracaoPreco(1, 1390));
    const upd = await executarLote(db, [db.prepare(`UPDATE auditoria SET acao = 'x'`)]);
    const del = await executarLote(db, [db.prepare(`DELETE FROM auditoria`)]);
    expect(upd).toMatchObject({ ok: false, motivo: 'RESTRICAO' });
    expect(del).toMatchObject({ ok: false, motivo: 'RESTRICAO' });
    expect(await contar('auditoria')).toBe(1);
  });
});

describe('S-09 outbox transacional', () => {
  it('mudança de estado e evento persistem juntos ou nenhum persiste', async () => {
    const lote = loteAlteracaoPreco(1, 1390);
    lote.push(db.prepare(`INSERT INTO spike_movimentos VALUES ('mx', 'p1', 'entrada', 1, -5)`));
    expect((await executarLote(db, lote)).ok).toBe(false);
    expect((await produto())!.versao).toBe(1);
    expect(await contar('eventos')).toBe(0);
  });

  it('profundidade de evento acima do limite é rejeitada (anti-loop)', async () => {
    const r = await executarLote(db, [
      db.prepare(
        `INSERT INTO eventos (id, tipo, objeto_tipo, objeto_id, objeto_versao, correlacao_id, profundidade, criado_em)
         VALUES ('e1', 't', 'o', 'p1', 1, 'c', 9, 0)`,
      ),
    ]);
    expect(r).toMatchObject({ ok: false, motivo: 'RESTRICAO' });
  });
});

describe('S-06 e S-11/S-12 fila de tarefas (condicionantes 2 e 5)', () => {
  let relogio = 1_000_000;
  const agora = () => relogio;

  const baixaEmTresPassos =
    (falharNoPasso?: number): Manipulador =>
    async (ctx) => {
      for (const passo of [1, 2, 3]) {
        if (passo === falharNoPasso) throw new Error(`interrupção simulada no passo ${passo}`);
        await ctx.efeito(`${ctx.tarefa.id}:passo:${passo}`, [
          db
            .prepare(`INSERT INTO spike_movimentos VALUES (?, 'p1', 'saida', -1, 1)`)
            .bind(`${ctx.tarefa.id}-${passo}`),
          db.prepare(`UPDATE spike_estoque SET saldo = saldo - 1 WHERE produto_id = 'p1'`),
        ]);
      }
    };

  beforeEach(() => {
    relogio = 1_000_000;
  });

  it('S-06 falha no passo 2 de 3; retomada executa cada passo exatamente uma vez', async () => {
    await enfileirar(db, { id: 't1', tipo: 'baixa' }, agora());
    const r1 = await processarPendentes({
      db,
      dono: 'exec-A',
      agora,
      manipuladores: { baixa: baixaEmTresPassos(2) },
      backoffBaseMs: 1000,
    });
    expect(r1.falhas).toEqual(['t1']);
    expect(await saldo()).toBe(9); // só o passo 1
    relogio += 1000;
    const r2 = await processarPendentes({
      db,
      dono: 'exec-B',
      agora,
      manipuladores: { baixa: baixaEmTresPassos() },
    });
    expect(r2.concluidas).toEqual(['t1']);
    expect(await saldo()).toBe(7); // passos 1, 2 e 3 uma vez cada
    expect(await contar('spike_movimentos')).toBe(3);
  });

  it('S-11 reivindicação simultânea: um único executor obtém o lease', async () => {
    await enfileirar(db, { id: 't2', tipo: 'baixa' }, agora());
    const r = await Promise.all(
      ['A', 'B', 'C', 'D', 'E'].map((d) => reivindicar(db, 't2', `exec-${d}`, agora(), 60_000)),
    );
    expect(r.filter(Boolean)).toHaveLength(1);
  });

  it('S-11 dois processadores concorrentes não executam a mesma tarefa duas vezes', async () => {
    for (const id of ['a', 'b', 'c']) await enfileirar(db, { id, tipo: 'baixa' }, agora());
    const op = (dono: string) =>
      processarPendentes({ db, dono, agora, manipuladores: { baixa: baixaEmTresPassos() } });
    const [x, y] = await Promise.all([op('exec-X'), op('exec-Y')]);
    expect([...x.concluidas, ...y.concluidas].sort()).toEqual(['a', 'b', 'c']);
    expect(await saldo()).toBe(1); // 3 tarefas × 3 passos
  });

  it('S-12 executor interrompido (lease expira) é retomado sem duplicar efeitos', async () => {
    await enfileirar(db, { id: 't3', tipo: 'baixa' }, agora());
    const zumbi = await reivindicar(db, 't3', 'exec-zumbi', agora(), 5_000);
    expect(zumbi).not.toBeNull();
    // o zumbi gravou o passo 1 e "morreu"
    await executarLote(db, [
      registroEfeito(db, 't3:passo:1', 't3', agora()),
      db.prepare(`INSERT INTO spike_movimentos VALUES ('t3-1', 'p1', 'saida', -1, 1)`),
      db.prepare(`UPDATE spike_estoque SET saldo = saldo - 1 WHERE produto_id = 'p1'`),
    ]);
    // antes de expirar, ninguém mais pode pegar a tarefa
    expect(await reivindicar(db, 't3', 'exec-novo', agora() + 1_000, 60_000)).toBeNull();
    relogio += 10_000;
    const r = await processarPendentes({
      db,
      dono: 'exec-novo',
      agora,
      manipuladores: { baixa: baixaEmTresPassos() },
    });
    expect(r.concluidas).toEqual(['t3']);
    expect(await saldo()).toBe(7);
    const t = await db.prepare(`SELECT status, tentativas FROM tarefas WHERE id='t3'`).first();
    expect(t).toMatchObject({ status: 'concluida', tentativas: 2 });
  });

  it('S-12 executor com lease perdido não confirma efeitos nem conclui a tarefa', async () => {
    await enfileirar(db, { id: 't4', tipo: 'baixa' }, agora());
    const zumbi = (await reivindicar(db, 't4', 'exec-zumbi', agora(), 5_000))!;
    relogio += 10_000;
    expect(await reivindicar(db, 't4', 'exec-novo', agora(), 60_000)).not.toBeNull();
    // zumbi tenta gravar um efeito com sua posse antiga
    const r = await executarLote(db, [
      db
        .prepare(
          `INSERT INTO _guarda (rotulo, ok) VALUES ('lease', (SELECT 1 FROM tarefas WHERE id = ? AND status = 'executando' AND lease_dono = ? AND lease_ate >= ?))`,
        )
        .bind(zumbi.id, 'exec-zumbi', agora()),
      registroEfeito(db, 't4:passo:1', 't4', agora()),
    ]);
    expect(r).toMatchObject({ ok: false, motivo: 'GUARDA_FALHOU' });
    expect(await contar('execucoes_efeitos')).toBe(0);
  });

  it('manipulador que perde o lease no meio é interrompido sem marcar falha', async () => {
    await enfileirar(db, { id: 't5', tipo: 'lento' }, agora());
    const lento: Manipulador = async (ctx) => {
      relogio += 120_000; // lease de 60 s expira durante o trabalho
      await ctx.efeito('t5:passo:1', [
        db.prepare(`UPDATE spike_estoque SET saldo = saldo - 1 WHERE produto_id = 'p1'`),
      ]);
    };
    const r = await processarPendentes({ db, dono: 'A', agora, manipuladores: { lento } });
    expect(r.ignoradas).toEqual(['t5']);
    expect(await saldo()).toBe(10);
    const t = await db.prepare(`SELECT status FROM tarefas WHERE id='t5'`).first();
    expect(t).toMatchObject({ status: 'executando' }); // será retomada pelo próximo ciclo
  });

  it('reenfileirar com a mesma chave de dedupe não duplica a tarefa', async () => {
    const a = await enfileirar(db, { id: 'x1', tipo: 'baixa', chaveDedupe: 'k' }, agora());
    const b = await enfileirar(db, { id: 'x2', tipo: 'baixa', chaveDedupe: 'k' }, agora());
    expect(a).toEqual({ id: 'x1', criada: true });
    expect(b).toEqual({ id: 'x1', criada: false });
    expect(await contar('tarefas')).toBe(1);
  });

  it('falhas repetidas: backoff e estado final "falhou" após o limite', async () => {
    await enfileirar(db, { id: 'f1', tipo: 'quebra', maxTentativas: 2 }, agora());
    const quebra: Manipulador = async () => {
      throw new Error('erro permanente');
    };
    await processarPendentes({
      db,
      dono: 'A',
      agora,
      manipuladores: { quebra },
      backoffBaseMs: 100,
    });
    let t = await db
      .prepare(`SELECT * FROM tarefas WHERE id='f1'`)
      .first<Record<string, unknown>>();
    expect(t).toMatchObject({
      status: 'pendente',
      tentativas: 1,
      proxima_tentativa_em: relogio + 100,
    });
    relogio += 100;
    await processarPendentes({
      db,
      dono: 'A',
      agora,
      manipuladores: { quebra },
      backoffBaseMs: 100,
    });
    t = await db.prepare(`SELECT * FROM tarefas WHERE id='f1'`).first<Record<string, unknown>>();
    expect(t).toMatchObject({ status: 'falhou', tentativas: 2, ultimo_erro: 'erro permanente' });
  });

  it('tipo sem manipulador é registrado como falha, sem perder a tarefa', async () => {
    await enfileirar(db, { id: 'u1', tipo: 'desconhecido' }, agora());
    const r = await processarPendentes({ db, dono: 'A', agora, manipuladores: {} });
    expect(r.falhas).toEqual(['u1']);
    expect(await contar('tarefas')).toBe(1);
  });

  it('respeita limite de quantidade por ciclo', async () => {
    for (const id of ['l1', 'l2', 'l3']) await enfileirar(db, { id, tipo: 'nada' }, agora());
    const r = await processarPendentes({
      db,
      dono: 'A',
      agora,
      limiteTarefas: 2,
      manipuladores: { nada: async () => {} },
    });
    expect(r.concluidas).toHaveLength(2);
  });

  it('respeita orçamento de tempo por ciclo', async () => {
    for (const id of ['o1', 'o2']) await enfileirar(db, { id, tipo: 'demorado' }, agora());
    const demorado: Manipulador = async () => {
      relogio += 5_000;
    };
    const r = await processarPendentes({
      db,
      dono: 'A',
      agora,
      orcamentoMs: 1_000,
      leaseMs: 60_000,
      manipuladores: { demorado },
    });
    expect(r.concluidas).toHaveLength(1);
  });
});
