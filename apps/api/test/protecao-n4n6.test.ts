import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { criarApp } from '../src/http/app';
import { PERMISSOES_POR_PERFIL, type Perfil } from '../src/auth/rbac';
import { INVENTARIO_DE_ROTAS } from '../src/protecao/inventario';
import {
  filtroDeSaida,
  projetar,
  ErroProtecao,
  EXCECOES_OPERACIONAIS,
} from '../src/protecao/filtro';
import {
  CAMPOS_TEXTO_LIVRE_N6,
  POLITICA_POR_PERFIL,
  politicaDoPerfil,
} from '../src/protecao/politica';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import { cenarioProduto, HOJE, pedido, pedidoCriado, itemDoPedido, um } from './apoio-02c';

/**
 * Proteções N4/N6 NO SERVIDOR (C2/C3). Todos os testes falam com a API diretamente (sem
 * interface) e procuram VALORES SENTINELA no texto bruto da resposta: o dado protegido não pode
 * chegar à rede. Dados 100% fictícios.
 */
const S = {
  nome: 'SENT_NOME_Maria_Souza_q7',
  contato: 'SENT_CONTATO_11988887777_q7',
  obs: 'SENT_OBS_alergia_a_nozes_q7',
  nome2: 'SENT_NOME2_Joana_Lima_q7',
  evidEntrega: 'SENT_EVID_ENTREGA_retirada_q7',
  evidOcorr: 'SENT_EVID_OCORRENCIA_relato_q7',
  motivoDev: 'SENT_MOTIVO_DEVOLUCAO_avaria_q7',
  evidDev: 'SENT_EVID_DEVOLUCAO_foto_q7',
  motivoCanc: 'SENT_MOTIVO_CANCELAMENTO_pedido_q7',
  descComp: 'SENT_DESC_COMPROMISSO_tarefa_q7',
  evidComp: 'SENT_EVID_CONCLUSAO_comp_q7',
  descComp2: 'SENT_DESC_COMPROMISSO2_tarefa_q7',
  motivoComp: 'SENT_MOTIVO_CANC_COMP_q7',
  descComp3: 'SENT_DESC_COMPROMISSO3_alerta_q7',
};
const TODOS = Object.values(S);
const PROTEGIDOS_N6 = [
  S.evidEntrega,
  S.evidOcorr,
  S.motivoDev,
  S.evidDev,
  S.descComp,
  S.evidComp,
  S.descComp2,
  S.motivoComp,
  S.descComp3,
  S.motivoCanc,
];
const DE_CLIENTE = [S.nome, S.contato, S.obs, S.nome2];

let m: Mundo;
let ids: {
  produto: string;
  p1: string;
  p2: string;
  p3: string;
  entrega: string;
  lote: string;
  compra: string;
  producao: string;
  receita: string;
  insumo: string;
};

const get = async (rota: string, usuario: string) => {
  const r = await m.req('GET', rota, usuario);
  return { status: r.status, texto: await r.text() };
};

