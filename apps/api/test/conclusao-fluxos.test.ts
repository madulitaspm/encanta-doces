import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConteudoEntrada } from '@encanta/schemas';
import {
  centavosDeReais,
  formularioPorId,
  linhasDe,
  serializarLinhas,
  validarCampos,
  type ContextoMontagem,
  type Valores,
} from '../../web/src/paginas/informar/formularios';
import { criarMundo, type GrupoResposta, type Mundo } from './apoio-02a';
import { um } from './apoio-02c';

/**
 * Conclusão operacional: os conteúdos montados pelos FORMULÁRIOS da interface (os mesmos que o
 * navegador envia) percorrem entrada → Central → decisão → execução e geram os reflexos esperados
 * em estoque, pedidos, entregas e financeiro. Dados FICTÍCIOS. O dia local do teste é 2027-01-15.
 */
const HOJE = '2027-01-15';
let m: Mundo;
beforeAll(async () => {
  m = await criarMundo();
}, 60_000);
afterAll(async () => m?.fechar());

const j = async <T>(met: string, c: string, u = 'dona', b?: unknown) =>
  (await m.json<T>(met, c, u, b)).corpo;
const ctxDe = async (): Promise<ContextoMontagem> => {
  const rec = (
    await j<{ receitas: { produto_id: string; nome: string }[] }>('GET', '/api/memoria/receitas')
  ).receitas;
  const ins = (await j<{ insumos: { id: string; nome: string }[] }>('GET', '/api/memoria/insumos'))
    .insumos;
  const forn = (
    await j<{ fornecedores: { id: string; nome: string }[] }>('GET', '/api/fornecedores')
  ).fornecedores;
  const nomes = {
    produto: new Map(rec.map((r) => [r.produto_id, r.nome])),
    insumo: new Map(ins.map((i) => [i.id, i.nome])),
    fornecedor: new Map(forn.map((f) => [f.id, f.nome])),
  };
  return { nome: (f, id) => nomes[f].get(id) ?? '' };
};

/** Preenche o formulário como a interface faz: valida, monta, confere o contrato e envia. */
async function pelaInterface(formId: string, v: Valores, usuario = 'dona', chave?: string) {
  const f = formularioPorId(formId)!;
  expect(validarCampos(f, v), `${formId}: validação da tela`).toEqual({});
  const conteudo = f.montar(v, await ctxDe());
  const contrato = ConteudoEntrada.safeParse(conteudo);
  expect(contrato.success, `${formId}: ${JSON.stringify(contrato.error?.issues)}`).toBe(true);
  const r = await m.json<{ entrada_id: string; reenvio: boolean; possivel_reenvio_de: string[] }>(
    'POST',
    '/api/entradas',
    usuario,
    { tipo: 'estruturada', conteudo, ...(chave ? { chave_idempotencia: chave } : {}) },
  );
  return { status: r.status, ...r.corpo, conteudo };
}
const grupoDa = async (entradaId: string, usuario = 'dona') => {
  await m.cron(3);
  const e = await j<{
    entrada: { status: string; erro: string | null };
    grupo: { id: string } | null;
  }>('GET', `/api/entradas/${entradaId}`, usuario);
  if (!e.grupo) return { entrada: e.entrada, grupo: null };
  return {
    entrada: e.entrada,
    grupo: await j<GrupoResposta>('GET', `/api/aprovacoes/grupos/${e.grupo.id}`, 'dona'),
  };
};
/** Decide como a proprietária: lote para as comuns, uma a uma para as individuais; depois executa. */
async function aprovarTudo(g: GrupoResposta) {
  const lote = g.propostas
    .filter(
      (p) => p.individual === 0 && p.estado_decisao === 'pendente' && p.bloqueios.length === 0,
    )
    .map((p) => ({ id: p.id, versao: p.versao }));
  if (lote.length) {
    const r = await m.json('POST', '/api/aprovacoes/lote', 'dona', { propostas: lote });
    expect(r.status, JSON.stringify(r.corpo)).toBe(200);
    await m.cron(3);
  }
  for (const p of g.propostas.filter(
    (x) => x.individual === 1 && x.estado_decisao === 'pendente',
  )) {
    const d = (
      await j<{ proposta: { versao: number } }>('GET', `/api/aprovacoes/propostas/${p.id}`)
    ).proposta;
    const r = await m.json('POST', `/api/aprovacoes/propostas/${p.id}/decisao`, 'dona', {
      acao: 'aprovar',
      versao: d.versao,
    });
    expect(r.status, JSON.stringify(r.corpo)).toBe(200);
    await m.cron(3);
  }
}
const enviarEAprovar = async (formId: string, v: Valores, usuario = 'dona') => {
  const r = await pelaInterface(formId, v, usuario);
  expect(r.status, `${formId}`).toBe(202);
  const g = await grupoDa(r.entrada_id, usuario);
  expect(g.grupo, `${formId}: ${JSON.stringify(g.entrada)}`).not.toBeNull();
  await aprovarTudo(g.grupo!);
  return { ...r, grupo: g.grupo! };
};
const insumoId = async (nome: string) =>
  (
    await j<{ insumos: { id: string; nome: string }[] }>('GET', '/api/memoria/insumos')
  ).insumos.find((i) => i.nome === nome)!.id;

