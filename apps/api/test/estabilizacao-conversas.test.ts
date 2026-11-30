import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TEXTO_RECEITA_FICTICIA } from '../src/ai/fixtures-simuladas';
import { tipoPermitidoNaSala, TIPOS_POR_SALA } from '../src/conversas/salas';
import { criarMundo, type Mundo } from './apoio-02a';

/**
 * A018-02 (vínculo sala × guardião × mensagem × entrada × proposta), A018-03 (concorrência,
 * idempotência e atomicidade) e A018-04 (histórico paginado). Dados FICTÍCIOS.
 */
let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const j = (mt: string, c: string, u: string, b?: unknown) => m.req(mt, c, u, b);
const conversa = async (u: string, sala = 'producao') =>
  ((await (await j('POST', '/api/conversas', u, { sala })).json()) as { id: string }).id;
const msg = async (u: string, conv: string, texto: string, chave?: string) => {
  const r = await j('POST', `/api/conversas/${conv}/mensagens`, u, {
    texto,
    ...(chave ? { chave_idempotencia: chave } : {}),
  });
  return { status: r.status, corpo: (await r.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
};
const usuario = async (ident: string) =>
  (await m.db
    .prepare(`SELECT id FROM usuarios WHERE identificador = ?`)
    .bind(ident)
    .first<{ id: string }>())!.id;

describe('A018-02: vínculo sala × mensagem × entrada × proposta', () => {
  it('a entrada nasce LIGADA à mensagem, da mesma autora, na mesma transação', async () => {
    const c = await conversa('dev-producao');
    const r = await msg('dev-producao', c, 'qualquer texto');
    const par = await m.db
      .prepare(
        `SELECT m.autor_id ma, e.autor_id ea, m.entrada_id FROM mensagens m JOIN entradas e ON e.id = m.entrada_id`,
      )
      .first<Record<string, string>>();
    expect(par!.entrada_id).toBe(r.corpo.entrada_id);
    expect(par!.ma).toBe(par!.ea);
  });

  it('o banco recusa encaminhar entrada ou mensagem a outra pessoa, e ligar a mesma entrada a duas mensagens', async () => {
    const prod = await usuario('dev-producao');
    const dona = await usuario('dona');
    const cProd = await conversa('dev-producao');
    const cDona = await conversa('dona', 'planner');
    const eDona = (
      (await (
        await j('POST', '/api/entradas', 'dona', {
          tipo: 'estruturada',
          conteudo: { tipo: 'conta_financeira', nome: 'Conta A018', tipo_conta: 'caixa_fisico' },
        })
      ).json()) as { entrada_id: string }
    ).entrada_id;
    const ins = (id: string, conv: string, autor: string, entrada: string | null) =>
      m.db
        .prepare(
          `INSERT INTO mensagens (id, empresa_id, conversa_id, autor_id, conteudo, entrada_id, criado_em) VALUES (?, 'emp-a', ?, ?, 'x', ?, 1)`,
        )
        .bind(id, conv, autor, entrada)
        .run();
    await expect(ins('m1', cProd, dona, null)).rejects.toThrow(/MENSAGEM_DE_OUTRA_PESSOA/); // mensagem da dona na conversa de Produção
    await expect(ins('m2', cProd, prod, eDona)).rejects.toThrow(/ENTRADA_DE_OUTRA_PESSOA/); // entrada alheia
    await ins('m3', cDona, dona, eDona);
    await expect(ins('m4', cDona, dona, eDona)).rejects.toThrow(/UNIQUE/); // mesma entrada em duas mensagens
  });

  it('a tabela de salas cobre todo tipo de entrada exatamente uma vez (exceto o Planner, que aceita todos)', () => {
    const todos = Object.entries(TIPOS_POR_SALA)
      .filter(([s]) => s !== 'planner')
      .flatMap(([, t]) => t as readonly string[]);
    expect(new Set(todos).size).toBe(todos.length);
    expect(tipoPermitidoNaSala('planner', 'qualquer')).toBe(true);
    expect(tipoPermitidoNaSala('producao', 'receita')).toBe(true);
    expect(tipoPermitidoNaSala('producao', 'recebimento')).toBe(false);
    expect(tipoPermitidoNaSala('vendas', 'receita')).toBe(false);
    expect(tipoPermitidoNaSala('sala-inexistente', 'receita')).toBe(false);
  });

  it('texto interpretado como receita: segue na sala de Produção e no Planner; fora do domínio falha SEM propor nada', async () => {
    const resultado: Record<string, { status: string; erro: string | null; grupos: number }> = {};
    for (const sala of [
      'producao',
      'planner',
      'financeiro',
      'atendimento',
      'vendas',
      'precificacao',
    ]) {
      const c = await conversa('dona', sala);
      const r = await msg('dona', c, `${TEXTO_RECEITA_FICTICIA}`);
      await m.cron(3);
      const e = await m.db
        .prepare(`SELECT status, erro FROM entradas WHERE id = ?`)
        .bind(r.corpo.entrada_id)
        .first<{ status: string; erro: string | null }>();
      const g = await m.contar('grupos_aprovacao', 'entrada_id = ?', r.corpo.entrada_id);
      resultado[sala] = { status: e!.status, erro: e!.erro, grupos: g };
    }
    expect(resultado['producao']).toMatchObject({ status: 'processada', grupos: 1 });
    expect(resultado['planner']).toMatchObject({ status: 'processada', grupos: 1 });
    for (const sala of ['financeiro', 'atendimento', 'vendas', 'precificacao'])
      expect(resultado[sala], sala).toEqual({
        status: 'falhou',
        erro: 'SALA_INCOMPATIVEL',
        grupos: 0,
      });
    expect(await m.contar('propostas', `agente_id = 'financeiro'`)).toBe(0);
  });

  it('a falha por sala aparece à pessoa só como código', async () => {
    const c = await conversa('dona', 'financeiro');
    await msg('dona', c, TEXTO_RECEITA_FICTICIA);
    await m.cron(3);
    const d = JSON.parse(await (await j('GET', `/api/conversas/${c}`, 'dona')).text());
    expect(d.mensagens[0].entrada.entrada).toMatchObject({
      status: 'falhou',
      erro: 'SALA_INCOMPATIVEL',
    });
  });

  it('entrada que NÃO veio de conversa (Informar) não é afetada pelo filtro de sala', async () => {
    const r = await j('POST', '/api/entradas', 'dev-producao', {
      tipo: 'estruturada',
      conteudo: { tipo: 'fornecedor', nome: 'Atacado A018' },
    });
    await m.cron(3);
    const e = await m.db
      .prepare(`SELECT status FROM entradas WHERE id = ?`)
      .bind(((await r.json()) as { entrada_id: string }).entrada_id)
      .first<{ status: string }>();
    expect(e!.status).toBe('processada');
  });
});

describe('A018-03: atomicidade, idempotência e concorrência do envio', () => {
  it('se a mensagem não puder ser gravada, NENHUMA entrada órfã (nem tarefa) fica; o reenvio funciona', async () => {
    const c = await conversa('dev-producao');
    await m.db
      .prepare(
        `CREATE TRIGGER quebra_msg BEFORE INSERT ON mensagens BEGIN SELECT RAISE(ABORT, 'FALHA_SIMULADA'); END`,
      )
      .run();
    const antes = { e: await m.contar('entradas'), t: await m.contar('tarefas') };
    const r = await msg('dev-producao', c, 'texto com falha', 'chave-recupera-01');
    expect(r.status).toBe(500);
    expect({ e: await m.contar('entradas'), t: await m.contar('tarefas') }).toEqual(antes);
    expect(await m.contar('mensagens')).toBe(0);
    await m.db.prepare(`DROP TRIGGER quebra_msg`).run();
    const ok = await msg('dev-producao', c, 'texto com falha', 'chave-recupera-01');
    expect(ok.status).toBe(202);
    expect([await m.contar('mensagens'), await m.contar('entradas')]).toEqual([1, 1]);
  });

  it('6 envios SIMULTÂNEOS com a mesma chave: 1 mensagem, 1 entrada, todos devolvem a mesma entrada, sem erro', async () => {
    const c = await conversa('dev-producao');
    const rs = await Promise.all(
      Array.from({ length: 6 }, () =>
        msg('dev-producao', c, 'envio simultâneo', 'chave-simultanea-01'),
      ),
    );
    expect(rs.map((r) => r.status).filter((s) => s >= 500)).toEqual([]);
    expect(new Set(rs.map((r) => r.corpo.entrada_id)).size).toBe(1);
    expect(new Set(rs.map((r) => r.corpo.mensagem_id)).size).toBe(1);
    expect(rs.filter((r) => r.status === 202).length).toBe(1);
    expect([
      await m.contar('mensagens'),
      await m.contar('entradas'),
      await m.contar('tarefas', `tipo = 'entrada.interpretar'`),
    ]).toEqual([1, 1, 1]);
  });

  it('envios simultâneos com chaves DIFERENTES são todos gravados, sem cruzar mensagens', async () => {
    const c = await conversa('dev-producao');
    const rs = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        msg('dev-producao', c, `mensagem ${i}`, `chave-diferente-0${i}`),
      ),
    );
    expect(rs.every((r) => r.status === 202)).toBe(true);
    expect(new Set(rs.map((r) => r.corpo.entrada_id)).size).toBe(5);
    expect(await m.contar('mensagens')).toBe(5);
    expect(await m.contar('entradas')).toBe(5);
  });

  it('a mesma chave com TEXTO diferente é recusada (chave presa ao conteúdo), sem duplicar', async () => {
    const c = await conversa('dev-producao');
    await msg('dev-producao', c, 'texto original', 'chave-presa-001');
    const r = await msg('dev-producao', c, 'texto alterado', 'chave-presa-001');
    expect(r.status).toBe(409);
    expect([await m.contar('mensagens'), await m.contar('entradas')]).toEqual([1, 1]);
  });

  it('recuperação: entrada já gravada com a chave (mensagem faltando) é religada ao reenviar, sem duplicar', async () => {
    const c = await conversa('dev-producao');
    // Simula uma interrupção antiga: a entrada existe com a chave da mensagem, a mensagem não.
    const antes = await j('POST', '/api/entradas', 'dev-producao', {
      tipo: 'texto',
      texto: 'texto interrompido',
      chave_idempotencia: `${c}:chave-interrompida`,
    });
    const eid = ((await antes.json()) as { entrada_id: string }).entrada_id;
    expect(await m.contar('mensagens')).toBe(0);
    const r = await msg('dev-producao', c, 'texto interrompido', 'chave-interrompida');
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ reenvio: true, entrada_id: eid });
    expect([await m.contar('mensagens'), await m.contar('entradas')]).toEqual([1, 1]);
    const r2 = await msg('dev-producao', c, 'texto interrompido', 'chave-interrompida');
    expect(r2.corpo.mensagem_id).toBe(r.corpo.mensagem_id);
    expect(await m.contar('mensagens')).toBe(1);
  });

  it('entrada de outra pessoa não pode ser religada por chave: a conversa é sempre da autora', async () => {
    const c = await conversa('dev-producao');
    const r = await msg('dona', c, 'invasão', 'chave-invasao-0001');
    expect(r.status).toBe(404);
    expect([await m.contar('mensagens'), await m.contar('entradas')]).toEqual([0, 0]);
  });
});

