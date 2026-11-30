import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { criarApp } from '../src/http/app';
import { filtroDeSaida, projetar, projetarErro } from '../src/protecao/filtro';
import {
  CLASSIFICACAO_DAS_EXCECOES,
  CLASSIFICACAO_TEXTO,
  classeDaChave,
  ehEstruturado,
} from '../src/protecao/classificacao';
import { FUNDAMENTO_DA_POLITICA, politicaDoPerfil } from '../src/protecao/politica';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import { cenarioProduto, pedido, pedidoCriado, itemDoPedido } from './apoio-02c';

/**
 * Auditoria 017 (A017-01 a A017-05): projeção explícita dos textos permitidos, classificação das
 * exceções, erros, negação por padrão em execução e Atendimento. Valores SENTINELA, API direta.
 */
const SENT = 'SENT17_TEXTO_LIVRE_q9';
let m: Mundo;
let ids: { p1: string; lote: string; receita: string; producao: string };

beforeAll(async () => {
  m = await criarMundo();
  const c = await cenarioProduto(m, 5);
  await aprovarGrupo(
    m,
    await enviarEProcessar(
      m,
      pedido(c.produto, 1, {
        cliente: { nome: `${SENT}_NOME`, contato: `${SENT}_CONTATO` },
        canal: `${SENT}_CANAL`,
        observacoes: `${SENT}_OBS`,
      }),
    ),
  );
  const p1 = await pedidoCriado(m);
  const item = await itemDoPedido(m, p1.id);
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'entrega',
      pedido_id: p1.id,
      data_efetiva: '2027-01-15',
      evidencia: `${SENT}_EVID_ENTREGA retirada`,
      itens: [{ pedido_item_id: item.id, quantidade: 1 }],
    }),
  );
  // movimento de lote com texto livre digitado (o dono registra; Produção só pode LER)
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'perda',
      lote_id: c.lote,
      quantidade: '0,5',
      unidade: 'un',
      evidencia: `${SENT}_EVID_MOV contagem`,
      motivo: `${SENT}_MOTIVO_MOV rompida`,
    }),
  );
  ids = {
    p1: p1.id,
    lote: c.lote,
    receita: (await m.db.prepare(`SELECT id FROM receitas LIMIT 1`).first<{ id: string }>())!.id,
    producao: (await m.db.prepare(`SELECT id FROM producoes LIMIT 1`).first<{ id: string }>())!.id,
  };
  // Coluna DESCONHECIDA com texto: simula uma coluna nova que ninguém classificou.
  await m.db
    .prepare(`ALTER TABLE pedidos ADD COLUMN segredo_novo TEXT DEFAULT '${SENT}_COLUNA_NOVA'`)
    .run();
}, 240_000);
afterAll(async () => m?.fechar());

const get = async (rota: string, u: string) => {
  const r = await m.req('GET', rota, u);
  return { status: r.status, texto: await r.text() };
};
const ROTAS = () => [
  '/api/pedidos',
  `/api/pedidos/${ids.p1}`,
  '/api/estoque/movimentos',
  `/api/estoque/lotes/${ids.lote}`,
  '/api/producoes',
  `/api/producoes/${ids.producao}`,
  '/api/alertas',
  '/api/fornecedores',
  '/api/compras',
  `/api/memoria/receitas/${ids.receita}`,
];