beforeAll(async () => {
  m = await criarMundo();
  const c = await cenarioProduto(m, 1);
  const vivo = async (p: string, q: number, extra: Record<string, unknown> = {}) => {
    await aprovarGrupo(m, await enviarEProcessar(m, pedido(c.produto, q, extra)));
    const ped = await pedidoCriado(m);
    return { id: ped.id, item: (await itemDoPedido(m, ped.id)).id };
  };
  // p1: cliente + observações; entrega (evidência) e devolução (motivo/evidência).
  const p1 = await vivo('p1', 1, {
    cliente: { nome: S.nome, contato: S.contato },
    canal: 'WhatsApp fictício',
    observacoes: S.obs,
  });
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'entrega',
      pedido_id: p1.id,
      data_efetiva: HOJE,
      evidencia: S.evidEntrega + ' retirada confirmada',
      itens: [{ pedido_item_id: p1.item, quantidade: 1 }],
    }),
  );
  const ei = await um<{ id: string }>(m, `SELECT id FROM entrega_itens`);
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'devolucao',
      entrega_item_id: ei.id,
      quantidade: 1,
      devolucao: 'fisica',
      destino_fisico: 'descarte_registrado',
      data_efetiva: HOJE,
      motivo: `${S.motivoDev} produto avariado`,
      evidencia: `${S.evidDev} foto fictícia`,
    }),
  );
  // p2: relato de entrega SEM estoque → ocorrência pendente (motivo/evidência).
  const p2 = await vivo('p2', 2, { cliente: { nome: S.nome2 } });
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'entrega',
      pedido_id: p2.id,
      data_efetiva: HOJE,
      evidencia: `${S.evidOcorr} cliente retirou`,
      itens: [{ pedido_item_id: p2.item, quantidade: 2 }],
    }),
  );
  // p3: cancelamento com motivo.
  const p3 = await vivo('p3', 1);
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'pedido_cancelamento',
      pedido_id: p3.id,
      motivo: `${S.motivoCanc} cliente desistiu`,
    }),
  );
  // Compromissos operacionais: um concluído (evidência), um cancelado (motivo), um pendente com prazo (alerta).
  const tarefa = async (descricao: string, prazo?: string) => {
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'compromisso',
        tipo_compromisso: 'tarefa',
        descricao: `${descricao} tarefa fictícia`,
        ...(prazo ? { prazo } : {}),
      }),
    );
    return (
      await um<{ id: string }>(
        m,
        `SELECT id FROM compromissos WHERE descricao LIKE ?`,
        `${descricao}%`,
      )
    ).id;
  };
  const t1 = await tarefa(S.descComp, '2027-02-10');
  const t2 = await tarefa(S.descComp2, '2027-02-11');
  await tarefa(S.descComp3, '2027-01-16');
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'compromisso_conclusao',
      compromisso_id: t1,
      evidencia: `${S.evidComp} concluída hoje`,
    }),
  );
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'compromisso_cancelamento',
      compromisso_id: t2,
      motivo: `${S.motivoComp} não é mais necessário`,
    }),
  );
  const { gerarAlertasPrazos } = await import('../src/alertas/servico');
  await gerarAlertasPrazos(m.db, 'emp-a', m.relogio.agora);
  ids = {
    p1: p1.id,
    p2: p2.id,
    p3: p3.id,
    entrega: (await um<{ id: string }>(m, `SELECT id FROM entregas ORDER BY criado_em LIMIT 1`)).id,
    produto: c.produto,
    lote: c.lote,
    compra: (await um<{ id: string }>(m, `SELECT id FROM compras LIMIT 1`)).id,
    producao: (await um<{ id: string }>(m, `SELECT id FROM producoes LIMIT 1`)).id,
    receita: (await um<{ id: string }>(m, `SELECT id FROM receitas LIMIT 1`)).id,
    insumo: (await um<{ id: string }>(m, `SELECT id FROM insumos LIMIT 1`)).id,
  };
}, 240_000);
afterAll(async () => m?.fechar());

/** Todas as rotas de LEITURA, com parâmetros resolvidos. */
const rotasDeLeitura = () => [
  '/api/sessao',
  '/api/pedidos',
  `/api/pedidos/${ids.p1}`,
  `/api/pedidos/${ids.p2}`,
  `/api/pedidos/${ids.p3}`,
  `/api/entregas/${ids.entrega}`,
  '/api/ocorrencias-entrega?estado=pendente',
  '/api/ocorrencias-entrega?estado=regularizada',
  '/api/compromissos',
  '/api/alertas/prazos?dominio=compromisso',
  '/api/alertas/prazos?dominio=vencimento_financeiro',
  '/api/alertas',
  '/api/alertas?estado=resolvido',
  '/api/memoria/insumos',
  `/api/memoria/insumos/${ids.insumo}`,
  '/api/memoria/receitas',
  `/api/memoria/receitas/${ids.receita}`,
  '/api/estoque',
  '/api/estoque/lotes',
  `/api/estoque/lotes/${ids.lote}`,
  '/api/estoque/movimentos',
  '/api/compras',
  `/api/compras/${ids.compra}`,
  '/api/fornecedores',
  '/api/producoes',
  `/api/producoes/${ids.producao}`,
  '/api/auditoria',
  '/api/aprovacoes',
  '/api/financeiro/contas',
  '/api/financeiro/titulos',
  '/api/financeiro/movimentos',
  '/api/fechamentos',
  '/api/indicadores?inicio=2027-01-01&fim=2027-01-31',
];