const itemDoPedido = async () =>
  (await um<{ id: string }>(m, `SELECT id FROM pedido_itens LIMIT 1`)).id;
const LEITE = 'Leite condensado (fictício)';
const CHOCO = 'Chocolate em pó (fictício)';
const PRODUTO = 'Brigadeiro de colher (fictício)';
const itens = (...l: Valores[]) => serializarLinhas(l);

describe('utilitários dos formulários', () => {
  it('reais → centavos sem ponto flutuante; formatos inválidos viram null', () => {
    expect(centavosDeReais('12,50')).toBe(1250);
    expect(centavosDeReais('12.5')).toBe(1250);
    expect(centavosDeReais('0,07')).toBe(7);
    expect(centavosDeReais('1999999999,99')).toBe(199999999999);
    for (const ruim of ['', '12,505', '-1', 'abc', '1,2,3', '1e3', ' '])
      expect(centavosDeReais(ruim)).toBeNull();
  });
  it('linhas: forma inesperada vira lista vazia', () => {
    expect(linhasDe('não é json')).toEqual([]);
    expect(linhasDe('{"a":1}')).toEqual([]);
    expect(linhasDe(serializarLinhas([{ a: '1' }]))).toEqual([{ a: '1' }]);
  });
});

describe('jornada completa pela interface: receita → compra → produção → pedido → entrega → recebimento', () => {
  it('1. receita (cadastra produto e insumos, com preço de venda) e aprovação', async () => {
    const r = await enviarEAprovar('receita', {
      nome: PRODUTO,
      produto_nome: '',
      rendimento_unidades: '12',
      tempo_minutos: '45',
      preco_venda: '14,00',
      itens: itens(
        { nome: LEITE, quantidade: '2', unidade: 'un', tipo: 'ingrediente' },
        { nome: CHOCO, quantidade: '200', unidade: 'g', tipo: '' },
      ),
    });
    expect(r.grupo.propostas.map((p) => p.action_type)).toEqual(
      expect.arrayContaining(['receita.criar']),
    );
    expect(await m.contar('receitas')).toBe(1);
    expect(await m.contar('insumos')).toBe(2);
    const preco = await um<{ n: number }>(m, `SELECT COUNT(*) n FROM precos_produto`);
    expect(preco.n).toBe(1); // preço de venda aprovado individualmente
  });

  it('2. fornecedor, 3. compra de insumos: lotes entram no estoque só após a aprovação', async () => {
    await enviarEAprovar('fornecedor', {
      nome: 'Atacado Doce Mundo (fictício)',
      contato_oficial: '(00) 0000-0000 fictício',
      condicoes: '',
    });
    const fornecedorId = (await j<{ fornecedores: { id: string }[] }>('GET', '/api/fornecedores'))
      .fornecedores[0]!.id;
    const antes = await m.contar('lotes');
    const r = await pelaInterface('compra', {
      fornecedor_id: fornecedorId,
      data_compra: HOJE,
      numero: '1001',
      serie: '1',
      forma_pagamento: 'Pix',
      itens: itens(
        {
          insumo_id: await insumoId(LEITE),
          quantidade: '24',
          unidade: 'un',
          preco_total: '144,00',
          validade: '2027-06-30',
          conservacao: 'sim',
        },
        {
          insumo_id: await insumoId(CHOCO),
          quantidade: '2000',
          unidade: 'g',
          preco_total: '44,00',
          validade: '',
          conservacao: '',
        },
      ),
    });
    expect(r.status).toBe(202);
    const g = await grupoDa(r.entrada_id);
    expect(await m.contar('lotes')).toBe(antes); // nada antes da decisão
    await aprovarTudo(g.grupo!);
    expect(await m.contar('lotes')).toBe(antes + 2);
    const leite = await um<{ saldo_milesimos: number; validade_status: string }>(
      m,
      `SELECT saldo_milesimos, validade_status FROM lotes WHERE insumo_id = ?`,
      await insumoId(LEITE),
    );
    expect(leite).toMatchObject({ saldo_milesimos: 24_000, validade_status: 'confirmada' });
    const choco = await um<{ validade_status: string }>(
      m,
      `SELECT validade_status FROM lotes WHERE insumo_id = ?`,
      await insumoId(CHOCO),
    );
    expect(choco.validade_status).toBe('a_confirmar'); // validade não informada: nunca inventada
    expect(await m.contar('compras')).toBe(1);
  });

  it('3b. segunda compra do chocolate, agora com validade e conservação informadas', async () => {
    const fornecedorId = (await j<{ fornecedores: { id: string }[] }>('GET', '/api/fornecedores'))
      .fornecedores[0]!.id;
    await enviarEAprovar('compra', {
      fornecedor_id: fornecedorId,
      data_compra: HOJE,
      numero: '1002',
      serie: '1',
      forma_pagamento: '',
      itens: itens({
        insumo_id: await insumoId(CHOCO),
        quantidade: '2000',
        unidade: 'g',
        preco_total: '44,00',
        validade: '2027-09-30',
        conservacao: 'sim',
      }),
    });
    expect(
      await m.contar(
        'lotes',
        "validade_status = 'confirmada' AND insumo_id = ?",
        await insumoId(CHOCO),
      ),
    ).toBe(1);
  });

  it('4. produção realizada: baixa os insumos e cria o lote do produto', async () => {
    const receitaId = (await j<{ receitas: { id: string }[] }>('GET', '/api/memoria/receitas'))
      .receitas[0]!.id;
    await enviarEAprovar('producao_realizada', {
      receita_id: receitaId,
      unidades_produzidas: '12',
      perdas_unidades: '',
      data_fabricacao: HOJE,
      validade: '2027-01-25',
      conservacao: 'sim',
      evidencia: 'Registro fictício da produção',
      consumos: itens(
        { insumo_id: await insumoId(LEITE), quantidade: '2', unidade: 'un' },
        { insumo_id: await insumoId(CHOCO), quantidade: '200', unidade: 'g' },
      ),
    });
    expect(
      await um(m, `SELECT saldo_milesimos s FROM lotes WHERE insumo_id = ?`, await insumoId(LEITE)),
    ).toMatchObject({ s: 22_000 });
    expect(
      await um(
        m,
        `SELECT saldo_milesimos s FROM lotes WHERE insumo_id = ? AND validade_status = 'confirmada'`,
        await insumoId(CHOCO),
      ),
    ).toMatchObject({ s: 1_800_000 });
    expect(
      await um(m, `SELECT saldo_milesimos s FROM lotes WHERE item_tipo = 'produto'`),
    ).toMatchObject({ s: 12_000 });
    expect(await m.contar('producoes')).toBe(1);
    expect(await m.contar('producao_consumos')).toBe(2);
  });

  it('5. conta, 6. pedido (preço do cardápio, nunca calculado na tela)', async () => {
    await enviarEAprovar('conta_financeira', {
      nome: 'Conta Pix (fictício)',
      tipo_conta: 'conta_pagamento',
    });
    const produtoId = (
      await j<{ receitas: { produto_id: string }[] }>('GET', '/api/memoria/receitas')
    ).receitas[0]!.produto_id;
    const r = await enviarEAprovar('pedido', {
      cliente_nome: 'Cliente Exemplo (fictício)',
      cliente_contato: '(00) 00000-0000 fictício',
      canal: 'WhatsApp',
      data_pedido: HOJE,
      data_entrega_prevista: '2027-01-16',
      modalidade: 'retirada',
      observacoes: 'Pedido de exemplo',
      itens: itens({
        produto_id: produtoId,
        quantidade: '4',
        preco_acordado: '',
        motivo_preco: '',
      }),
    });
    expect(r.conteudo['itens']).toEqual([
      { produto: PRODUTO, produto_id: produtoId, quantidade: 4 },
    ]);
    const ped = await um<{ id: string; estado: string }>(m, `SELECT id, estado FROM pedidos`);
    const item = await um<{
      quantidade: number;
      preco_unitario_centavos: number;
      total_centavos: number;
    }>(m, `SELECT quantidade, preco_unitario_centavos, total_centavos FROM pedido_itens`);
    expect(item).toEqual({ quantidade: 4, preco_unitario_centavos: 1400, total_centavos: 5600 });
    expect(ped.estado).not.toBe('cancelado');
    expect(await m.contar('titulos')).toBe(1); // compromisso a receber criado pelas regras existentes
  });

  it('7. entrega e 8. recebimento: refletem em pedido, estoque e financeiro', async () => {
    const pedidoId = (await um<{ id: string }>(m, `SELECT id FROM pedidos`)).id;
    await enviarEAprovar('entrega', {
      pedido_id: pedidoId,
      data_efetiva: HOJE,
      evidencia: 'Retirada fictícia no balcão',
      itens: itens({ pedido_item_id: await itemDoPedido(), quantidade: '4' }),
    });
    expect(await m.contar('entregas')).toBe(1);
    expect(await um(m, `SELECT SUM(quantidade) q FROM entrega_itens`)).toMatchObject({ q: 4 });
    expect(
      await um(m, `SELECT saldo_milesimos s FROM lotes WHERE item_tipo = 'produto'`),
    ).toMatchObject({ s: 8_000 });
    const contaId = (await j<{ contas: { id: string }[] }>('GET', '/api/financeiro/contas'))
      .contas[0]!.id;
    await enviarEAprovar('recebimento', {
      conta_id: contaId,
      data: HOJE,
      valor: '56,00',
      pedido_id: pedidoId,
      meio: 'Pix',
      evidencia: 'Comprovante fictício',
    });
    expect(
      await um(
        m,
        `SELECT delta_centavos d, valor_centavos v FROM movimentos_financeiros WHERE tipo = 'recebimento'`,
      ),
    ).toEqual({ d: 5600, v: 5600 });
    expect(await m.contar('alocacoes')).toBeGreaterThan(0);
    const det = await j<{
      situacaoEntrega?: string;
      situacao_entrega?: string;
      situacao_pagamento?: string | null;
    }>('GET', `/api/pedidos/${pedidoId}`);
    expect(det.situacao_entrega ?? det.situacaoEntrega).toBe('entregue');
    expect(det.situacao_pagamento).toBe('recebido');
  });

  it('persistência: tudo continua legível depois (como ao recarregar a página) e sem inconsistências', async () => {
    const lotes = await j<{ lotes: unknown[] }>('GET', '/api/estoque/lotes');
    expect(lotes.lotes.length).toBeGreaterThanOrEqual(3);
    expect((await j<{ pedidos: unknown[] }>('GET', '/api/pedidos')).pedidos).toHaveLength(1);
    expect((await j<{ producoes: unknown[] }>('GET', '/api/producoes')).producoes).toHaveLength(1);
    expect(
      await um(m, `SELECT COUNT(*) n FROM lotes WHERE reservado_milesimos > saldo_milesimos`),
    ).toMatchObject({ n: 0 });
    expect(
      await um(
        m,
        `SELECT COUNT(*) n FROM lotes l WHERE saldo_milesimos <> COALESCE((SELECT SUM(delta_fisico) FROM movimentos_estoque x WHERE x.lote_id = l.id), 0)`,
      ),
    ).toMatchObject({ n: 0 });
    expect(
      await um(
        m,
        `SELECT COUNT(*) n FROM movimentos_financeiros WHERE ABS(delta_centavos) <> valor_centavos`,
      ),
    ).toMatchObject({ n: 0 });
  });
});