describe('A017-01/02: projeção explícita e exceções classificadas (API direta)', () => {
  it('Produção e Atendimento: nenhum texto livre digitado sai, em nenhuma rota', async () => {
    for (const u of ['dev-producao', 'dev-atendimento'])
      for (const rota of ROTAS()) {
        const r = await get(rota, u);
        for (const s of [`${SENT}_EVID_ENTREGA`, `${SENT}_EVID_MOV`, `${SENT}_MOTIVO_MOV`])
          expect(r.texto, `${u} ${rota}`).not.toContain(s);
      }
  });

  it('coluna nova NÃO classificada com texto (campo desconhecido) não chega a perfil restrito; a proprietária a vê', async () => {
    for (const u of ['dev-producao', 'dev-atendimento']) {
      const lista = await get('/api/pedidos', u);
      expect(lista.texto).not.toContain('COLUNA_NOVA');
      expect(lista.texto).not.toContain('segredo_novo');
      expect((await get(`/api/pedidos/${ids.p1}`, u)).texto).not.toContain('COLUNA_NOVA');
    }
    expect((await get('/api/pedidos', 'dona')).texto).toContain('COLUNA_NOVA');
  });

  it('cliente, contato, observações e canal: só Atendimento e proprietária; Produção não', async () => {
    const prod = (await get(`/api/pedidos/${ids.p1}`, 'dev-producao')).texto;
    const atend = (await get(`/api/pedidos/${ids.p1}`, 'dev-atendimento')).texto;
    for (const s of ['_NOME', '_CONTATO', '_CANAL', '_OBS']) {
      expect(prod).not.toContain(SENT + s);
      expect(atend).toContain(SENT + s);
    }
  });

  it('os dados operacionais classificados continuam chegando a Produção (ids, estados, datas, nomes de cadastro)', async () => {
    const lista = JSON.parse((await get('/api/pedidos', 'dev-producao')).texto).pedidos[0];
    for (const k of ['id', 'estado', 'modalidade', 'data_entrega_prevista'])
      expect(lista).toHaveProperty(k);
    const mov = JSON.parse((await get('/api/estoque/movimentos', 'dev-producao')).texto)
      .movimentos[0];
    expect(mov).toHaveProperty('tipo');
    expect(mov).not.toHaveProperty('motivo');
    expect(mov).not.toHaveProperty('evidencia');
    const pr = JSON.parse(
      (await get(`/api/producoes/${ids.producao}`, 'dev-producao')).texto,
    ).producao;
    expect(pr).toHaveProperty('id');
    expect(pr).not.toHaveProperty('evidencia');
    const rec = JSON.parse(
      (await get(`/api/memoria/receitas/${ids.receita}`, 'dev-producao')).texto,
    );
    expect(JSON.stringify(rec)).toContain('preparo'); // texto de DOMÍNIO permitido só na rota de receita
  });

  it('as 8 exceções estão classificadas uma a uma: 7 bloqueadas e 1 estruturada liberada', () => {
    expect(CLASSIFICACAO_DAS_EXCECOES).toHaveLength(8);
    expect(
      CLASSIFICACAO_DAS_EXCECOES.filter((e) => e.decisao === 'liberada').map((e) => e.rota),
    ).toEqual(['/api/alertas']);
    for (const e of CLASSIFICACAO_DAS_EXCECOES) expect(e.motivo.length).toBeGreaterThan(2);
  });

  it('o texto de domínio da receita (preparo) não sai em outra rota', () => {
    const corpo = { preparo: 'segredo de preparo', id: 'x' };
    const nada = politicaDoPerfil('producao');
    expect(projetar(corpo, nada, { rota: '/api/pedidos/:id' })).toEqual({ id: 'x' });
    expect(projetar(corpo, nada, { rota: '/api/memoria/receitas/:id' })).toEqual(corpo);
  });

  it('toda chave textual devolvida a perfis restritos nas rotas reais tem classificação (senão a suíte reprova)', async () => {
    const naoClassificadas = new Set<string>();
    const visita = (v: unknown, k: string | null, rota: string) => {
      if (Array.isArray(v)) return v.forEach((x) => visita(x, k, rota));
      if (v && typeof v === 'object')
        return Object.entries(v).forEach(([kk, x]) => visita(x, kk, rota));
      if (
        typeof v === 'string' &&
        k &&
        classeDaChave(k) === null &&
        !ehEstruturado(k) &&
        ![
          'preparo',
          'faltantes',
          'premissas',
          'inconsistencias',
          'precos_usados',
          'observacoes',
          'cliente_nome',
          'cliente_contato',
          'canal',
        ].includes(k)
      )
        naoClassificadas.add(k);
    };
    for (const u of ['dev-producao', 'dev-atendimento'])
      for (const rota of ROTAS()) visita(JSON.parse((await get(rota, u)).texto), null, rota);
    expect([...naoClassificadas]).toEqual([]);
    expect(CLASSIFICACAO_TEXTO.size).toBeGreaterThan(40);
  });
});