describe('A018-04: histórico de mensagens paginado (mais recentes primeiro, ordem estável)', () => {
  const popular = async (conv: string, n: number) => {
    const autor = await usuario('dev-producao');
    const base = 1_800_000_000_000;
    await m.db.batch(
      Array.from({ length: n }, (_, i) =>
        m.db
          .prepare(
            `INSERT INTO mensagens (id, empresa_id, conversa_id, autor_id, conteudo, criado_em) VALUES (?, 'emp-a', ?, ?, ?, ?)`,
          )
          // pares com o MESMO instante: o desempate é pelo id
          .bind(
            `msg-${String(i).padStart(4, '0')}`,
            conv,
            autor,
            `texto ${i}`,
            base + Math.floor(i / 2),
          ),
      ),
    );
  };
  const pagina = async (conv: string, q = '', u = 'dev-producao') => {
    const r = await j('GET', `/api/conversas/${conv}${q}`, u);
    return {
      status: r.status,
      corpo: JSON.parse(await r.text()),
      cc: r.headers.get('cache-control'),
    };
  };

  it('a primeira página traz as MAIS RECENTES, em ordem cronológica; total e cursor das anteriores', async () => {
    const c = await conversa('dev-producao');
    await popular(c, 7);
    const p = await pagina(c, '?limite=3');
    expect(p.corpo.mensagens.map((x: { conteudo: string }) => x.conteudo)).toEqual([
      'texto 4',
      'texto 5',
      'texto 6',
    ]);
    expect(p.corpo.total_mensagens).toBe(7);
    expect(p.corpo.proximo_cursor).not.toBeNull();
    expect(p.cc).toBe('no-store');
  });

  it('seguir o cursor reconstrói TODO o histórico, sem repetir nem pular (com empates de instante)', async () => {
    const c = await conversa('dev-producao');
    await popular(c, 11);
    for (const limite of [1, 2, 3, 4, 10, 11, 12]) {
      const blocos: string[][] = [];
      let cursor: string | null = null;
      for (let i = 0; i < 20; i++) {
        const p = await pagina(c, `?limite=${limite}${cursor ? `&cursor=${cursor}` : ''}`);
        blocos.unshift(p.corpo.mensagens.map((x: { id: string }) => x.id));
        cursor = p.corpo.proximo_cursor;
        if (!cursor) break;
      }
      expect(blocos.flat(), `limite ${limite}`).toEqual(
        Array.from({ length: 11 }, (_, i) => `msg-${String(i).padStart(4, '0')}`),
      );
    }
  });

  it('as mensagens mais recentes são alcançáveis com histórico longo (antes só as 200 mais antigas apareciam)', async () => {
    const c = await conversa('dev-producao');
    await popular(c, 260);
    const p = await pagina(c);
    expect(p.corpo.mensagens).toHaveLength(50);
    expect(p.corpo.mensagens.at(-1).conteudo).toBe('texto 259');
    expect(p.corpo.total_mensagens).toBe(260);
  });

  it('cursor adulterado e limite inválido: 400; terceiro e outra empresa: 404 uniforme, com ou sem cursor', async () => {
    const c = await conversa('dev-producao');
    await popular(c, 5);
    for (const q of ['?cursor=@@@', '?cursor=e30', '?limite=0', '?limite=101', '?limite=abc'])
      expect((await pagina(c, q)).status, q).toBe(400);
    const cur = (await pagina(c, '?limite=2')).corpo.proximo_cursor;
    for (const u of ['dona', 'dona-b']) {
      const p = await pagina(c, `?limite=2&cursor=${cur}`, u);
      expect(p.status).toBe(404);
      expect(JSON.stringify(p.corpo)).toBe(JSON.stringify({ erro: 'NAO_ENCONTRADO' }));
    }
  });

  it('conversa oculta não vaza conteúdo pelas páginas', async () => {
    const autor = await usuario('dev-producao');
    await m.db
      .prepare(
        `INSERT INTO conversas (id, empresa_id, sala, autor_id, criado_em) VALUES ('cv-oculta', 'emp-a', 'financeiro', ?, 1)`,
      )
      .bind(autor)
      .run();
    await popular('cv-oculta', 4);
    const p = await pagina('cv-oculta', '?limite=2');
    expect(p.status).toBe(200);
    expect(JSON.stringify(p.corpo)).not.toContain('texto ');
    expect(p.corpo.mensagens.every((x: { conteudo: unknown }) => x.conteudo === null)).toBe(true);
  });
});

describe('regressão A018-01 × paginação: o cursor chega a perfis restritos', () => {
  it('proximo_cursor sobrevive à projeção de Produção e Atendimento (forma base64url); cursor fora da forma não', async () => {
    const { numeroPermitido, valorTextualValido } = await import('../src/protecao/classificacao');
    expect(numeroPermitido('versao', 'producao')).toBe(true);
    expect(valorTextualValido('proximo_cursor', 'WyIxODAwMDAwMDAwMDAwIiwibXNnLTAwMDEiXQ')).toBe(
      true,
    );
    expect(valorTextualValido('proximo_cursor', 'Maria Souza 11999990000')).toBe(false);
  });
});