describe('prevenção de duplicações, isolamento e falhas', () => {
  it('o mesmo envio (mesma chave) não vira duas entradas; conteúdo igual com outra chave é sinalizado', async () => {
    const pedidoId = (await um<{ id: string }>(m, `SELECT id FROM pedidos`)).id;
    const v = {
      pedido_id: pedidoId,
      data_efetiva: HOJE,
      evidencia: 'Segunda tentativa fictícia',
      itens: itens({ pedido_item_id: await itemDoPedido(), quantidade: '4' }),
    };
    const antes = await m.contar('entradas');
    const a = await pelaInterface('entrega', v, 'dona', 'web-chave-fixa-1');
    const b = await pelaInterface('entrega', v, 'dona', 'web-chave-fixa-1');
    expect(a.entrada_id).toBe(b.entrada_id);
    expect(b.reenvio).toBe(true);
    expect(await m.contar('entradas')).toBe(antes + 1);
    const c = await pelaInterface('entrega', v, 'dona', 'web-chave-fixa-2');
    expect(c.entrada_id).not.toBe(a.entrada_id);
    expect(c.possivel_reenvio_de).toContain(a.entrada_id); // possível repetição: a tela avisa
  });

  it('entrega repetida do que já foi entregue não gera nova entrega nem baixa de estoque', async () => {
    const antes = {
      e: await m.contar('entregas'),
      lote: await um(m, `SELECT saldo_milesimos s FROM lotes WHERE item_tipo = 'produto'`),
    };
    await m.cron(4);
    const pend = await m.db
      .prepare(
        `SELECT id, estado_decisao FROM propostas WHERE estado_decisao = 'pendente' AND action_type LIKE 'entrega%'`,
      )
      .all<{ id: string }>();
    for (const p of pend.results) {
      const d = (
        await j<{ proposta: { versao: number; bloqueios: string[] } }>(
          'GET',
          `/api/aprovacoes/propostas/${p.id}`,
        )
      ).proposta;
      if (d.bloqueios.length === 0)
        await m.json('POST', `/api/aprovacoes/propostas/${p.id}/decisao`, 'dona', {
          acao: 'aprovar',
          versao: d.versao,
        });
    }
    await m.cron(4);
    expect(await m.contar('entregas')).toBe(antes.e);
    expect(await um(m, `SELECT saldo_milesimos s FROM lotes WHERE item_tipo = 'produto'`)).toEqual(
      antes.lote,
    );
  });

  it('Produção: vê só receita, compra e produção; pedido, entrega e recebimento são recusados pelo servidor', async () => {
    const pedidoId = (await um<{ id: string }>(m, `SELECT id FROM pedidos`)).id;
    const contaId = (await j<{ contas: { id: string }[] }>('GET', '/api/financeiro/contas'))
      .contas[0]!.id;
    const produtoId = (
      await j<{ receitas: { produto_id: string }[] }>('GET', '/api/memoria/receitas')
    ).receitas[0]!.produto_id;
    const tentativas: [string, Valores][] = [
      [
        'pedido',
        {
          data_pedido: HOJE,
          data_entrega_prevista: '2027-01-20',
          modalidade: 'retirada',
          itens: itens({
            produto_id: produtoId,
            quantidade: '1',
            preco_acordado: '',
            motivo_preco: '',
          }),
        },
      ],
      [
        'entrega',
        {
          pedido_id: pedidoId,
          data_efetiva: HOJE,
          evidencia: 'tentativa',
          itens: itens({ pedido_item_id: await itemDoPedido(), quantidade: '1' }),
        },
      ],
      ['recebimento', { conta_id: contaId, data: HOJE, valor: '1,00', evidencia: 'tentativa' }],
    ];
    for (const [id, v] of tentativas) {
      const f = formularioPorId(id)!;
      const conteudo = f.montar(v, await ctxDe());
      const r = await m.req('POST', '/api/entradas', 'dev-producao', {
        tipo: 'estruturada',
        conteudo,
      });
      expect(r.status, id).toBe(403);
      expect(await r.text()).toContain('SEM_PERMISSAO_PARA_O_TIPO');
    }
    for (const u of ['dev-atendimento', 'dev-marketing'])
      expect(
        (
          await m.req('POST', '/api/entradas', u, {
            tipo: 'estruturada',
            conteudo: { tipo: 'compra' },
          })
        ).status,
      ).toBe(403);
  });

  it('Produção registra receita, compra e produção; o que ela envia só vale com a decisão da proprietária', async () => {
    const antes = await m.contar('receitas');
    const r = await pelaInterface(
      'receita',
      {
        nome: 'Beijinho de colher (fictício)',
        produto_nome: '',
        rendimento_unidades: '10',
        preco_venda: '',
        itens: itens({ nome: LEITE, quantidade: '2', unidade: 'un', tipo: '' }),
      },
      'dev-producao',
    );
    expect(r.status).toBe(202);
    await m.cron(4);
    expect(await m.contar('receitas')).toBe(antes);
  });

  it('falhas conhecidas voltam como bloqueio ou erro de validação, sem registro parcial', async () => {
    // entrega com data futura: o servidor bloqueia (ou rejeita) e nada é gravado
    const pedidoId = (await um<{ id: string }>(m, `SELECT id FROM pedidos`)).id;
    const antes = { e: await m.contar('entregas'), mov: await m.contar('movimentos_estoque') };
    const f = formularioPorId('entrega')!;
    const futura = f.montar(
      {
        pedido_id: pedidoId,
        data_efetiva: '2030-01-01',
        evidencia: 'data futura fictícia',
        itens: itens({ pedido_item_id: await itemDoPedido(), quantidade: '4' }),
      },
      await ctxDe(),
    );
    const r = await m.json<{ entrada_id: string }>('POST', '/api/entradas', 'dona', {
      tipo: 'estruturada',
      conteudo: futura,
    });
    if (r.status === 202) {
      await m.cron(4);
      const g = await grupoDa(r.corpo.entrada_id);
      const bloqueada = !g.grupo || g.grupo.propostas.every((p) => p.bloqueios.length > 0);
      expect(bloqueada).toBe(true);
    } else expect(r.status).toBeGreaterThanOrEqual(400);
    expect(await m.contar('entregas')).toBe(antes.e);
    expect(await m.contar('movimentos_estoque')).toBe(antes.mov);
    // conteúdo que a tela não aceita nem chega a enviar
    expect(
      validarCampos(formularioPorId('recebimento')!, {
        conta_id: '',
        data: '2027-13',
        valor: '12,505',
        evidencia: '',
      }),
    ).toMatchObject({
      conta_id: expect.any(String),
      data: expect.any(String),
      valor: expect.any(String),
      evidencia: expect.any(String),
    });
  });
});

