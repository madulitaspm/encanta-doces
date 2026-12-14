import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/http/app';
import type { Env } from '../src/config';
import { criarBancoSemeado, type BancoTeste } from './d1';

const ORIGEM = 'https://encanta.exemplo.workers.dev';
const SENHA = 'abc123xyz';
let banco: BancoTeste | undefined;
afterEach(async () => {
  await banco?.fechar();
  banco = undefined;
});

async function montar() {
  banco = await criarBancoSemeado();
  const env: Env = {
    DB: banco.db,
    APP_ENV: 'test',
    AUTH_MODE: 'sessao',
    ACESSO_ORIGEM: ORIGEM,
    AI_PROVIDER: 'nenhum',
  };
  let agora = 1_800_000_000_000;
  const app = criarApp(() => agora);
  const req = (caminho: string, corpo?: unknown, cookie?: string, metodo?: string) =>
    Promise.resolve(
      app.request(
        caminho,
        {
          method: metodo ?? (corpo === undefined ? 'GET' : 'POST'),
          headers: {
            'content-type': 'application/json',
            origin: ORIGEM,
            'cf-connecting-ip': '203.0.113.9',
            ...(cookie ? { cookie } : {}),
          },
          ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
        },
        env,
      ),
    );
  const conta = async (email: string) => {
    const r = await req('/api/acesso/cadastro', { nome: 'Pessoa Teste', email, senha: SENHA });
    expect(r.status).toBe(201);
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0]!;
    const emp = await banco!.db
      .prepare(`SELECT empresa_id AS e FROM usuarios WHERE identificador = ?`)
      .bind(email)
      .first<{ e: string }>();
    return { cookie, empresa: emp?.e };
  };
  return { db: banco.db, req, conta, avancar: (ms: number) => (agora += ms) };
}

/** Receita (2 ingredientes, 2 etapas) e produção planejada da empresa, por SQL direto de teste. */
async function semear(db: D1Database, empresa: string, sufixo: string) {
  const r = `r${sufixo}`;
  const v = `v${sufixo}`;
  const p = `prod${sufixo}`;
  await db.batch([
    db
      .prepare(
        `INSERT INTO insumos (id, empresa_id, nome, nome_normalizado, tipo, dimensao, criado_em) VALUES (?, ?, 'Ovos', ?, 'ingrediente', 'unidade', 0)`,
      )
      .bind(`ovo${sufixo}`, empresa, `ovos${sufixo}`),
    db
      .prepare(
        `INSERT INTO insumos (id, empresa_id, nome, nome_normalizado, tipo, dimensao, criado_em) VALUES (?, ?, 'Farinha', ?, 'ingrediente', 'massa', 0)`,
      )
      .bind(`far${sufixo}`, empresa, `farinha${sufixo}`),
    db
      .prepare(
        `INSERT INTO receitas (id, empresa_id, nome, nome_normalizado, criado_em) VALUES (?, ?, 'Bolo', ?, 0)`,
      )
      .bind(r, empresa, `bolo${sufixo}`),
    db
      .prepare(
        `INSERT INTO receita_versoes (id, empresa_id, receita_id, numero, preparo, preparo_qualidade, rendimento_unidades, rendimento_qualidade,
         tempo_qualidade, perda_qualidade, energia_qualidade, qtd_itens, status, proposta_id, criada_em)
       VALUES (?, ?, ?, 1, 'Misturar tudo' || char(10) || 'Levar ao forno', 'confirmado', 10, 'confirmado', 'a_confirmar', 'a_confirmar', 'a_confirmar', 2, 'vigente', 'p', 0)`,
      )
      .bind(v, empresa, r),
    db
      .prepare(
        `INSERT INTO receita_itens (id, empresa_id, receita_versao_id, insumo_id, ordem, quantidade_milesimos, dimensao) VALUES (?, ?, ?, ?, 1, 4000, 'unidade')`,
      )
      .bind(`ri1${sufixo}`, empresa, v, `ovo${sufixo}`),
    db
      .prepare(
        `INSERT INTO receita_itens (id, empresa_id, receita_versao_id, insumo_id, ordem, quantidade_milesimos, dimensao) VALUES (?, ?, ?, ?, 2, 300000, 'massa')`,
      )
      .bind(`ri2${sufixo}`, empresa, v, `far${sufixo}`),
    db
      .prepare(
        `INSERT INTO producoes (id, empresa_id, receita_versao_id, unidades_planejadas, data_planejada, estado, versao, criado_em)
       VALUES (?, ?, ?, 10, '2026-12-20', 'planejada', 1, 0)`,
      )
      .bind(p, empresa, v),
  ]);
  return p;
}