const chaves = (v: unknown, acc = new Set<string>()): Set<string> => {
  if (Array.isArray(v)) v.forEach((x) => chaves(x, acc));
  else if (v && typeof v === 'object')
    for (const [k, x] of Object.entries(v)) {
      acc.add(k);
      chaves(x, acc);
    }
  return acc;
};

describe('C3: sentinelas não chegam à rede (acesso direto à API, sem interface)', () => {
  it('Produção: nenhum valor protegido em NENHUMA rota de leitura (texto bruto da resposta)', async () => {
    for (const rota of rotasDeLeitura()) {
      const r = await get(rota, 'dev-producao');
      for (const s of TODOS) expect(r.texto, `${rota} contém ${s}`).not.toContain(s);
      if (r.status === 200) {
        const k = chaves(JSON.parse(r.texto));
        for (const proibida of [
          'cliente_nome',
          'cliente_contato',
          'observacoes',
          'preco_vigente_centavos',
          'evidencia_conclusao',
          'motivo_cancelamento',
        ])
          expect(k.has(proibida), `${rota}: chave ${proibida}`).toBe(false);
      }
    }
  });

  it('Produção: sem os campos, mas COM os dados operacionais de que precisa', async () => {
    const lista = JSON.parse((await get('/api/pedidos', 'dev-producao')).texto) as {
      pedidos: Record<string, unknown>[];
    };
    expect(lista.pedidos.length).toBe(3);
    expect(lista.pedidos[0]).toHaveProperty('data_entrega_prevista');
    expect(lista.pedidos[0]).toHaveProperty('estado');
    const det = JSON.parse((await get(`/api/pedidos/${ids.p1}`, 'dev-producao')).texto) as Record<
      string,
      unknown
    >;
    expect(det).toHaveProperty('itens');
    expect(det).toHaveProperty('entregas');
    expect(det).toHaveProperty('devolucoes');
    const pr = JSON.parse((await get(`/api/producoes/${ids.producao}`, 'dev-producao')).texto) as {
      producao: Record<string, unknown>;
    };
    expect(pr.producao).not.toHaveProperty('evidencia'); // A017-02: texto digitado bloqueado
  });

  it('Produção: receita sem preço de venda vigente (D5/N2), com o resto da ficha', async () => {
    const r = JSON.parse((await get(`/api/memoria/receitas/${ids.receita}`, 'dev-producao')).texto);
    expect(r).toHaveProperty('receita');
    expect(r).toHaveProperty('versoes');
    expect(r).not.toHaveProperty('preco_vigente_centavos');
    expect(chaves(r).has('preco_vigente_centavos')).toBe(false);
  });

  it('Proprietária continua com TODOS os dados (acesso legítimo preservado)', async () => {
    let bruto = '';
    for (const rota of rotasDeLeitura()) bruto += (await get(rota, 'dona')).texto;
    for (const s of [...DE_CLIENTE, ...PROTEGIDOS_N6]) expect(bruto, s).toContain(s);
    const rec = JSON.parse((await get(`/api/memoria/receitas/${ids.receita}`, 'dona')).texto);
    expect(rec.preco_vigente_centavos).toBe(1290);
  });

  it('Atendimento: mantém cliente, contato e observações dos pedidos; sem N6 e sem preço de venda da receita', async () => {
    const lista = (await get('/api/pedidos', 'dev-atendimento')).texto;
    for (const s of DE_CLIENTE) expect(lista).toContain(s);
    let bruto = lista;
    for (const rota of rotasDeLeitura()) bruto += (await get(rota, 'dev-atendimento')).texto;
    for (const s of DE_CLIENTE) expect(bruto).toContain(s);
    for (const s of PROTEGIDOS_N6) expect(bruto, s).not.toContain(s);
    const det = JSON.parse((await get(`/api/pedidos/${ids.p1}`, 'dev-atendimento')).texto);
    expect(det.pedido.cliente_nome).toBe(S.nome);
    expect(det).toHaveProperty('itens');
    // Valores do pedido (pedidos:valores) seguem disponíveis para o Atendimento.
    expect(chaves(det).has('preco_unitario_centavos')).toBe(true);
  });

  it('Marketing: nada além da sessão, e nenhum sentinela', async () => {
    for (const rota of rotasDeLeitura()) {
      const r = await get(rota, 'dev-marketing');
      for (const s of TODOS) expect(r.texto).not.toContain(s);
      expect(r.status, rota).toBe(rota === '/api/sessao' ? 200 : 403);
    }
  });

  it('o motivo do cancelamento de pedido só aparece, para a proprietária, como motivo_cancelamento do compromisso (N6)', async () => {
    const d = (await get(`/api/pedidos/${ids.p3}`, 'dona')).texto;
    expect(d).toContain(S.motivoCanc);
    expect(
      JSON.parse(d).compromissos.some((x: Record<string, unknown>) =>
        String(x['motivo_cancelamento']).includes(S.motivoCanc),
      ),
    ).toBe(true);
    for (const perfil of ['dev-producao', 'dev-atendimento'])
      expect((await get(`/api/pedidos/${ids.p3}`, perfil)).texto).not.toContain(S.motivoCanc);
  });

  it('entradas: a própria autora/autor acompanha a entrada sem receber dado protegido', async () => {
    const r = await m.json<{ entrada_id: string }>('POST', '/api/entradas', 'dev-producao', {
      tipo: 'estruturada',
      conteudo: {
        tipo: 'estoque_ajuste',
        insumo_id: ids.insumo,
        motivo: 'inventário fictício',
      },
    });
    const id = r.corpo.entrada_id;
    if (id) {
      await m.cron(2);
      const e = (await get(`/api/entradas/${id}`, 'dev-producao')).texto;
      for (const s of TODOS) expect(e).not.toContain(s);
    }
    // Sem a entrada de outra pessoa (isolamento existente): 404.
    const outra = await m.json<{ entrada_id: string }>('POST', '/api/entradas', 'dona', {
      tipo: 'estruturada',
      conteudo: {
        tipo: 'conta_financeira',
        nome: 'Conta fictícia protegida',
        tipo_conta: 'conta_pagamento',
      },
    });
    expect((await get(`/api/entradas/${outra.corpo.entrada_id}`, 'dev-producao')).status).toBe(404);
  });
});