describe('A017-03: respostas de erro', () => {
  it('projetarErro reduz a um esquema fechado: sem detalhes, mensagens, eco ou chaves desconhecidas', () => {
    const e = projetarErro({
      erro: 'BLOQUEIOS_PENDENTES',
      detalhes: [`${SENT}_BLOQUEIO com nome`],
      mensagem: SENT,
      problemas: [
        { path: ['cliente', 'nome'], message: `${SENT} inválido`, received: SENT },
        { path: 'x' },
      ],
      recusas: [
        { motivo: 'VERSAO_OBSOLETA', propostaId: 'p-1', texto: SENT },
        { motivo: `${SENT} livre!`, propostaId: 'p-2' },
      ],
      versao_atual: 4,
      campo: SENT + ' com espaço',
      outro: { aninhado: SENT },
    });
    expect(JSON.stringify(e)).not.toContain('SENT17');
    expect(e).toEqual({
      erro: 'BLOQUEIOS_PENDENTES',
      problemas: [{ path: ['cliente', 'nome'] }],
      recusas: [{ motivo: 'VERSAO_OBSOLETA', propostaId: 'p-1' }],
      versao_atual: 4,
    });
    expect(projetarErro('texto qualquer')).toEqual({ erro: 'ERRO' });
    expect(projetarErro({ erro: `${SENT} minúsculo` })).toEqual({ erro: 'ERRO' });
  });

  it('API real: erro de validação, 403 e 404 de Produção não ecoam o corpo enviado nem mensagens', async () => {
    const r = await m.req('POST', '/api/entradas', 'dev-producao', {
      tipo: 'estruturada',
      conteudo: {
        tipo: 'compromisso',
        tipo_compromisso: 'tarefa',
        descricao: 'x',
        campo_estranho: `${SENT}_ECO`,
        observacoes: `${SENT}_OBS2`,
      },
    });
    const t = await r.text();
    expect(r.status).toBe(400);
    expect(t).not.toContain('SENT17');
    expect(JSON.parse(t)).toMatchObject({ erro: 'CONTEUDO_INVALIDO' });
    expect(JSON.stringify(JSON.parse(t).problemas)).not.toMatch(
      /Unrecognized|Required|message|received/,
    );
    for (const [metodo, rota, corpo] of [
      ['POST', '/api/aprovacoes/lote', { propostas: [{ id: SENT, versao: 1 }] }],
      ['GET', `/api/pedidos/${SENT}`, undefined],
      ['GET', '/api/financeiro/contas', undefined],
    ] as const) {
      const x = await m.req(metodo, rota, 'dev-producao', corpo);
      expect(await x.text(), rota).not.toContain('SENT17');
    }
  });

  it('o erro da proprietária preserva os detalhes estruturados que a Central usa', async () => {
    const r = await m.req('POST', '/api/aprovacoes/lote', 'dona', {
      propostas: [{ id: 'inexistente', versao: 1 }],
    });
    expect([404, 409]).toContain(r.status);
    expect(JSON.parse(await r.text())).toHaveProperty('erro');
  });
});

describe('A017-04: negação por padrão EM EXECUÇÃO', () => {
  const montar = (
    perfil: 'producao' | 'atendimento' | 'marketing' | 'proprietaria',
    registrar: (app: Hono) => void,
  ) => {
    const app = new Hono();
    app.use('*', async (c, next) => {
      c.set('usuario' as never, { tipo: 'usuario', id: 'u', perfil, empresaId: 'e' } as never);
      await next();
    });
    app.use('/api/*', filtroDeSaida() as never);
    registrar(app);
    return app;
  };

  it('rota que existe mas NÃO está no inventário não entrega nada a perfil restrito (500), nem com JSON inofensivo', async () => {
    for (const perfil of ['producao', 'atendimento', 'marketing'] as const) {
      const app = montar(perfil, (a) => a.get('/api/rota-nova', (c) => c.json({ ok: 1 })));
      const r = await app.request('/api/rota-nova');
      expect(r.status).toBe(500);
      expect(await r.json()).toEqual({ erro: 'PROTECAO_FALHOU' });
    }
  });

  it('a proprietária não é afetada pelo inventário em execução; rota classificada passa pelo filtro', async () => {
    const app = montar('proprietaria', (a) => a.get('/api/rota-nova', (c) => c.json({ ok: 1 })));
    expect((await app.request('/api/rota-nova')).status).toBe(200);
    const real = criarApp();
    expect(real.routes.length).toBeGreaterThan(40);
  });

  it('estrutura inesperada (objeto não-JSON, tipo fora de JSON) falha de forma segura', () => {
    const nada = politicaDoPerfil('producao');
    for (const v of [{ a: 1n }, { a: undefined }, { a: Symbol('x') }, { a: () => 1 }])
      expect(() => projetar(v, nada, { rota: '/api/pedidos' })).toThrow();
  });

  it('API real: rota inexistente e métodos não suportados não vazam (404), para Produção', async () => {
    for (const [metodo, rota] of [
      ['GET', '/api/segredos'],
      ['POST', '/api/pedidos'],
      ['GET', '/api/interno/debug'],
    ] as const) {
      const r = await m.req(metodo, rota, 'dev-producao');
      expect(r.status).toBe(404);
      expect(JSON.parse(await r.text())).toEqual({ erro: 'NAO_ENCONTRADO' });
    }
  });
});

describe('A017-05: Atendimento conforme as decisões aprovadas', () => {
  it('a política de Atendimento está fundamentada e a lacuna (N6 só aprovada para Produção) está registrada', () => {
    expect(FUNDAMENTO_DA_POLITICA.atendimento.lacuna).toMatch(/N6.*Produção.*ambiguidade/);
    expect(FUNDAMENTO_DA_POLITICA.producao.lacuna).toBeNull();
    expect(politicaDoPerfil('atendimento')).toEqual({
      cliente: true,
      precoDeVenda: false,
      textoLivre: false,
    });
  });

  it('em caso de ambiguidade o acesso fica restrito: Atendimento não recebe N6 nem texto livre digitado', async () => {
    const det = (await get(`/api/pedidos/${ids.p1}`, 'dev-atendimento')).texto;
    expect(det).not.toContain(`${SENT}_EVID_ENTREGA`);
    expect(det).toContain('cliente_nome'); // o atendimento ao cliente continua
  });
});
