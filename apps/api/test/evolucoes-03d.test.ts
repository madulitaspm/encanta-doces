import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { enviarEProcessar, criarMundo, type Mundo } from './apoio-02a';

/**
 * Evoluções de contrato da Fase 03D (backend pontual, aditivas): motivo de rejeição obrigatório,
 * fuso da empresa na sessão, paginação por cursor de pedidos e aprovações com filtros no servidor
 * e filtro por guardião. Dados FICTÍCIOS.
 */
let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const decidir = (id: string, corpo: Record<string, unknown>, usuario = 'dona') =>
  m.json<Record<string, unknown>>(
    'POST',
    `/api/aprovacoes/propostas/${id}/decisao`,
    usuario,
    corpo,
  );

describe('motivo de rejeição obrigatório no servidor', () => {
  it('recusa rejeitar sem motivo, com motivo só de espaços, e não altera a proposta', async () => {
    const g = await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2000 });
    const p = g.propostas[0]!;
    for (const corpo of [
      { acao: 'rejeitar', versao: p.versao },
      { acao: 'rejeitar', versao: p.versao, motivo: '' },
      { acao: 'rejeitar', versao: p.versao, motivo: '    ' },
    ]) {
      const r = await decidir(p.id, corpo);
      expect(r.status).toBe(400);
      expect(r.corpo).toMatchObject({ erro: 'MOTIVO_OBRIGATORIO' });
    }
    expect(await m.contar('decisoes', 'proposta_id = ?', p.id)).toBe(0);
    const depois = await m.json<{ proposta: { estado_decisao: string; versao: number } }>(
      'GET',
      `/api/aprovacoes/propostas/${p.id}`,
    );
    expect(depois.corpo.proposta).toMatchObject({ estado_decisao: 'pendente', versao: p.versao });
  });

  it('com motivo a rejeição é registrada; adiar segue sem motivo obrigatório', async () => {
    const g = await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2000 });
    const p = g.propostas[0]!;
    const r = await decidir(p.id, {
      acao: 'rejeitar',
      versao: p.versao,
      motivo: 'Valor da hora errado',
    });
    expect(r.status).toBe(200);
    expect(
      await m.contar(
        'decisoes',
        `proposta_id = ? AND acao = 'rejeitar' AND motivo = ?`,
        p.id,
        'Valor da hora errado',
      ),
    ).toBe(1);
    const g2 = await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2200 });
    const p2 = g2.propostas[0]!;
    expect((await decidir(p2.id, { acao: 'adiar', versao: p2.versao })).status).toBe(200);
  });

  it('a validação é anterior à permissão de dados: perfis sem permissão seguem 403', async () => {
    const r = await decidir('x', { acao: 'rejeitar', versao: 1 }, 'dev-producao');
    expect(r.status).toBe(403);
  });
});

describe('fuso da empresa na sessão', () => {
  it('devolve o fuso cadastrado em D1 para todos os perfis e acompanha a mudança do cadastro', async () => {
    for (const u of ['dona', 'dev-producao', 'dev-atendimento', 'dev-marketing']) {
      const r = await m.json<Record<string, unknown>>('GET', '/api/sessao', u);
      expect(r.status).toBe(200);
      expect(r.corpo['fuso']).toBe('America/Sao_Paulo');
      // Campos anteriores preservados (compatibilidade do contrato).
      expect(Object.keys(r.corpo)).toEqual(
        expect.arrayContaining(['usuario', 'perfil', 'empresa', 'permissoes']),
      );
    }
    await m.db.prepare(`UPDATE empresas SET fuso = 'America/Manaus' WHERE id = 'emp-a'`).run();
    expect((await m.json<{ fuso: string }>('GET', '/api/sessao', 'dona')).corpo.fuso).toBe(
      'America/Manaus',
    );
    // A outra empresa não é afetada.
    expect((await m.json<{ fuso: string }>('GET', '/api/sessao', 'dona-b')).corpo.fuso).toBe(
      'America/Sao_Paulo',
    );
  });
});

const inserirPedido = (
  id: string,
  emp: string,
  data: string,
  criado: number,
  estado = 'confirmado',
) =>
  m.db
    .prepare(
      `INSERT INTO pedidos (id, empresa_id, origem, cliente_nome, data_pedido, data_entrega_prevista, modalidade, estado, versao, proposta_id, criado_em)
       VALUES (?, ?, 'pedido', 'Cliente fictício', '2027-01-01', ?, 'retirada', ?, 1, 'prop', ?)`,
    )
    .bind(id, emp, data, estado, criado)
    .run();