describe('rotas alternativas não contornam o filtro', () => {
  it('variações de caminho, método e cabeçalhos não devolvem dado protegido a Produção', async () => {
    const variantes = [
      '/api/pedidos/',
      '/api//pedidos',
      '/api/pedidos?cliente_nome=1&observacoes=1',
      '/api/pedidos?formato=completo&incluir=cliente',
      `/api/pedidos/${ids.p1}?debug=1`,
      `/api/pedidos/${ids.p1}.json`,
      '/API/pedidos',
      '/api/%70edidos',
      '/api/pedidos/../pedidos',
    ];
    for (const rota of variantes) {
      const r = await get(rota, 'dev-producao');
      for (const s of TODOS) expect(r.texto, rota).not.toContain(s);
    }
    for (const metodo of ['HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      const r = await m.req(metodo, '/api/pedidos', 'dev-producao');
      const t = await r.text();
      for (const s of TODOS) expect(t, metodo).not.toContain(s);
      if (metodo !== 'HEAD') expect(r.status, metodo).not.toBe(200);
      else expect(t).toBe('');
    }
  });

  it('o perfil vem do servidor: cabeçalhos e parâmetros que pedem outro perfil são ignorados', async () => {
    for (const extra of [
      { 'x-perfil': 'proprietaria' },
      { 'x-dev-perfil': 'proprietaria' },
      { 'x-encanta-perfil': 'proprietaria' },
      { 'x-forwarded-user': 'dona' },
      { authorization: 'Bearer dona' },
    ]) {
      const r = await m.req('GET', '/api/pedidos', 'dev-producao', undefined, extra);
      const t = await r.text();
      for (const s of TODOS) expect(t, JSON.stringify(extra)).not.toContain(s);
    }
    const q = await get('/api/pedidos?perfil=proprietaria&usuario=dona', 'dev-producao');
    for (const s of TODOS) expect(q.texto).not.toContain(s);
  });

  it('corpo de erro (400/403/404/409) de Produção também não ecoa dado protegido', async () => {
    const corpoEnvenenado = {
      tipo: 'estruturada',
      conteudo: pedido(ids.produto, 1, {
        cliente: { nome: S.nome, contato: S.contato },
        observacoes: S.obs,
      }),
    };
    const r = await m.req('POST', '/api/entradas', 'dev-producao', corpoEnvenenado);
    const t = await r.text();
    expect(r.status).toBe(403);
    for (const s of TODOS) expect(t).not.toContain(s);
    const r2 = await m.req('POST', '/api/entradas', 'dev-producao', {
      tipo: 'estruturada',
      conteudo: { tipo: 'insumo_inexistente', cliente_nome: S.nome, observacoes: S.obs },
    });
    const t2 = await r2.text();
    for (const s of TODOS) expect(t2).not.toContain(s);
  });
});

describe('inventário de rotas (C3)', () => {
  const app = criarApp();
  const registradas = [
    ...new Set(
      app.routes
        .filter((r) => r.method !== 'ALL')
        // Única exceção: entrada do ambiente de testes (só existe com TESTE_REDE_LOCAL=1, registrada
        // antes do filtro, sem dado de negócio: redireciona ou responde texto simples).
        // Coberta por estabilizacao-rede-teste.test.ts.
        .filter((r) => r.path !== '/api/teste/entrar')
        .map((r) => `${r.method} ${r.path}`),
    ),
  ].sort();

  it('toda rota registrada está classificada e toda classificação existe', () => {
    const inventariadas = INVENTARIO_DE_ROTAS.map((r) => `${r.metodo} ${r.caminho}`).sort();
    expect(inventariadas).toEqual(registradas);
    expect(new Set(inventariadas).size).toBe(inventariadas.length);
  });

  it('a permissão declarada de cada rota confere com o RBAC (e rotas exclusivas são só da proprietária)', async () => {
    for (const r of INVENTARIO_DE_ROTAS) {
      if (!r.permissao) continue;
      expect(PERMISSOES_POR_PERFIL.proprietaria).toContain(r.permissao);
    }
    const exclusivas = INVENTARIO_DE_ROTAS.filter(
      (r) =>
        r.permissao &&
        (['proprietaria'] as Perfil[]).length &&
        (Object.keys(PERMISSOES_POR_PERFIL) as Perfil[])
          .filter((p) => p !== 'proprietaria')
          .every((p) => !(PERMISSOES_POR_PERFIL[p] as readonly string[]).includes(r.permissao!)),
    );
    // Aprovações, auditoria, tarefas, financeiro e indicadores: só a proprietária (Política A).
    expect(exclusivas.map((r) => r.permissao)).toEqual(
      expect.arrayContaining([
        'aprovacoes:ler',
        'aprovacoes:decidir',
        'auditoria:ler',
        'financeiro:ler',
        'indicadores:ler',
        'tarefas:enfileirar',
      ]),
    );
  });

  it('guardião só entra em rota por lista explícita (rotas-02b: função pura de lote; rotas-02c3: simulação exclusiva da proprietária)', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const pasta = `${__dirname}/../src/http`;
    const com = readdirSync(pasta)
      .filter((x) => x.endsWith('.ts'))
      .filter((f) => /from '\.\.\/guardioes\//.test(readFileSync(`${pasta}/${f}`, 'utf8')))
      .sort();
    expect(com).toEqual(['rotas-02b.ts', 'rotas-02c3.ts']);
    const sim = INVENTARIO_DE_ROTAS.find((r) => r.caminho === '/api/simulacoes/promocao')!;
    expect(sim.permissao).toBe('indicadores:ler');
    for (const perfil of ['producao', 'atendimento', 'marketing'] as const)
      expect(PERMISSOES_POR_PERFIL[perfil]).not.toContain('indicadores:ler');
  });

  it('as 10 colunas de N6 estão na lista única, e a lista de exceções operacionais é fechada', () => {
    const colunas = Object.entries(CAMPOS_TEXTO_LIVRE_N6).flatMap(([t, cs]) =>
      cs.map((c) => `${t}.${c}`),
    );
    expect(colunas.sort()).toEqual(
      [
        'compromissos.descricao',
        'compromissos.evidencia_conclusao',
        'compromissos.motivo_cancelamento',
        'ocorrencias_entrega.motivo',
        'ocorrencias_entrega.evidencia',
        'entregas.evidencia',
        'pedido_cancelamentos.motivo',
        'devolucoes.motivo',
        'devolucoes.evidencia',
        'alertas_compromissos.detalhes',
      ].sort(),
    );
    for (const e of EXCECOES_OPERACIONAIS)
      expect(INVENTARIO_DE_ROTAS.some((r) => r.caminho === e.rota)).toBe(true);
  });
});

describe('política fixa por perfil e projeção (unidade)', () => {
  const nada = politicaDoPerfil('producao');
  const ctx = { rota: '/api/qualquer' };

  it('perfil desconhecido, vazio ou forjado nega tudo', () => {
    for (const p of ['', 'admin', '__proto__', 'constructor', 'PRODUCAO', undefined, null, 7])
      expect(politicaDoPerfil(p)).toEqual({
        cliente: false,
        precoDeVenda: false,
        textoLivre: false,
      });
  });

  it('a política não depende das permissões do RBAC (acrescentar permissão não a reabre)', () => {
    expect(POLITICA_POR_PERFIL.producao).toEqual(nada);
    expect(Object.isFrozen(POLITICA_POR_PERFIL)).toBe(true);
    expect(Object.isFrozen(POLITICA_POR_PERFIL.producao)).toBe(true);
    expect(POLITICA_POR_PERFIL.proprietaria).toEqual({
      cliente: true,
      precoDeVenda: true,
      textoLivre: true,
    });
    expect(POLITICA_POR_PERFIL.atendimento).toEqual({
      cliente: true,
      precoDeVenda: false,
      textoLivre: false,
    });
  });

  it('remove em qualquer profundidade, em qualquer grafia, sem formas derivadas', () => {
    const entrada = {
      a: { cliente_nome: 'X', clienteNome: 'X', 'cliente-nome': 'X', CLIENTE_CONTATO: 'X' },
      lista: [{ nested: [{ observacoes: 'X', Observações: 'X', versao: 1 }] }],
      derivadas: {
        cliente_primeiro_nome: 'M.',
        cliente_iniciais: 'MS',
        cliente_id: 'c1',
        contato: 'X',
        telefone: 'X',
        email: 'X',
      },
      preco: {
        preco_vigente_centavos: 1290,
        precoVigente: 1290,
        preco_venda_centavos: 1290,
        preco_unitario_centavos: 5,
      },
    };
    const saida = JSON.stringify(projetar(entrada, nada, ctx));
    for (const proibido of ['"X"', 'M.', 'MS', 'c1', '1290', 'Observa'])
      expect(saida, proibido).not.toContain(proibido);
    expect(saida).toContain('"versao":1');
    // A018-01: número financeiro de pedido não sai para Produção (só `pedidos:valores`).
    expect(saida).not.toContain('preco_unitario_centavos');
    const atend = JSON.stringify(
      projetar(entrada, politicaDoPerfil('atendimento'), {
        rota: '/api/pedidos/:id',
        perfil: 'atendimento',
      }),
    );
    expect(atend).toContain('preco_unitario_centavos');
  });

  it('JSON serializado em texto é projetado por dentro (colunas JSON do D1)', () => {
    const s = JSON.stringify({ itens: [{ cliente_nome: 'SENT', qtd: 2 }], detalhes: { x: 1 } });
    const saida = projetar(
      { nome: s, aliases: `[${s}]`, estado: 'ajuste_ok', tipo: 'frase com espaços' },
      nada,
      ctx,
    );
    const t = JSON.stringify(saida);
    expect(t).not.toContain('SENT');
    expect(t).toContain('ajuste_ok');
    expect(t).not.toContain('frase com espaços'); // A018-01: o valor não tem a forma de um código
  });

  it('A017-02: só o `detalhes` ESTRUTURADO de /api/alertas continua liberado; as demais exceções viraram bloqueio', () => {
    const corpo = { movimentos: [{ motivo: 'm', evidencia: 'e', tipo: 'perda' }] };
    // Texto livre de movimento deixou de passar, inclusive na rota que antes o liberava.
    expect(projetar(corpo, nada, { rota: '/api/estoque/movimentos' })).toEqual({
      movimentos: [{ tipo: 'perda' }],
    });
    const alerta = {
      alertas: [
        {
          detalhes: {
            dias_restantes: 3,
            acoes: ['avisar'],
            hoje: '2027-01-15',
            nota: 'TEXTO_LIVRE',
          },
        },
      ],
    };
    const ok = projetar(alerta, nada, { rota: '/api/alertas' }) as typeof alerta;
    expect(ok.alertas[0]!.detalhes).toEqual({
      dias_restantes: 3,
      acoes: ['avisar'],
      hoje: '2027-01-15',
    });
    // Em outra rota, `detalhes` sai inteiro.
    expect(projetar(alerta, nada, { rota: '/api/pedidos/:id' })).toEqual({ alertas: [{}] });
  });

  it('falha fechada: profundidade excessiva, bigint, undefined e função não passam', () => {
    let fundo: unknown = 1;
    for (let i = 0; i < 60; i++) fundo = { a: fundo };
    expect(() => projetar(fundo, nada, ctx)).toThrow(ErroProtecao);
    expect(() => projetar({ a: 10n }, nada, ctx)).toThrow(ErroProtecao);
    expect(() => projetar({ a: undefined }, nada, ctx)).toThrow(ErroProtecao);
    expect(() => projetar({ a: () => 1 }, nada, ctx)).toThrow(ErroProtecao);
  });

  it('a proprietária não é alterada pela projeção', () => {
    const v = { cliente_nome: 'A', preco_vigente_centavos: 1, descricao: 'x' };
    expect(projetar(v, POLITICA_POR_PERFIL.proprietaria, ctx)).toEqual(v);
  });
});

describe('filtro global: negação por padrão', () => {
  const montar = (perfil: Perfil | null, resposta: (c: import('hono').Context) => Response) => {
    const app = new Hono();
    app.use('*', async (c, next) => {
      if (perfil)
        c.set('usuario' as never, { tipo: 'usuario', id: 'u', perfil, empresaId: 'e' } as never);
      await next();
    });
    app.use('/api/*', filtroDeSaida() as never);
    app.get('/api/pedidos', (c) => resposta(c));
    app.get('/api/saude', (c) => c.json({ status: 'ok' }));
    return app;
  };

  it('rota nova que responde sem usuário identificado é BLOQUEADA (não vaza)', async () => {
    const r = await montar(null, (c) => c.json({ cliente_nome: 'SENT' })).request('/api/pedidos');
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain('SENT');
    expect((await montar(null, (c) => c.json({})).request('/api/saude')).status).toBe(200);
  });

  it('rota nova de perfil restrito é filtrada sem precisar conhecer a rota', async () => {
    const r = await montar('producao', (c) =>
      c.json({ novo: [{ cliente_nome: 'SENT', observacoes: 'SENT', ordem: 1 }] }),
    ).request('/api/pedidos');
    expect(await r.json()).toEqual({ novo: [{ ordem: 1 }] });
  });

  it('exportação/arquivo (não-JSON) para perfil restrito é negada; para a proprietária passa', async () => {
    const csv = (c: import('hono').Context) =>
      c.body('nome,contato\nSENT,SENT', 200, { 'content-type': 'text/csv' });
    const r = await montar('producao', csv).request('/api/pedidos');
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain('SENT');
    expect((await montar('atendimento', csv).request('/api/pedidos')).status).toBe(500);
    expect((await montar('proprietaria', csv).request('/api/pedidos')).status).toBe(200);
  });

  it('JSON inválido ou corpo vazio em 200 para perfil restrito → falha fechada', async () => {
    const r1 = await montar('producao', (c) =>
      c.body('{"cliente_nome":"SENT"', 200, { 'content-type': 'application/json' }),
    ).request('/api/pedidos');
    expect(r1.status).toBe(500);
    expect(await r1.text()).not.toContain('SENT');
    const r2 = await montar('producao', (c) => c.body(null, 200)).request('/api/pedidos');
    expect(r2.status).toBe(500);
  });

  it('mantém status e cabeçalhos úteis; remove content-length antigo', async () => {
    const r = await montar('producao', (c) => {
      c.header('x-teste', 'sim');
      return c.json({ cliente_nome: 'SENT', versao: 1 }, 202);
    }).request('/api/pedidos');
    expect(r.status).toBe(202);
    expect(r.headers.get('x-teste')).toBe('sim');
    expect(await r.json()).toEqual({ versao: 1 });
  });
});