describe('execução da produção (Operação)', () => {
  it('nasce da receita vigente: ingredientes e etapas; uma execução aberta por produção', async () => {
    const m = await montar();
    const a = await m.conta('a@exemplo.com');
    const prod = await semear(m.db, a.empresa!, 'a');
    const r = await m.req('/api/producao/execucoes', { producao_id: prod }, a.cookie);
    expect(r.status).toBe(201);
    const e = (await r.json()) as {
      id: string;
      estado: string;
      itens: { tipo: string; rotulo: string }[];
    };
    expect(e.estado).toBe('em_andamento');
    expect(e.itens.filter((i) => i.tipo === 'ingrediente').map((i) => i.rotulo)).toEqual([
      'Ovos',
      'Farinha',
    ]);
    expect(e.itens.filter((i) => i.tipo === 'preparo').map((i) => i.rotulo)).toEqual([
      'Misturar tudo',
      'Levar ao forno',
    ]);
    const dup = await m.req('/api/producao/execucoes', { producao_id: prod }, a.cookie);
    expect(dup.status).toBe(409);
  });

  it('tempo do servidor: ativo e pausado não se contam em dobro; pausar/retomar são idempotentes', async () => {
    const m = await montar();
    const a = await m.conta('a@exemplo.com');
    const prod = await semear(m.db, a.empresa!, 'a');
    const e = (await (
      await m.req('/api/producao/execucoes', { producao_id: prod }, a.cookie)
    ).json()) as { id: string };
    m.avancar(60_000);
    await m.req(`/api/producao/execucoes/${e.id}/pausar`, {}, a.cookie);
    m.avancar(5_000);
    const p2 = await m.req(`/api/producao/execucoes/${e.id}/pausar`, {}, a.cookie); // repetido: não muda
    expect(p2.status).toBe(200);
    m.avancar(25_000);
    await m.req(`/api/producao/execucoes/${e.id}/retomar`, {}, a.cookie);
    await m.req(`/api/producao/execucoes/${e.id}/retomar`, {}, a.cookie);
    m.avancar(10_000);
    const fim = await m.req(
      `/api/producao/execucoes/${e.id}/finalizar`,
      { unidades_reais: 9, perdas_unidades: 1, observacoes: 'ok' },
      a.cookie,
    );
    const f = (await fim.json()) as {
      estado: string;
      tempo_ativo_ms: number;
      tempo_pausado_ms: number;
      unidades_reais: number;
    };
    expect(f.estado).toBe('finalizada');
    expect(f.tempo_ativo_ms).toBe(70_000);
    expect(f.tempo_pausado_ms).toBe(30_000);
    expect(f.unidades_reais).toBe(9);
    // Encerrada: nada mais muda (nem o tempo).
    m.avancar(99_000);
    expect((await m.req(`/api/producao/execucoes/${e.id}/pausar`, {}, a.cookie)).status).toBe(409);
    const depois = (await (
      await m.req(`/api/producao/execucoes/${e.id}`, undefined, a.cookie)
    ).json()) as { tempo_ativo_ms: number };
    expect(depois.tempo_ativo_ms).toBe(70_000);
  });

  it('checklist: confirma com a quantidade realmente usada, desfaz e NÃO movimenta estoque', async () => {
    const m = await montar();
    const a = await m.conta('a@exemplo.com');
    const prod = await semear(m.db, a.empresa!, 'a');
    await m.db.batch(
      [
        ['lote-ovo', 'ovoa', 20000],
        ['lote-far', 'fara', 2_000_000],
      ].map(([id, ins, saldo]) =>
        m.db
          .prepare(
            `INSERT INTO lotes (id, empresa_id, item_tipo, insumo_id, origem_tipo, validade, validade_status, conservacao_status, estado, saldo_milesimos, criado_em)
             VALUES (?, ?, 'insumo', ?, 'ajuste', '2030-01-01', 'confirmada', 'adequada', 'disponivel', ?, 0)`,
          )
          .bind(id, a.empresa!, ins, saldo),
      ),
    );
    const e = (await (
      await m.req('/api/producao/execucoes', { producao_id: prod }, a.cookie)
    ).json()) as { id: string };
    const antes = await m.db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM movimentos_estoque) AS mv, (SELECT COUNT(*) FROM reservas) AS rs`,
      )
      .first<{ mv: number; rs: number }>();
    const marca = await m.req(
      `/api/producao/execucoes/${e.id}/itens/ingrediente/1`,
      { marcado: true, quantidade_usada_milesimos: 3000 },
      a.cookie,
    );
    const d = (await marca.json()) as {
      itens: {
        tipo: string;
        ordem: number;
        confirmado: number;
        quantidade_usada_milesimos: number | null;
      }[];
    };
    expect(d.itens.find((i) => i.tipo === 'ingrediente' && i.ordem === 1)).toMatchObject({
      confirmado: 1,
      quantidade_usada_milesimos: 3000,
    });
    // Sem informar, vale a quantidade prevista pela receita.
    const marca2 = (await (
      await m.req(
        `/api/producao/execucoes/${e.id}/itens/ingrediente/2`,
        { marcado: true },
        a.cookie,
      )
    ).json()) as typeof d;
    expect(
      marca2.itens.find((i) => i.tipo === 'ingrediente' && i.ordem === 2)
        ?.quantidade_usada_milesimos,
    ).toBe(300_000);
    const desfeita = (await (
      await m.req(
        `/api/producao/execucoes/${e.id}/itens/ingrediente/1`,
        { marcado: false },
        a.cookie,
      )
    ).json()) as typeof d;
    expect(desfeita.itens.find((i) => i.tipo === 'ingrediente' && i.ordem === 1)).toMatchObject({
      confirmado: 0,
      quantidade_usada_milesimos: null,
    });
    // Etapa de preparo não aceita quantidade.
    expect(
      (
        await m.req(
          `/api/producao/execucoes/${e.id}/itens/preparo/1`,
          { marcado: true, quantidade_usada_milesimos: 1 },
          a.cookie,
        )
      ).status,
    ).toBe(400);
    const depois = await m.db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM movimentos_estoque) AS mv, (SELECT COUNT(*) FROM reservas) AS rs`,
      )
      .first<{ mv: number; rs: number }>();
    expect(depois).toEqual(antes);
  });

  it('saldo do Estoque mostra o comprometido (derivado do checklist) sem baixa nem reserva; desfazer e finalizar zeram', async () => {
    const m = await montar();
    const a = await m.conta('a@exemplo.com');
    const prod = await semear(m.db, a.empresa!, 'a');
    await m.db
      .prepare(
        `INSERT INTO lotes (id, empresa_id, item_tipo, insumo_id, origem_tipo, validade, validade_status, conservacao_status, estado, saldo_milesimos, criado_em)
         VALUES ('lote-ovo', ?, 'insumo', 'ovoa', 'ajuste', '2030-01-01', 'confirmada', 'adequada', 'disponivel', 20000, 0)`,
      )
      .bind(a.empresa!)
      .run();
    const e = (await (
      await m.req('/api/producao/execucoes', { producao_id: prod }, a.cookie)
    ).json()) as { id: string };
    const lerOvos = async () => {
      const r = (await (await m.req('/api/estoque', undefined, a.cookie)).json()) as {
        itens: { item_id: string; fisico_milesimos: number; comprometido_milesimos: number }[];
      };
      return r.itens.find((i) => i.item_id === 'ovoa');
    };
    expect(await lerOvos()).toMatchObject({ fisico_milesimos: 20000, comprometido_milesimos: 0 });
    await m.req(
      `/api/producao/execucoes/${e.id}/itens/ingrediente/1`,
      { marcado: true, quantidade_usada_milesimos: 4000 },
      a.cookie,
    );
    // Físico intacto; 4 ovos aparecem como comprometidos (disponível 16); nenhum movimento nem reserva.
    expect(await lerOvos()).toMatchObject({
      fisico_milesimos: 20000,
      comprometido_milesimos: 4000,
    });
    await m.req(
      `/api/producao/execucoes/${e.id}/itens/ingrediente/1`,
      { marcado: false },
      a.cookie,
    );
    expect(await lerOvos()).toMatchObject({ comprometido_milesimos: 0 });
    await m.req(
      `/api/producao/execucoes/${e.id}/itens/ingrediente/1`,
      { marcado: true, quantidade_usada_milesimos: 4000 },
      a.cookie,
    );
    await m.req(`/api/producao/execucoes/${e.id}/cancelar`, {}, a.cookie);
    expect(await lerOvos()).toMatchObject({ fisico_milesimos: 20000, comprometido_milesimos: 0 });
    const reservas = await m.db
      .prepare('SELECT COUNT(*) AS n FROM reservas')
      .first<{ n: number }>();
    expect(reservas?.n).toBe(0);
  });

  it('só produção PLANEJADA e só da própria empresa; histórico lista a execução', async () => {
    const m = await montar();
    const a = await m.conta('a@exemplo.com');
    const b = await m.conta('b@exemplo.com');
    const prodA = await semear(m.db, a.empresa!, 'a');
    // Outra empresa não inicia nem lê a execução desta.
    expect((await m.req('/api/producao/execucoes', { producao_id: prodA }, b.cookie)).status).toBe(
      404,
    );
    const e = (await (
      await m.req('/api/producao/execucoes', { producao_id: prodA }, a.cookie)
    ).json()) as { id: string };
    expect((await m.req(`/api/producao/execucoes/${e.id}`, undefined, b.cookie)).status).toBe(404);
    expect(
      (await m.req(`/api/producao/execucoes/${e.id}/finalizar`, { unidades_reais: 1 }, b.cookie))
        .status,
    ).toBe(404);
    const lista = (await (await m.req('/api/producao/execucoes', undefined, a.cookie)).json()) as {
      execucoes: { id: string }[];
    };
    expect(lista.execucoes.map((x) => x.id)).toEqual([e.id]);
    const listaB = (await (await m.req('/api/producao/execucoes', undefined, b.cookie)).json()) as {
      execucoes: unknown[];
    };
    expect(listaB.execucoes).toEqual([]);
    // Cancelar libera nova execução da mesma produção; histórico nunca é apagado.
    await m.req(`/api/producao/execucoes/${e.id}/cancelar`, {}, a.cookie);
    expect((await m.req('/api/producao/execucoes', { producao_id: prodA }, a.cookie)).status).toBe(
      201,
    );
    await expect(
      m.db.prepare(`DELETE FROM producao_execucoes WHERE id = ?`).bind(e.id).run(),
    ).rejects.toThrow();
  });

  it('duas produções não comprometem os mesmos ingredientes; finalizada mantém o comprometido até a produção ser realizada', async () => {
    const m = await montar();
    const a = await m.conta('a@exemplo.com');
    const prod1 = await semear(m.db, a.empresa!, 'a');
    await m.db
      .prepare(
        `INSERT INTO producoes (id, empresa_id, receita_versao_id, unidades_planejadas, data_planejada, estado, versao, criado_em)
         VALUES ('prod2', ?, 'va', 10, '2026-12-21', 'planejada', 1, 0)`,
      )
      .bind(a.empresa!)
      .run();
    await m.db
      .prepare(
        `INSERT INTO lotes (id, empresa_id, item_tipo, insumo_id, origem_tipo, validade, validade_status, conservacao_status, estado, saldo_milesimos, criado_em)
         VALUES ('lote-ovo', ?, 'insumo', 'ovoa', 'ajuste', '2030-01-01', 'confirmada', 'adequada', 'disponivel', 20000, 0)`,
      )
      .bind(a.empresa!)
      .run();
    const e1 = (await (
      await m.req('/api/producao/execucoes', { producao_id: prod1 }, a.cookie)
    ).json()) as { id: string };
    const e2 = (await (
      await m.req('/api/producao/execucoes', { producao_id: 'prod2' }, a.cookie)
    ).json()) as { id: string };
    const marcar = (id: string, q: number) =>
      m.req(
        `/api/producao/execucoes/${id}/itens/ingrediente/1`,
        { marcado: true, quantidade_usada_milesimos: q },
        a.cookie,
      );
    const ovos = async () =>
      (
        (await (await m.req('/api/estoque', undefined, a.cookie)).json()) as {
          itens: Record<string, number | string>[];
        }
      ).itens.find((i) => i.item_id === 'ovoa');
    expect((await marcar(e1.id, 15000)).status).toBe(200);
    // A segunda produção não pode comprometer 6 (restam 5): 409 e nada muda.
    expect((await marcar(e2.id, 6000)).status).toBe(409);
    expect(await ovos()).toMatchObject({
      fisico_milesimos: 20000,
      comprometido_milesimos: 15000,
      disponivel_milesimos: 5000,
    });
    expect((await marcar(e2.id, 5000)).status).toBe(200);
    expect(await ovos()).toMatchObject({ comprometido_milesimos: 20000, disponivel_milesimos: 0 });
    // Finalizar o temporizador NÃO libera: a produção segue planejada (consumo pendente de aprovação).
    await m.req(`/api/producao/execucoes/${e1.id}/finalizar`, { unidades_reais: 10 }, a.cookie);
    expect(await ovos()).toMatchObject({ comprometido_milesimos: 20000 });
    // Quando a produção é realizada, o consumo físico (mecanismo existente) assume: sem contar duas vezes.
    await m.db
      .prepare(
        `UPDATE producoes SET estado = 'realizada', versao = 2, unidades_produzidas = 10, evidencia = 'teste' WHERE id = ?`,
      )
      .bind(prod1)
      .run();
    // (A baixa física é feita pelo mecanismo existente na aprovação; aqui só se prova que o comprometido
    // da produção realizada deixa de contar, sem criar movimento nem reserva.)
    expect(await ovos()).toMatchObject({
      fisico_milesimos: 20000,
      comprometido_milesimos: 5000,
      disponivel_milesimos: 15000,
    });
    // Nenhuma reserva de lote nem movimento foi criado pelo checklist.
    const n = await m.db
      .prepare(
        'SELECT (SELECT COUNT(*) FROM reservas) AS r, (SELECT COUNT(*) FROM movimentos_estoque) AS mv',
      )
      .first<{ r: number; mv: number }>();
    expect(n).toEqual({ r: 0, mv: 0 });
  });

  it('marcações simultâneas na disputa pelo mesmo ingrediente: só uma passa; cancelar a produção libera; lote vencido não conta; outra empresa não interfere', async () => {
    const m = await montar();
    const a = await m.conta('a@exemplo.com');
    const b = await m.conta('b@exemplo.com');
    const prod1 = await semear(m.db, a.empresa!, 'a');
    await semear(m.db, b.empresa!, 'b');
    await m.db
      .prepare(
        `INSERT INTO producoes (id, empresa_id, receita_versao_id, unidades_planejadas, data_planejada, estado, versao, criado_em)
         VALUES ('prod2', ?, 'va', 10, '2026-12-21', 'planejada', 1, 0)`,
      )
      .bind(a.empresa!)
      .run();
    const lote = (id: string, empresa: string, insumo: string, validade: string, saldo: number) =>
      m.db
        .prepare(
          `INSERT INTO lotes (id, empresa_id, item_tipo, insumo_id, origem_tipo, validade, validade_status, conservacao_status, estado, saldo_milesimos, criado_em)
           VALUES (?, ?, 'insumo', ?, 'ajuste', ?, 'confirmada', 'adequada', 'disponivel', ?, 0)`,
        )
        .bind(id, empresa, insumo, validade, saldo)
        .run();
    await lote('ovos-a', a.empresa!, 'ovoa', '2030-01-01', 10000);
    // Lote vencido (2020) do mesmo insumo: não entra no disponível.
    await lote('ovos-velho', a.empresa!, 'ovoa', '2020-01-01', 50000);
    // A outra empresa tem o seu próprio estoque e não vê nem consome o da empresa A.
    await lote('ovos-b', b.empresa!, 'ovob', '2030-01-01', 3000);
    const iniciar = async (cookie: string, producao: string) =>
      (
        (await (
          await m.req('/api/producao/execucoes', { producao_id: producao }, cookie)
        ).json()) as {
          id: string;
        }
      ).id;
    const e1 = await iniciar(a.cookie, prod1);
    const e2 = await iniciar(a.cookie, 'prod2');
    const marcar = (cookie: string, id: string, q: number) =>
      m.req(
        `/api/producao/execucoes/${id}/itens/ingrediente/1`,
        { marcado: true, quantidade_usada_milesimos: q },
        cookie,
      );
    const comprometido = async (cookie: string, item: string) =>
      (
        (await (await m.req('/api/estoque', undefined, cookie)).json()) as {
          itens: Record<string, number | string>[];
        }
      ).itens.find((i) => i.item_id === item);
    // Disputa real: duas marcações de 6 sobre 10 disponíveis, disparadas juntas.
    const [r1, r2] = await Promise.all([marcar(a.cookie, e1, 6000), marcar(a.cookie, e2, 6000)]);
    const aceitas = [r1.status, r2.status].filter((x) => x === 200).length;
    // Invariante de segurança: nunca as duas. Em corrida exata o servidor pode recusar as duas (e pedir nova tentativa).
    expect(aceitas).toBeLessThanOrEqual(1);
    expect([r1.status, r2.status].every((x) => x === 200 || x === 409)).toBe(true);
    expect(await comprometido(a.cookie, 'ovoa')).toMatchObject({
      fisico_milesimos: 60000,
      comprometido_milesimos: 6000 * aceitas,
      disponivel_milesimos: 10000 - 6000 * aceitas,
    });
    if (aceitas === 0) expect((await marcar(a.cookie, e1, 6000)).status).toBe(200);
    // A empresa B continua intacta e vê só o dela.
    expect(await comprometido(b.cookie, 'ovob')).toMatchObject({
      fisico_milesimos: 3000,
      comprometido_milesimos: 0,
    });
    // Desmarcar devolve a quantidade.
    const quem = aceitas === 0 || r1.status === 200 ? e1 : e2;
    await m.req(
      `/api/producao/execucoes/${quem}/itens/ingrediente/1`,
      { marcado: false },
      a.cookie,
    );
    expect(await comprometido(a.cookie, 'ovoa')).toMatchObject({ comprometido_milesimos: 0 });
    // Marca de novo e cancela a PRODUÇÃO: o comprometido some sem baixa.
    expect((await marcar(a.cookie, quem, 6000)).status).toBe(200);
    await m.db
      .prepare(`UPDATE producoes SET estado = 'cancelada', versao = 2 WHERE id = ?`)
      .bind(quem === e1 ? prod1 : 'prod2')
      .run();
    expect(await comprometido(a.cookie, 'ovoa')).toMatchObject({ comprometido_milesimos: 0 });
    const saldos = await m.db
      .prepare(`SELECT id, saldo_milesimos AS s FROM lotes WHERE empresa_id = ? ORDER BY id`)
      .bind(a.empresa!)
      .all<{ id: string; s: number }>();
    expect(saldos.results).toEqual([
      { id: 'ovos-a', s: 10000 },
      { id: 'ovos-velho', s: 50000 },
    ]);
  });
});