describe('paginação e filtro de pedidos no servidor', () => {
  const montar = async () => {
    // 7 pedidos próprios, com EMPATES em data e em criado_em; 2 de outra empresa; estados mistos.
    await inserirPedido('p-01', 'emp-a', '2027-02-01', 10, 'confirmado');
    await inserirPedido('p-02', 'emp-a', '2027-02-01', 10, 'entregue');
    await inserirPedido('p-03', 'emp-a', '2027-02-01', 10, 'confirmado');
    await inserirPedido('p-04', 'emp-a', '2027-02-01', 20, 'cancelado');
    await inserirPedido('p-05', 'emp-a', '2027-02-02', 5, 'confirmado');
    await inserirPedido('p-06', 'emp-a', '2027-02-03', 5, 'entregue');
    await inserirPedido('p-07', 'emp-a', '2027-02-03', 5, 'confirmado');
    await inserirPedido('x-01', 'emp-b', '2027-02-01', 1, 'confirmado');
    await inserirPedido('x-02', 'emp-b', '2027-02-02', 1, 'confirmado');
  };
  type Lista = {
    pedidos: { id: string }[];
    total: number;
    limite: number;
    proximo_cursor: string | null;
  };
  const pagina = (q: string, u = 'dona') => m.json<Lista>('GET', `/api/pedidos${q}`, u);
  const todas = async (q: string, limite: number, u = 'dona') => {
    const ids: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 20; i++) {
      const r: { corpo: Lista } = await pagina(
        `?limite=${limite}${q}${cursor ? `&cursor=${cursor}` : ''}`,
        u,
      );
      ids.push(...r.corpo.pedidos.map((p) => p.id));
      cursor = r.corpo.proximo_cursor;
      if (!cursor) return ids;
    }
    throw new Error('paginação não terminou');
  };

  it('sem parâmetros: comportamento anterior (lista completa) + total e cursor nulo', async () => {
    await montar();
    const r = await pagina('');
    expect(r.status).toBe(200);
    expect(r.corpo.pedidos.map((p) => p.id)).toEqual([
      'p-01',
      'p-02',
      'p-03',
      'p-04',
      'p-05',
      'p-06',
      'p-07',
    ]);
    expect(r.corpo).toMatchObject({ total: 7, limite: 500, proximo_cursor: null });
  });

  it('páginas de qualquer tamanho reproduzem a ordem total, sem repetir nem pular (empates inclusos)', async () => {
    await montar();
    const completo = (await pagina('')).corpo.pedidos.map((p) => p.id);
    for (const limite of [1, 2, 3, 4, 6, 7, 8])
      expect(await todas('', limite), `limite ${limite}`).toEqual(completo);
  });

  it('o filtro por estado vale no servidor: total e páginas consistentes; nunca "ausência" por cortar a lista', async () => {
    await montar();
    const r = await pagina('?estado=confirmado&limite=2');
    expect(r.corpo.total).toBe(4);
    expect(r.corpo.pedidos).toHaveLength(2);
    expect(r.corpo.proximo_cursor).not.toBeNull();
    expect(await todas('&estado=confirmado', 2)).toEqual(['p-01', 'p-03', 'p-05', 'p-07']);
    expect(await todas('&estado=entregue', 1)).toEqual(['p-02', 'p-06']);
    const vazio = await pagina('?estado=devolvido');
    expect(vazio.corpo).toMatchObject({ pedidos: [], total: 0, proximo_cursor: null });
    expect((await pagina('?estado=inventado')).status).toBe(400);
  });

  it('nunca devolve pedidos de outra empresa, nem pelo cursor ou pelo total', async () => {
    await montar();
    const outra = await pagina('?limite=1', 'dona-b');
    expect(outra.corpo.total).toBe(2);
    expect(await todas('', 1, 'dona-b')).toEqual(['x-01', 'x-02']);
    // Cursor de uma empresa usado por outra não revela dados da primeira.
    const c = (await pagina('?limite=3')).corpo.proximo_cursor!;
    const cruzada = await pagina(`?cursor=${c}`, 'dona-b');
    expect(cruzada.corpo.pedidos.every((p) => p.id.startsWith('x-'))).toBe(true);
  });

  it('cursor adulterado ou limite inválido: 400, nunca uma lista diferente', async () => {
    await montar();
    for (const q of [
      '?cursor=@@@',
      '?cursor=e30',
      `?cursor=${btoa('["a"]')}`,
      `?cursor=${btoa('{"a":1}')}`,
      '?limite=0',
      '?limite=501',
      '?limite=-1',
      '?limite=abc',
      '?limite=1.5',
    ]) {
      const r = await pagina(q);
      expect(r.status, q).toBe(400);
    }
  });

  it('permissões inalteradas: Marketing 403; Produção e Atendimento paginam; sem dado protegido', async () => {
    await montar();
    expect((await pagina('?limite=2', 'dev-marketing')).status).toBe(403);
    for (const u of ['dev-producao', 'dev-atendimento']) {
      const r = await pagina('?limite=2', u);
      expect(r.status).toBe(200);
      expect(r.corpo.total).toBe(7);
      expect(r.corpo.proximo_cursor).not.toBeNull();
    }
    const prod = JSON.stringify((await pagina('?limite=7', 'dev-producao')).corpo);
    expect(prod).not.toContain('Cliente fictício');
  });
});

