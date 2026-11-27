/**
 * Fase 02C-2 — financeiro EMPRESARIAL (B1), contas a pagar/receber, parcelas, pagamentos,
 * conciliação (T-04), venda e Pix (T-05: antecipado, parcial, depois da entrega), aportes,
 * retiradas, transferências, estornos, saldo inicial com fronteira, identidade e concorrência.
 * DADOS FICTÍCIOS; D1 local; dia local da empresa 2027-01-15.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EFEITO_FINANCEIRO } from '@encanta/domain';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import {
  bloqueios,
  cenarioProduto,
  decidirLote,
  HOJE,
  itemDoPedido,
  pedido,
  pedidoCriado,
  PRECO,
  prop,
  tenta,
  um,
} from './apoio-02c';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

async function conta(nome = 'Conta Pix fictícia', tipo_conta = 'conta_pagamento') {
  await aprovarGrupo(m, await enviarEProcessar(m, { tipo: 'conta_financeira', nome, tipo_conta }));
  return (await um<{ id: string }>(m, `SELECT id FROM contas_financeiras WHERE nome = ?`, nome)).id;
}
const saldo = async (contaId: string) =>
  (
    await m.json<{
      saldo: { conhecido: boolean; saldoCentavos?: number; anterioresIgnorados?: number };
    }>('GET', `/api/financeiro/contas/${contaId}`)
  ).corpo.saldo;
const faturamento = async () =>
  (
    await um<{ v: number }>(
      m,
      `SELECT COALESCE(SUM(sinal * valor_centavos), 0) AS v FROM faturamento_fatos`,
    )
  ).v;
const mov = (
  tipo: string,
  contaId: string,
  valor: number,
  extra: Record<string, unknown> = {},
) => ({
  tipo,
  conta_id: contaId,
  data: HOJE,
  valor_centavos: valor,
  evidencia: 'Comprovante fictício',
  ...extra,
});
const situacao = async (pedidoId: string, usuario = 'dona') =>
  (
    await m.json<{ situacao_pagamento?: string; excedente_centavos?: number }>(
      'GET',
      `/api/pedidos/${pedidoId}`,
      usuario,
    )
  ).corpo;
async function balcao(q = 3) {
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'venda_balcao',
      data_efetiva: HOJE,
      evidencia: 'Relato fictício',
      itens: [{ produto: 'Bolo de pote fictício', quantidade: q }],
    }),
  );
  return pedidoCriado(m);
}

describe('B1: contas empresariais e saldo inicial com fronteira', () => {
  it('sem saldo inicial o saldo é DESCONHECIDO; não existe conta pessoal', async () => {
    const c = await conta();
    expect((await saldo(c)).conhecido).toBe(false);
    await aprovarGrupo(m, await enviarEProcessar(m, mov('aporte', c, 5000)));
    expect((await saldo(c)).conhecido).toBe(false);
    expect(
      await tenta(
        m,
        `INSERT INTO contas_financeiras (id, empresa_id, nome, nome_normalizado, tipo, natureza, proposta_id, criado_em) VALUES ('x', 'emp-a', 'Pessoal', 'pessoal', 'conta_bancaria', 'pessoal', 'p', 0)`,
      ),
    ).toBe(false);
  });

  it('só movimentos POSTERIORES à fronteira somam; correção do saldo inicial é versionada', async () => {
    const c = await conta();
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, mov('aporte', c, 1000, { data: '2027-01-10' })),
    ); // anterior à fronteira
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'saldo_inicial',
        conta_id: c,
        data_referencia: '2027-01-12',
        valor_centavos: 20_000,
        evidencia: 'Extrato fictício de 12/01',
      }),
    );
    await aprovarGrupo(m, await enviarEProcessar(m, mov('retirada', c, 3000))); // 15/01, posterior
    expect(await saldo(c)).toMatchObject({
      conhecido: true,
      saldoCentavos: 17_000,
      anterioresIgnorados: 1,
    });
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'saldo_inicial',
        conta_id: c,
        data_referencia: '2027-01-12',
        valor_centavos: 21_000,
        evidencia: 'Extrato corrigido fictício',
      }),
    );
    expect((await saldo(c)).saldoCentavos).toBe(18_000);
    expect(await m.contar('saldos_iniciais')).toBe(2);
    expect(await m.contar('saldos_iniciais', 'vigente = 1')).toBe(1);
    expect(await tenta(m, `UPDATE saldos_iniciais SET valor_centavos = 1`)).toBe(false);
    // Duas correções concorrentes da mesma versão: só uma.
    const a = await enviarEProcessar(m, {
      tipo: 'saldo_inicial',
      conta_id: c,
      data_referencia: '2027-01-12',
      valor_centavos: 1,
      evidencia: 'Extrato A fictício',
    });
    const b = await enviarEProcessar(m, {
      tipo: 'saldo_inicial',
      conta_id: c,
      data_referencia: '2027-01-12',
      valor_centavos: 2,
      evidencia: 'Extrato B fictício',
    });
    await aprovarGrupo(m, a);
    expect(JSON.stringify((await aprovarGrupo(m, b)).corpo)).toMatch(/OBSOLETA/);
    expect(await m.contar('saldos_iniciais')).toBe(3);
  });

  it('aporte e retirada exigem contraparte proprietária e não afetam faturamento', async () => {
    const c = await conta();
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'saldo_inicial',
        conta_id: c,
        data_referencia: '2027-01-14',
        valor_centavos: 0,
        evidencia: 'Conta nova fictícia',
      }),
    );
    await aprovarGrupo(m, await enviarEProcessar(m, mov('aporte', c, 10_000)));
    await aprovarGrupo(m, await enviarEProcessar(m, mov('retirada', c, 4_000)));
    expect((await saldo(c)).saldoCentavos).toBe(6_000);
    expect(await faturamento()).toBe(0);
    expect(await m.contar('movimentos_financeiros', `contraparte = 'proprietaria'`)).toBe(2);
    expect(
      await tenta(
        m,
        `INSERT INTO movimentos_financeiros (id, empresa_id, conta_id, tipo, data_caixa, valor_centavos, delta_centavos, contraparte, evidencia, proposta_id, criado_em) VALUES ('mx', 'emp-a', ?, 'aporte', ?, 1, 1, 'cliente', 'x x x', 'p', 0)`,
        c,
        HOJE,
      ),
    ).toBe(false);
    expect(
      await tenta(
        m,
        `INSERT INTO movimentos_financeiros (id, empresa_id, conta_id, tipo, data_caixa, valor_centavos, delta_centavos, evidencia, proposta_id, criado_em) VALUES ('my', 'emp-a', ?, 'recebimento', ?, 1, -1, 'x x x', 'p', 0)`,
        c,
        HOJE,
      ),
    ).toBe(false);
  });
});

describe('T-05: venda e Pix; caixa ≠ faturamento', () => {
  it('venda de balcão + Pix: UM registro de venda e UM recebimento vinculado', async () => {
    await cenarioProduto(m);
    const c = await conta();
    const p = await balcao(3);
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        mov('recebimento', c, 3 * PRECO, { pedido_id: p.id, identificador: 'E2E-FICT-0001' }),
      ),
    );
    expect(await m.contar('entregas')).toBe(1);
    expect(await m.contar('movimentos_financeiros', `tipo = 'recebimento'`)).toBe(1);
    expect(await m.contar('alocacoes')).toBe(1);
    expect((await situacao(p.id)).situacao_pagamento).toBe('recebido');
    expect(await faturamento()).toBe(3 * PRECO);
  });

  it('Pix ANTECIPADO e parcial antes da entrega: caixa sim, faturamento não; entrega não duplica entrada', async () => {
    const x = await cenarioProduto(m);
    const c = await conta();
    await aprovarGrupo(m, await enviarEProcessar(m, pedido(x.produto, 4)));
    const p = await pedidoCriado(m);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, mov('recebimento', c, PRECO, { pedido_id: p.id })),
    );
    expect((await situacao(p.id)).situacao_pagamento).toBe('parcial');
    expect(await faturamento()).toBe(0);
    const item = await itemDoPedido(m, p.id);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'entrega',
        pedido_id: p.id,
        data_efetiva: HOJE,
        evidencia: 'Retirada fictícia',
        itens: [{ pedido_item_id: item.id, quantidade: 4 }],
      }),
    );
    expect(await faturamento()).toBe(4 * PRECO);
    expect(await m.contar('movimentos_financeiros')).toBe(1); // a entrega não cria entrada de caixa
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        mov('recebimento', c, 3 * PRECO, {
          pedido_id: p.id,
          data: HOJE,
          identificador: 'E2E-FICT-0002',
        }),
      ),
    );
    expect((await situacao(p.id)).situacao_pagamento).toBe('recebido');
  });

  it('T-06: pedido não entregue não fatura e não muda por pagamento', async () => {
    const x = await cenarioProduto(m);
    const c = await conta();
    await aprovarGrupo(m, await enviarEProcessar(m, pedido(x.produto, 2)));
    const p = await pedidoCriado(m);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, mov('recebimento', c, 2 * PRECO, { pedido_id: p.id })),
    );
    expect((await pedidoCriado(m)).estado).toBe('confirmado');
    expect(await faturamento()).toBe(0);
  });

  it('cancelamento após adiantamento: excedente visível; reembolso só até o excedente e por decisão', async () => {
    const x = await cenarioProduto(m);
    const c = await conta();
    await aprovarGrupo(m, await enviarEProcessar(m, pedido(x.produto, 2)));
    const p = await pedidoCriado(m);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, mov('recebimento', c, 2 * PRECO, { pedido_id: p.id })),
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'pedido_cancelamento',
        pedido_id: p.id,
        motivo: 'Desistência fictícia',
      }),
    );
    expect(await situacao(p.id)).toMatchObject({ excedente_centavos: 2 * PRECO });
    expect(await m.contar('movimentos_financeiros', `tipo = 'estorno'`)).toBe(0); // nada estornado automaticamente
    const demais = await enviarEProcessar(
      m,
      mov('reembolso', c, 3 * PRECO, { pedido_id: p.id, motivo: 'Reembolso fictício' }),
    );
    expect(bloqueios(demais, 'lancamento.reembolso')).toMatch(/excedente/);
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        mov('reembolso', c, 2 * PRECO, { pedido_id: p.id, motivo: 'Reembolso fictício aprovado' }),
      ),
    );
    expect(await m.contar('movimentos_financeiros', `tipo = 'reembolso'`)).toBe(1);
  });
});

describe('T-04: compra, título, fatura/Pix e conciliação sem despesa repetida', () => {
  async function compraRegistrada(numero: string, total = 3000) {
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'compra',
        fornecedor: 'Atacado Fictício',
        novo_fornecedor_confirmado: true,
        numero,
        serie: '1',
        data_compra: '2027-01-10',
        total_centavos: total,
        itens: [
          {
            insumo: 'Mistura fictícia',
            quantidade: '1',
            unidade: 'kg',
            preco_total_centavos: total,
            validade: '2027-03-01',
            conservacao_adequada: true,
          },
        ],
      }),
    );
    return (
      await um<{ id: string }>(m, `SELECT id FROM compras WHERE numero_normalizado = ?`, numero)
    ).id;
  }

  it('compra → um título; segundo parcelamento bloqueado; fatura cobre duas compras por alocação', async () => {
    await cenarioProduto(m);
    const c = await conta('Cartão fictício', 'conta_pagamento');
    const a = await compraRegistrada('701');
    const b = await compraRegistrada('702', 2000);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'parcelamento_compra',
        compra_id: a,
        parcelas: [{ vencimento: '2027-02-10', valor_centavos: 3000 }],
      }),
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'parcelamento_compra',
        compra_id: b,
        parcelas: [{ vencimento: '2027-02-10', valor_centavos: 2000 }],
      }),
    );
    const dup = await enviarEProcessar(m, {
      tipo: 'parcelamento_compra',
      compra_id: a,
      parcelas: [{ vencimento: '2027-02-10', valor_centavos: 3000 }],
    });
    expect(bloqueios(dup, 'parcela.registrar')).toMatch(/já tem título/);
    const errado = await enviarEProcessar(m, {
      tipo: 'parcelamento_compra',
      compra_id: a,
      parcelas: [{ vencimento: '2027-02-10', valor_centavos: 1 }],
    });
    expect(bloqueios(errado, 'parcela.registrar')).toBeTruthy();
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        mov('pagamento', c, 5000, {
          identificador: 'FATURA-FICT-01',
          compras: [
            { compra_id: a, valor_centavos: 3000 },
            { compra_id: b, valor_centavos: 2000 },
          ],
        }),
      ),
    );
    expect(await m.contar('titulos', `natureza = 'pagar'`)).toBe(2);
    expect(await m.contar('alocacoes')).toBe(2);
    expect(await m.contar('movimentos_financeiros')).toBe(1);
    // Mesmo comprovante de novo: DUPLICATA (forte); mesma data/valor sem identificador: candidato.
    expect(
      bloqueios(
        await enviarEProcessar(m, mov('pagamento', c, 5000, { identificador: ' fatura-fict-01 ' })),
        'lancamento.pagamento',
      ),
    ).toMatch(/DUPLICATA/);
    const fraco = await enviarEProcessar(m, mov('pagamento', c, 5000));
    expect(bloqueios(fraco, 'lancamento.pagamento')).toMatch(/MOVIMENTO_A_CONFIRMAR/);
    const conhecido = await um<{ id: string }>(m, `SELECT id FROM movimentos_financeiros`);
    const distinto = await enviarEProcessar(
      m,
      mov('pagamento', c, 5000, {
        identidade: { tipo: 'distinta', movimentos_conhecidos: [conhecido.id] },
      }),
    );
    expect(bloqueios(distinto, 'lancamento.pagamento')).toBe('');
    // Pagamento sem título não vira despesa nova.
    const c3 = await compraRegistrada('703', 100);
    expect(
      bloqueios(
        await enviarEProcessar(
          m,
          mov('pagamento', c, 100, { compras: [{ compra_id: c3, valor_centavos: 100 }] }),
        ),
        'lancamento.pagamento',
      ),
    ).toMatch(/sem título a pagar/);
  });

  it('concorrência: duas propostas do mesmo comprovante → um movimento; candidato fraco posterior exige reconfirmação', async () => {
    const c = await conta();
    const a = await enviarEProcessar(m, mov('aporte', c, 777, { identificador: 'APORTE-FICT-9' }));
    const b = await enviarEProcessar(m, mov('aporte', c, 777, { identificador: 'APORTE-FICT-9' }));
    expect((await decidirLote(m, a)).status).toBe(200);
    expect((await decidirLote(m, b)).status).toBe(200);
    await m.cron(4);
    expect(await m.contar('movimentos_financeiros')).toBe(1);
    const x = await enviarEProcessar(m, mov('aporte', c, 888));
    const y = await enviarEProcessar(m, mov('aporte', c, 888));
    await aprovarGrupo(m, x);
    expect(JSON.stringify((await aprovarGrupo(m, y)).corpo)).toMatch(/NOVOS_CANDIDATOS/);
    expect(await m.contar('movimentos_financeiros')).toBe(2);
  });
});

describe('alocações, estornos e renegociação', () => {
  it('limites: natureza, aberto da parcela e sem dupla utilização do movimento', async () => {
    const x = await cenarioProduto(m);
    const c = await conta();
    await aprovarGrupo(m, await enviarEProcessar(m, pedido(x.produto, 2)));
    const p = await pedidoCriado(m);
    const parcela = await um<{ id: string }>(m, `SELECT id FROM parcelas`);
    await aprovarGrupo(m, await enviarEProcessar(m, mov('recebimento', c, 5000)));
    const recebimento = await um<{ id: string }>(m, `SELECT id FROM movimentos_financeiros`);
    expect(
      bloqueios(
        await enviarEProcessar(m, {
          tipo: 'conciliacao',
          movimento_id: recebimento.id,
          alocar: [{ parcela_id: parcela.id, valor_centavos: 2 * PRECO + 1 }],
        }),
        'conciliacao.registrar',
      ),
    ).toMatch(/acima do aberto/);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'conciliacao',
        movimento_id: recebimento.id,
        alocar: [{ parcela_id: parcela.id, valor_centavos: 2 * PRECO }],
      }),
    );
    expect((await situacao(p.id)).situacao_pagamento).toBe('recebido');
    // Natureza incompatível (pagamento em título a receber).
    expect(
      bloqueios(
        await enviarEProcessar(
          m,
          mov('pagamento', c, 10, { alocar: [{ parcela_id: parcela.id, valor_centavos: 10 }] }),
        ),
        'lancamento.pagamento',
      ),
    ).toMatch(/incompatível/);
    // O banco recusa exceder o movimento ou a parcela.
    expect(
      await tenta(
        m,
        `INSERT INTO alocacoes (id, empresa_id, movimento_id, parcela_id, valor_centavos, proposta_id, criado_em) VALUES ('ax', 'emp-a', ?, ?, 1, 'p', 0)`,
        recebimento.id,
        parcela.id,
      ),
    ).toBe(false);
  });

  it('estorno de recebimento compensa alocações, reabre o devido e é único', async () => {
    const x = await cenarioProduto(m);
    const c = await conta();
    await aprovarGrupo(m, await enviarEProcessar(m, pedido(x.produto, 2)));
    const p = await pedidoCriado(m);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, mov('recebimento', c, 2 * PRECO, { pedido_id: p.id })),
    );
    const r = await um<{ id: string }>(m, `SELECT id FROM movimentos_financeiros`);
    const e = {
      tipo: 'estorno_financeiro',
      movimento_id: r.id,
      motivo: 'Pix devolvido (fictício)',
      evidencia: 'Comprovante fictício',
    };
    const a = await enviarEProcessar(m, e);
    const b = await enviarEProcessar(m, e);
    await aprovarGrupo(m, a);
    await aprovarGrupo(m, b);
    expect(await m.contar('movimentos_financeiros', `tipo = 'estorno'`)).toBe(1);
    expect(await m.contar('alocacoes', 'valor_centavos < 0')).toBe(1);
    expect((await situacao(p.id)).situacao_pagamento).toBe('estornado');
    const est = await um<{ id: string }>(
      m,
      `SELECT id FROM movimentos_financeiros WHERE tipo = 'estorno'`,
    );
    expect(
      bloqueios(await enviarEProcessar(m, { ...e, movimento_id: est.id }), 'estorno.registrar'),
    ).toMatch(/não pode ser estornado/);
    // Movimento estornado não pode ser reutilizado em conciliação.
    const parcela = await um<{ id: string }>(m, `SELECT id FROM parcelas`);
    expect(
      bloqueios(
        await enviarEProcessar(m, {
          tipo: 'conciliacao',
          movimento_id: r.id,
          alocar: [{ parcela_id: parcela.id, valor_centavos: 1 }],
        }),
        'conciliacao.registrar',
      ),
    ).toMatch(/estornado/);
  });

  it('transferência: dois lados atômicos, neutra; estorno desfaz os dois lados', async () => {
    const a = await conta('Caixa fictício', 'caixa_fisico');
    const b = await conta('Banco fictício', 'conta_bancaria');
    for (const c of [a, b])
      await aprovarGrupo(
        m,
        await enviarEProcessar(m, {
          tipo: 'saldo_inicial',
          conta_id: c,
          data_referencia: '2027-01-14',
          valor_centavos: 10_000,
          evidencia: 'Contagem fictícia',
        }),
      );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'transferencia',
        conta_origem_id: a,
        conta_destino_id: b,
        data: HOJE,
        valor_centavos: 2500,
        evidencia: 'Depósito fictício',
      }),
    );
    expect([(await saldo(a)).saldoCentavos, (await saldo(b)).saldoCentavos]).toEqual([
      7_500, 12_500,
    ]);
    expect(await faturamento()).toBe(0);
    const saida = await um<{ id: string }>(
      m,
      `SELECT id FROM movimentos_financeiros WHERE tipo = 'transferencia_saida'`,
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'estorno_financeiro',
        movimento_id: saida.id,
        motivo: 'Lançada por engano (fictício)',
        evidencia: 'Registro fictício',
      }),
    );
    expect([(await saldo(a)).saldoCentavos, (await saldo(b)).saldoCentavos]).toEqual([
      10_000, 10_000,
    ]);
    expect(await m.contar('movimentos_financeiros', `tipo = 'estorno'`)).toBe(2);
    expect(
      await tenta(
        m,
        `INSERT INTO movimentos_financeiros (id, empresa_id, conta_id, tipo, data_caixa, valor_centavos, delta_centavos, transferencia_par_id, evidencia, proposta_id, criado_em) VALUES ('t1', 'emp-a', ?, 'transferencia_entrada', ?, 5, 5, 'inexistente', 'x x x', 'p', 0)`,
        b,
        HOJE,
      ),
    ).toBe(false);
  });

  it('renegociação preserva o total e o histórico; cronograma diferente do aberto é bloqueado', async () => {
    const c = await conta();
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'titulo',
        natureza: 'pagar',
        descricao: 'Aluguel fictício',
        competencia: HOJE,
        parcelas: [{ vencimento: '2027-01-20', valor_centavos: 10_000 }],
      }),
    );
    const t = await um<{ id: string }>(m, `SELECT id FROM titulos`);
    const parcela = await um<{ id: string }>(m, `SELECT id FROM parcelas`);
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        mov('pagamento', c, 4000, { alocar: [{ parcela_id: parcela.id, valor_centavos: 4000 }] }),
      ),
    );
    expect(
      bloqueios(
        await enviarEProcessar(m, {
          tipo: 'renegociacao',
          titulo_id: t.id,
          motivo: 'Acordo fictício',
          parcelas: [{ vencimento: '2027-02-20', valor_centavos: 5000 }],
        }),
        'parcela.renegociar',
      ),
    ).toMatch(/≠ saldo em aberto/);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'renegociacao',
        titulo_id: t.id,
        motivo: 'Acordo fictício',
        parcelas: [
          { vencimento: '2027-02-20', valor_centavos: 3000 },
          { vencimento: '2027-03-20', valor_centavos: 3000 },
        ],
      }),
    );
    const det = await m.json<{
      parcelas: { liquido_centavos: number; alocado_centavos: number }[];
    }>('GET', `/api/financeiro/titulos/${t.id}`);
    expect(det.corpo.parcelas).toHaveLength(3);
    expect(det.corpo.parcelas.reduce((s, p) => s + p.liquido_centavos, 0)).toBe(10_000);
    expect(det.corpo.parcelas.reduce((s, p) => s + p.alocado_centavos, 0)).toBe(4000);
  });
});

describe('T-13 e paridade', () => {
  it('financeiro só para quem tem financeiro:ler; atendimento vê situação, não contas; outra empresa não vê', async () => {
    await cenarioProduto(m);
    const c = await conta();
    const p = await balcao(1);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, mov('recebimento', c, PRECO, { pedido_id: p.id })),
    );
    for (const u of ['dev-producao', 'dev-atendimento', 'dev-marketing']) {
      expect((await m.json('GET', '/api/financeiro/contas', u)).status).toBe(403);
      expect((await m.json('GET', '/api/financeiro/movimentos', u)).status).toBe(403);
    }
    const at = await situacao(p.id, 'dev-atendimento');
    expect(at.situacao_pagamento).toBe('recebido');
    expect(JSON.stringify(at)).not.toMatch(
      /conta_id|identificador_externo|movimentos_financeiros|parcela|titulo|alocac/,
    );
    expect(await situacao(p.id, 'dev-producao')).not.toHaveProperty('situacao_pagamento');
    expect((await m.json('GET', `/api/financeiro/contas/${c}`, 'dona-b')).status).toBe(404);
    expect(
      (await m.json<{ contas: unknown[] }>('GET', '/api/financeiro/contas', 'dona-b')).corpo.contas,
    ).toHaveLength(0);
    const g = await enviarEProcessar(m, mov('aporte', c, 1), 'dona-b');
    expect(bloqueios(g, 'lancamento.aporte')).toMatch(/inexistente/);
  });

  it('efeitos de caixa: domínio × _efeito_financeiro; tabela de regras imutável', async () => {
    const r = await m.db.prepare(`SELECT * FROM _efeito_financeiro ORDER BY tipo`).all<{
      tipo: string;
      sinal: number;
      afeta_resultado: number;
      natureza_alocavel: string | null;
      contraparte_proprietaria: number;
    }>();
    expect(
      r.results.map((x) => [
        x.tipo,
        {
          sinal: x.sinal,
          afetaResultado: x.afeta_resultado === 1,
          naturezaAlocavel: x.natureza_alocavel,
          contraparteProprietaria: x.contraparte_proprietaria === 1,
        },
      ]),
    ).toEqual(Object.entries(EFEITO_FINANCEIRO).sort(([a], [b]) => (a < b ? -1 : 1)));
    expect(
      await tenta(m, `UPDATE _efeito_financeiro SET afeta_resultado = 1 WHERE tipo = 'aporte'`),
    ).toBe(false);
    expect(prop).toBeTypeOf('function');
  });
});