describe('lote com validade a confirmar não pode ser consumido (regra de validade conservadora)', () => {
  it('a produção que dependeria dele fica BLOQUEADA, sem baixa de estoque', async () => {
    const outro = await criarMundo();
    try {
      const antes = m;
      m = outro; // os auxiliares usam o mundo corrente
      await enviarEAprovar('receita', {
        nome: 'Doce B (fictício)',
        produto_nome: '',
        rendimento_unidades: '10',
        preco_venda: '',
        tempo_minutos: '',
        itens: itens({ nome: 'Cacau (fictício)', quantidade: '100', unidade: 'g', tipo: '' }),
      });
      await enviarEAprovar('fornecedor', {
        nome: 'Fornecedor B (fictício)',
        contato_oficial: 'contato fictício',
        condicoes: '',
      });
      const fornecedorId = (await j<{ fornecedores: { id: string }[] }>('GET', '/api/fornecedores'))
        .fornecedores[0]!.id;
      await enviarEAprovar('compra', {
        fornecedor_id: fornecedorId,
        data_compra: HOJE,
        numero: '1',
        serie: '',
        forma_pagamento: '',
        itens: itens({
          insumo_id: await insumoId('Cacau (fictício)'),
          quantidade: '1000',
          unidade: 'g',
          preco_total: '10,00',
          validade: '',
          conservacao: '',
        }),
      });
      const receitaId = (await j<{ receitas: { id: string }[] }>('GET', '/api/memoria/receitas'))
        .receitas[0]!.id;
      const r = await pelaInterface('producao_realizada', {
        receita_id: receitaId,
        unidades_produzidas: '10',
        perdas_unidades: '',
        data_fabricacao: HOJE,
        validade: '',
        conservacao: '',
        evidencia: 'registro fictício',
        consumos: itens({
          insumo_id: await insumoId('Cacau (fictício)'),
          quantidade: '100',
          unidade: 'g',
        }),
      });
      const g = await grupoDa(r.entrada_id);
      const proposta = g.grupo!.propostas.find((p) => p.action_type === 'producao.realizar')!;
      expect(proposta.bloqueios.join(' ')).toMatch(/lotes liberados insuficientes/);
      const mov = await m.contar('movimentos_estoque', "tipo LIKE '%consumo%'");
      expect(mov).toBe(0);
      expect(await m.contar('producoes')).toBe(0);
      m = antes;
    } finally {
      await outro.fechar();
    }
  });
});