describe('paginação e filtro por guardião da Central', () => {
  type Lista = {
    propostas: { id: string; agente_id: string; estado_decisao: string }[];
    total: number;
    proximo_cursor: string | null;
  };
  const lista = (q: string, u = 'dona') => m.json<Lista>('GET', `/api/aprovacoes${q}`, u);
  const montar = async () => {
    await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2000 });
    await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 2100 });
    await enviarEProcessar(m, {
      tipo: 'receita',
      nome: 'Bolo fictício paginação',
      produto: { nome: 'Bolo fictício paginação' },
      preparo: 'Misturar (fictício).',
      rendimento_unidades: 10,
      tempo_minutos: 30,
      perda_pb: 500,
      energia_centavos: 300,
      itens: [{ nome: 'Farinha fictícia pg', quantidade: '1', unidade: 'kg' }],
    });
  };
  const todas = async (q: string, limite: number) => {
    const ids: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 40; i++) {
      const r: { corpo: Lista } = await lista(
        `?limite=${limite}${q}${cursor ? `&cursor=${cursor}` : ''}`,
      );
      ids.push(...r.corpo.propostas.map((p) => p.id));
      cursor = r.corpo.proximo_cursor;
      if (!cursor) return ids;
    }
    throw new Error('paginação não terminou');
  };

  it('sem parâmetros: contrato anterior + total; páginas reproduzem a ordem completa sem repetir', async () => {
    await montar();
    const base = await lista('');
    expect(base.status).toBe(200);
    expect(base.corpo.total).toBe(base.corpo.propostas.length);
    expect(base.corpo.propostas.length).toBeGreaterThanOrEqual(4);
    expect(base.corpo.propostas[0]).not.toHaveProperty('pos_criado_em');
    const completo = base.corpo.propostas.map((p) => p.id);
    expect(new Set(completo).size).toBe(completo.length);
    for (const limite of [1, 2, 3, 5])
      expect(await todas('', limite), `limite ${limite}`).toEqual(completo);
  });

  it('filtro por guardião e por estado, juntos e separados, com total e páginas consistentes', async () => {
    await montar();
    const base = (await lista('')).corpo.propostas;
    const guardioes = [...new Set(base.map((p) => p.agente_id))];
    expect(guardioes.length).toBeGreaterThanOrEqual(2);
    for (const g of guardioes) {
      const esperado = base.filter((p) => p.agente_id === g).map((p) => p.id);
      const r = await lista(`?guardiao=${g}`);
      expect(r.corpo.total).toBe(esperado.length);
      expect(r.corpo.propostas.map((p) => p.id)).toEqual(esperado);
      expect(await todas(`&guardiao=${g}`, 1)).toEqual(esperado);
      const pend = await lista(`?guardiao=${g}&estado=pendente`);
      expect(
        pend.corpo.propostas.every((p) => p.agente_id === g && p.estado_decisao === 'pendente'),
      ).toBe(true);
    }
    const nenhum = await lista('?guardiao=vendas&estado=aprovada');
    expect(nenhum.corpo).toMatchObject({ propostas: [], total: 0, proximo_cursor: null });
  });

  it('guardião desconhecido → 400; cursor/limite inválidos → 400', async () => {
    await montar();
    for (const q of ['?guardiao=oitavo', '?guardiao=', '?cursor=zzz', '?limite=0', '?limite=201'])
      expect((await lista(q)).status, q).toBe(400);
  });

  it('o filtro não amplia permissões: só a proprietária lê; outra empresa não vê nada', async () => {
    await montar();
    for (const u of ['dev-producao', 'dev-atendimento', 'dev-marketing'])
      expect((await lista('?guardiao=planner', u)).status).toBe(403);
    const b = await lista('?limite=2', 'dona-b');
    expect(b.corpo).toMatchObject({ propostas: [], total: 0, proximo_cursor: null });
  });
});
