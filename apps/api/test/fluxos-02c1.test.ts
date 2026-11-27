/**
 * Fase 02C-1 — pedidos, entregas, reservas, vendas e faturamento (Auditoria 011).
 * Q9 (faturamento na entrega confirmada, competência na data efetiva), B2 (compromisso a
 * receber na confirmação), B3 (ocorrência divergente e regularização), T-05/T-06 (parte de
 * venda), T-09 (bloqueio de venda), T-11, T-12, T-13, concorrência, reconciliação.
 * DADOS FICTÍCIOS; D1 local; dia local da empresa 2027-01-15.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TRANSICOES_PEDIDO } from '@encanta/domain';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import {
  bloqueios,
  cenarioProduto,
  decidirIndividual,
  decidirLote,
  HOJE,
  itemDoPedido,
  pedido,
  pedidoCriado,
  PRECO,
  produzir,
  prop,
  tenta,
  um,
} from './apoio-02c';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const estadoProposta = async (id: string) =>
  (
    await m.json<{
      proposta: { estado_decisao: string; estado_execucao: string; motivo_estado: string | null };
    }>('GET', `/api/aprovacoes/propostas/${id}`)
  ).corpo.proposta;
const saldoLote = async (id: string) =>
  um<{ saldo_milesimos: number; reservado_milesimos: number }>(
    m,
    `SELECT saldo_milesimos, reservado_milesimos FROM lotes WHERE id = ?`,
    id,
  );
const faturamento = async () =>
  (
    await um<{ v: number }>(
      m,
      `SELECT COALESCE(SUM(sinal * valor_centavos), 0) AS v FROM faturamento_fatos`,
    )
  ).v;
const entrega = (
  pedidoId: string,
  pedidoItemId: string,
  quantidade: number,
  extra: Record<string, unknown> = {},
) => ({
  tipo: 'entrega',
  pedido_id: pedidoId,
  data_efetiva: HOJE,
  evidencia: 'Retirada fictícia confirmada',
  itens: [{ pedido_item_id: pedidoItemId, quantidade }],
  ...extra,
});
async function pedidoAprovado(
  produto: string,
  quantidade = 4,
  extra: Record<string, unknown> = {},
) {
  await aprovarGrupo(m, await enviarEProcessar(m, pedido(produto, quantidade, extra)));
  const p = await pedidoCriado(m);
  return { p, item: (await itemDoPedido(m, p.id)).id };
}
async function reconciliar() {
  const r = await m.db
    .prepare(
      `SELECT l.id, l.saldo_milesimos s, l.reservado_milesimos r, COALESCE(SUM(mv.delta_fisico), 0) f, COALESCE(SUM(mv.delta_reservado), 0) dr
         FROM lotes l LEFT JOIN movimentos_estoque mv ON mv.lote_id = l.id AND mv.empresa_id = l.empresa_id GROUP BY l.id`,
    )
    .all<{ s: number; r: number; f: number; dr: number }>();
  for (const l of r.results) expect([l.s, l.r]).toEqual([l.f, l.dr]);
  // Reservado do lote = reservas ativas de produção + de pedidos (mesmo saldo).
  const res = await m.db
    .prepare(
      `SELECT l.id, l.reservado_milesimos r,
              COALESCE((SELECT SUM(restante_milesimos) FROM reservas x WHERE x.lote_id = l.id AND x.estado = 'ativa'), 0)
            + COALESCE((SELECT SUM(restante_milesimos) FROM reservas_pedido y WHERE y.lote_id = l.id AND y.estado = 'ativa'), 0) AS ativas
         FROM lotes l`,
    )
    .all<{ r: number; ativas: number }>();
  for (const l of res.results) expect(l.r).toBe(l.ativas);
}

describe('pedido e compromisso a receber (B2)', () => {
  it('pedido, compromisso a receber e compromisso de entrega são atômicos; pedido NÃO é faturamento', async () => {
    const c = await cenarioProduto(m);
    const g = await enviarEProcessar(m, pedido(c.produto, 4));
    expect(g.propostas.map((p) => [p.action_type, p.agente_id]).sort()).toEqual([
      ['parcela.registrar', 'financeiro'],
      ['pedido.registrar', 'atendimento'],
    ]);
    // Pedido sem o título é recusado (conjunto inseparável).
    const pd = prop(g, 'pedido.registrar');
    expect(
      (
        await m.json('POST', `/api/aprovacoes/propostas/${pd.id}/decisao`, 'dona', {
          acao: 'aprovar',
          versao: pd.versao,
        })
      ).status,
    ).toBe(409);
    await aprovarGrupo(m, g);
    const p = await pedidoCriado(m);
    expect(p.estado).toBe('confirmado');
    const t = await um<{ valor_original_centavos: number; natureza: string; estado: string }>(
      m,
      `SELECT * FROM titulos WHERE origem_id = ?`,
      p.id,
    );
    expect(t).toMatchObject({
      valor_original_centavos: 4 * PRECO,
      natureza: 'receber',
      estado: 'aberto',
    });
    expect(await m.contar('parcelas')).toBe(1);
    expect(
      await m.contar(
        'compromissos',
        `tipo = 'entrega' AND estado = 'pendente' AND origem_id = ?`,
        p.id,
      ),
    ).toBe(1);
    expect(await faturamento()).toBe(0);
    expect(
      await tenta(
        m,
        `INSERT INTO titulos (id, empresa_id, natureza, origem_tipo, origem_id, competencia, descricao, valor_original_centavos, estado, proposta_id, criado_em) VALUES ('t2', 'emp-a', 'receber', 'pedido', ?, ?, 'dup', 1, 'aberto', 'p', 0)`,
        p.id,
        HOJE,
      ),
    ).toBe(false);
  });

  it('parcelas informadas precisam somar o total; preço vigente alterado após a proposta torna o pedido obsoleto', async () => {
    const c = await cenarioProduto(m);
    const ruim = await enviarEProcessar(
      m,
      pedido(c.produto, 2, { parcelas: [{ vencimento: '2027-01-20', valor_centavos: 1 }] }),
    );
    expect(bloqueios(ruim, 'parcela.registrar')).toMatch(/não somam/);
    const g = await enviarEProcessar(
      m,
      pedido(c.produto, 2, {
        parcelas: [
          { vencimento: '2027-01-17', valor_centavos: PRECO },
          { vencimento: '2027-02-17', valor_centavos: PRECO },
        ],
      }),
    );
    await m.db
      .prepare(`UPDATE produtos SET versao = versao + 1 WHERE id = ?`)
      .bind(c.produto)
      .run();
    const r = await aprovarGrupo(m, g);
    expect(JSON.stringify(r.corpo)).toMatch(/OBSOLETA/);
    expect(await m.contar('pedidos')).toBe(0);
  });

  it('desconto/preço de exceção exige decisão INDIVIDUAL antes do pedido; produto sem preço bloqueia', async () => {
    const c = await cenarioProduto(m);
    const g = await enviarEProcessar(
      m,
      pedido(c.produto, 2, {
        itens: [
          {
            produto: 'Bolo de pote fictício',
            produto_id: c.produto,
            quantidade: 2,
            preco_acordado_centavos: 1000,
            motivo_preco: 'Cliente fictício recorrente',
          },
        ],
      }),
    );
    const exc = prop(g, 'preco.acordar_excecao');
    expect(exc.individual).toBe(1);
    // Sem a exceção concluída, o lote do pedido é recusado.
    expect((await decidirLote(m, g)).status).toBe(409);
    await decidirIndividual(m, exc.id, exc.versao);
    await aprovarGrupo(m, g);
    const item = await um<{
      preco_unitario_centavos: number;
      preco_acordado_id: string;
      total_centavos: number;
    }>(m, `SELECT * FROM pedido_itens`);
    expect(item).toMatchObject({ preco_unitario_centavos: 1000, total_centavos: 2000 });
    expect(item.preco_acordado_id).toBeTruthy();
    // O cardápio não muda.
    expect(await m.contar('precos_produto')).toBe(1);
    const sem = await enviarEProcessar(m, {
      ...pedido(c.produto),
      itens: [{ produto: 'Produto inexistente fictício', quantidade: 1 }],
    });
    expect(bloqueios(sem, 'pedido.registrar')).toMatch(/inexistente/);
  });
});

describe('entrega confirmada (Q9) e T-09 venda', () => {
  it('faturamento = quantidade entregue × preço acordado, competência na data EFETIVA; baixa única; entrega parcial', async () => {
    const c = await cenarioProduto(m);
    const { p, item } = await pedidoAprovado(c.produto, 6);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, entrega(p.id, item, 2, { data_efetiva: '2027-01-15' })),
    );
    expect(await faturamento()).toBe(2 * PRECO);
    expect(
      (await um<{ competencia: string }>(m, `SELECT competencia FROM faturamento_fatos`))
        .competencia,
    ).toBe('2027-01-15');
    expect((await pedidoCriado(m)).estado).toBe('confirmado'); // parcial é derivada
    const det = await m.json<{ situacao_entrega: string }>('GET', `/api/pedidos/${p.id}`);
    expect(det.corpo.situacao_entrega).toBe('parcial');
    expect((await saldoLote(c.lote)).saldo_milesimos).toBe(8_000);
    await aprovarGrupo(m, await enviarEProcessar(m, entrega(p.id, item, 4)));
    expect((await pedidoCriado(m)).estado).toBe('entregue');
    expect(await faturamento()).toBe(6 * PRECO);
    expect(await m.contar('compromissos', `estado = 'concluido'`)).toBe(1);
    // Nada além do pedido: proposta bloqueada e trigger no banco.
    expect(await m.contar('entrega_itens')).toBe(2);
    expect(await m.contar('movimentos_estoque', `tipo LIKE 'saida_venda%'`)).toBe(2);
    await reconciliar();
  });

  it('entrega com data futura não é confirmada; entrega passada usa a data efetiva', async () => {
    const c = await cenarioProduto(m);
    const { p, item } = await pedidoAprovado(c.produto, 2);
    const fut = await enviarEProcessar(m, entrega(p.id, item, 1, { data_efetiva: '2027-01-16' }));
    expect(fut.propostas).toHaveLength(0);
    expect(fut.grupo.perguntas.join(' ')).toMatch(/futura/);
    expect(await faturamento()).toBe(0);
  });

  it('T-09: lote vencido, vencendo no dia ou sem validade NÃO é vendido; vira ocorrência sem baixa nem faturamento', async () => {
    const c = await cenarioProduto(m, 5, HOJE); // vence hoje: bloqueado hoje
    const { p, item } = await pedidoAprovado(c.produto, 2);
    const g = await enviarEProcessar(m, entrega(p.id, item, 2));
    expect(g.propostas.map((x) => x.action_type)).toEqual(['venda.ocorrencia_divergente']);
    await aprovarGrupo(m, g);
    expect(await m.contar('movimentos_estoque', `tipo LIKE 'saida_venda%'`)).toBe(0);
    expect(await faturamento()).toBe(0);
    expect(await m.contar('ocorrencias_entrega', `estado = 'pendente'`)).toBe(1);
    // Lote informado explicitamente também é recusado; a guarda do banco recusa o vencido.
    const g2 = await enviarEProcessar(
      m,
      entrega(p.id, item, 1, {
        data_efetiva: HOJE,
        itens: [
          { pedido_item_id: item, quantidade: 1, lotes: [{ lote_id: c.lote, quantidade: 1 }] },
        ],
      }),
    );
    expect(g2.propostas.map((x) => x.action_type)).toEqual(['venda.ocorrencia_divergente']);
    const semValidade = await produzir(m, c.receita, c.mistura, 3);
    const g3 = await enviarEProcessar(
      m,
      entrega(p.id, item, 1, {
        evidencia: 'Outra retirada fictícia',
        itens: [
          { pedido_item_id: item, quantidade: 1, lotes: [{ lote_id: semValidade, quantidade: 1 }] },
        ],
      }),
    );
    expect(g3.propostas.map((x) => x.action_type)).toEqual(['venda.ocorrencia_divergente']);
  });

  it('venda de balcão: pedido, compromisso, baixa e faturamento num único conjunto (FL-04)', async () => {
    const c = await cenarioProduto(m);
    const g = await enviarEProcessar(m, {
      tipo: 'venda_balcao',
      data_efetiva: HOJE,
      evidencia: 'Relato fictício: vendi 3 bolos',
      itens: [{ produto: 'Bolo de pote fictício', quantidade: 3 }],
    });
    expect(g.propostas.map((x) => x.action_type).sort()).toEqual([
      'estoque.baixa_venda',
      'parcela.registrar',
      'pedido.registrar',
      'venda.registrar',
    ]);
    await aprovarGrupo(m, g);
    const p = await pedidoCriado(m);
    expect(p).toMatchObject({ estado: 'entregue' });
    expect(await faturamento()).toBe(3 * PRECO);
    expect(
      (
        await um<{ valor_original_centavos: number }>(
          m,
          `SELECT valor_original_centavos FROM titulos`,
        )
      ).valor_original_centavos,
    ).toBe(3 * PRECO);
    expect((await saldoLote(c.lote)).saldo_milesimos).toBe(7_000);
    await reconciliar();
  });
});

describe('reservas de pedido: mesmo saldo reservado, concorrência e dupla baixa', () => {
  it('reserva de um pedido não é consumida por outro; reserva não é baixa', async () => {
    const c = await cenarioProduto(m, 5);
    const a = await pedidoAprovado(c.produto, 4, { reservar: true });
    expect(await saldoLote(c.lote)).toEqual({ saldo_milesimos: 5_000, reservado_milesimos: 4_000 });
    const b = await pedidoAprovado(c.produto, 2);
    // Pedido B só alcança o livre (1 un): entrega de 2 vira ocorrência; de 1 é confirmada.
    const g = await enviarEProcessar(m, entrega(b.p.id, b.item, 2));
    expect(g.propostas.map((x) => x.action_type)).toEqual(['venda.ocorrencia_divergente']);
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        entrega(b.p.id, b.item, 1, { evidencia: 'Retirada parcial fictícia' }),
      ),
    );
    expect(await saldoLote(c.lote)).toEqual({ saldo_milesimos: 4_000, reservado_milesimos: 4_000 });
    // Pedido A consome a própria reserva.
    await aprovarGrupo(m, await enviarEProcessar(m, entrega(a.p.id, a.item, 4)));
    expect(await saldoLote(c.lote)).toEqual({ saldo_milesimos: 0, reservado_milesimos: 0 });
    expect(await m.contar('reservas_pedido', `estado = 'consumida'`)).toBe(1);
    await reconciliar();
  });

  it('duas entregas concorrentes do mesmo pedido: só uma executa (sem dupla entrega nem dupla baixa)', async () => {
    const c = await cenarioProduto(m);
    const { p, item } = await pedidoAprovado(c.produto, 3);
    const a = await enviarEProcessar(m, entrega(p.id, item, 3));
    const b = await enviarEProcessar(
      m,
      entrega(p.id, item, 3, { evidencia: 'Mesmo relato reenviado (fictício)' }),
    );
    expect((await decidirLote(m, a)).status).toBe(200);
    expect((await decidirLote(m, b)).status).toBe(200);
    await m.cron(4);
    expect(await m.contar('entregas')).toBe(1);
    expect(await m.contar('movimentos_estoque', `tipo LIKE 'saida_venda%'`)).toBe(1);
    expect(await faturamento()).toBe(3 * PRECO);
    expect(
      await tenta(
        m,
        `INSERT INTO faturamento_fatos (id, empresa_id, tipo, sinal, pedido_id, entrega_item_id, competencia, valor_centavos, proposta_id, criado_em) SELECT 'f2', empresa_id, 'reconhecimento', 1, pedido_id, entrega_item_id, competencia, valor_centavos, proposta_id, 0 FROM faturamento_fatos`,
      ),
    ).toBe(false);
    await reconciliar();
  });

  it('cancelamento libera a reserva e reduz o compromisso; entregue e faturado são preservados', async () => {
    const c = await cenarioProduto(m);
    const { p, item } = await pedidoAprovado(c.produto, 5, { reservar: true });
    await aprovarGrupo(m, await enviarEProcessar(m, entrega(p.id, item, 2)));
    const g = await enviarEProcessar(m, {
      tipo: 'pedido_cancelamento',
      pedido_id: p.id,
      motivo: 'Cliente fictício desistiu do restante',
    });
    expect(g.propostas.map((x) => x.action_type).sort()).toEqual([
      'parcela.ajustar',
      'pedido.cancelar_saldo',
    ]);
    await aprovarGrupo(m, g);
    expect((await pedidoCriado(m)).estado).toBe('entregue');
    expect(await faturamento()).toBe(2 * PRECO);
    expect((await saldoLote(c.lote)).reservado_milesimos).toBe(0);
    const liquido = await um<{ v: number }>(
      m,
      `SELECT SUM(pa.valor_centavos) + (SELECT COALESCE(SUM(valor_centavos), 0) FROM parcela_ajustes) AS v FROM parcelas pa`,
    );
    expect(liquido.v).toBe(2 * PRECO);
    expect(await m.contar('parcelas')).toBe(1); // histórico preservado
    const de = await enviarEProcessar(m, {
      tipo: 'pedido_cancelamento',
      pedido_id: p.id,
      motivo: 'Tentativa de cancelar entregue',
    });
    expect(bloqueios(de, 'pedido.cancelar_saldo')).toMatch(/não há saldo|Nada a cancelar/);
    await reconciliar();
  });

  it('cancelamento total: pedido cancelado, compromisso cancelado, sem faturamento', async () => {
    const c = await cenarioProduto(m);
    const { p } = await pedidoAprovado(c.produto, 2);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'pedido_cancelamento',
        pedido_id: p.id,
        motivo: 'Pedido fictício cancelado',
      }),
    );
    expect((await pedidoCriado(m)).estado).toBe('cancelado');
    expect(await m.contar('compromissos', `estado = 'cancelado'`)).toBe(1);
    expect(await faturamento()).toBe(0);
  });
});

describe('devolução: fato compensatório, sem retorno ao estoque', () => {
  it('devolução comercial reduz faturamento e compromisso na data da devolução; estoque inalterado', async () => {
    const c = await cenarioProduto(m);
    const { p, item } = await pedidoAprovado(c.produto, 2);
    await aprovarGrupo(m, await enviarEProcessar(m, entrega(p.id, item, 2)));
    const ei = await um<{ id: string }>(m, `SELECT id FROM entrega_itens`);
    const saldo = await saldoLote(c.lote);
    const dev = {
      tipo: 'devolucao',
      entrega_item_id: ei.id,
      quantidade: 2,
      devolucao: 'fisica',
      destino_fisico: 'descarte_registrado',
      data_efetiva: HOJE,
      motivo: 'Produto fictício avariado',
      evidencia: 'Foto fictícia',
    };
    const acima = await enviarEProcessar(m, { ...dev, quantidade: 3 });
    expect(bloqueios(acima, 'pedido.devolucao')).toMatch(/acima/);
    await aprovarGrupo(m, await enviarEProcessar(m, dev));
    expect(await faturamento()).toBe(0);
    expect(
      (
        await um<{ competencia: string }>(
          m,
          `SELECT competencia FROM faturamento_fatos WHERE tipo = 'devolucao'`,
        )
      ).competencia,
    ).toBe(HOJE);
    expect(await saldoLote(c.lote)).toEqual(saldo);
    expect((await pedidoCriado(m)).estado).toBe('devolvido');
    expect(
      await tenta(
        m,
        `INSERT INTO devolucoes (id, empresa_id, entrega_item_id, pedido_id, quantidade, tipo, destino_fisico, data_efetiva, motivo, evidencia, proposta_id, criado_em) VALUES ('d2', 'emp-a', ?, ?, 1, 'fisica', 'retorna_ao_estoque', ?, 'x x x', 'y y y', 'p', 0)`,
        ei.id,
        p.id,
        HOJE,
      ),
    ).toBe(false);
  });
});

describe('B3: ocorrência de entrega divergente e regularização', () => {
  it('relato real sem estoque vira ocorrência única; regularização usa a data EFETIVA e vincula sem duplicar', async () => {
    const c = await cenarioProduto(m, 1);
    const { p, item } = await pedidoAprovado(c.produto, 3);
    const relato = entrega(p.id, item, 3, {
      data_efetiva: '2027-01-14',
      evidencia: 'Cliente fictício retirou 3 un',
    });
    const g = await enviarEProcessar(m, relato);
    expect(g.propostas.map((x) => x.action_type)).toEqual(['venda.ocorrencia_divergente']);
    await aprovarGrupo(m, g);
    const oc = await um<{
      id: string;
      valor_relatado_centavos: number;
      estado: string;
      data_efetiva: string;
    }>(m, `SELECT * FROM ocorrencias_entrega`);
    expect(oc).toMatchObject({
      valor_relatado_centavos: 3 * PRECO,
      estado: 'pendente',
      data_efetiva: '2027-01-14',
    });
    expect(await faturamento()).toBe(0);
    // Mesmo relato de novo: não duplica.
    expect(bloqueios(await enviarEProcessar(m, relato), 'venda.ocorrencia_divergente')).toMatch(
      /já registrada/,
    );
    // Regularização impossível: lote existente é de 1 un e foi fabricado DEPOIS da entrega → pendência mantida.
    const tentativa = await enviarEProcessar(m, {
      tipo: 'entrega',
      pedido_id: p.id,
      data_efetiva: HOJE,
      evidencia: 'Regularização fictícia',
      ocorrencia_id: oc.id,
    });
    expect(tentativa.propostas).toHaveLength(0);
    expect(tentativa.grupo.perguntas.join(' ')).toMatch(/continua PENDENTE/);
    // A proprietária registra a produção real (fabricada em 13/01) e regulariza.
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'producao_realizada',
        receita_id: c.receita,
        unidades_produzidas: 3,
        data_fabricacao: '2027-01-13',
        validade: '2027-01-20',
        conservacao_adequada: true,
        evidencia: 'Produção fictícia não registrada antes',
        consumos: [{ insumo_id: c.mistura, quantidade: '100', unidade: 'g' }],
      }),
    );
    const reg = await enviarEProcessar(m, {
      tipo: 'entrega',
      pedido_id: p.id,
      data_efetiva: HOJE,
      evidencia: 'Regularização com lote real (fictício)',
      ocorrencia_id: oc.id,
    });
    expect(reg.propostas.map((x) => x.action_type).sort()).toEqual([
      'estoque.baixa_venda',
      'venda.registrar',
    ]);
    await aprovarGrupo(m, reg);
    expect((await um<{ estado: string }>(m, `SELECT estado FROM ocorrencias_entrega`)).estado).toBe(
      'regularizada',
    );
    expect(
      (await um<{ data_efetiva: string; ocorrencia_id: string }>(m, `SELECT * FROM entregas`))
        .data_efetiva,
    ).toBe('2027-01-14');
    expect(
      (await um<{ competencia: string }>(m, `SELECT DISTINCT competencia FROM faturamento_fatos`))
        .competencia,
    ).toBe('2027-01-14');
    expect(await faturamento()).toBe(3 * PRECO);
    // Uma segunda regularização da mesma ocorrência é impossível.
    const dup = await enviarEProcessar(m, {
      tipo: 'entrega',
      pedido_id: p.id,
      data_efetiva: HOJE,
      evidencia: 'Duplicada',
      ocorrencia_id: oc.id,
    });
    expect(dup.propostas).toHaveLength(0);
    expect(
      await tenta(
        m,
        `UPDATE ocorrencias_entrega SET estado = 'pendente', entrega_id = NULL, versao = versao + 1`,
      ),
    ).toBe(false);
    expect(await tenta(m, `DELETE FROM ocorrencias_entrega`)).toBe(false);
    await reconciliar();
  });
});

describe('T-11, T-12 e T-13', () => {
  it('T-11: entrega proposta sobre versão antiga do pedido é recusada', async () => {
    const c = await cenarioProduto(m);
    const { p, item } = await pedidoAprovado(c.produto, 4);
    const a = await enviarEProcessar(m, entrega(p.id, item, 1));
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, entrega(p.id, item, 1, { evidencia: 'Outra retirada fictícia' })),
    );
    const r = await aprovarGrupo(m, a);
    expect(JSON.stringify(r.corpo)).toMatch(/OBSOLETA/);
    expect(await m.contar('entregas')).toBe(1);
  });

  it('T-12: falha no faturamento desfaz baixa e entrega; retomada conclui sem duplicar', async () => {
    const c = await cenarioProduto(m);
    const { p, item } = await pedidoAprovado(c.produto, 2);
    const g = await enviarEProcessar(m, entrega(p.id, item, 2));
    await m.db
      .prepare(
        `CREATE TRIGGER falha_fat BEFORE INSERT ON faturamento_fatos BEGIN SELECT RAISE(ABORT, 'FALHA_INJETADA'); END`,
      )
      .run();
    await aprovarGrupo(m, g);
    const e = prop(g, 'venda.registrar');
    expect((await estadoProposta(e.id)).estado_execucao).toBe('falhou');
    expect(await m.contar('entregas')).toBe(0);
    expect(await m.contar('movimentos_estoque', `tipo LIKE 'saida_venda%'`)).toBe(0);
    await m.db.prepare(`DROP TRIGGER falha_fat`).run();
    await m.json('POST', `/api/aprovacoes/propostas/${e.id}/execucao/retomar`);
    await m.cron(3);
    await m.json('POST', `/api/aprovacoes/propostas/${e.id}/execucao/retomar`);
    await m.cron(3);
    expect(await m.contar('entregas')).toBe(1);
    expect(await m.contar('movimentos_estoque', `tipo LIKE 'saida_venda%'`)).toBe(1);
    expect(await faturamento()).toBe(2 * PRECO);
    await reconciliar();
  });

  it('T-13: produção vê pedidos sem valores; atendimento vê valores; outra empresa não vê; sem permissão → 403', async () => {
    const c = await cenarioProduto(m);
    const { p, item } = await pedidoAprovado(c.produto, 2);
    await aprovarGrupo(m, await enviarEProcessar(m, entrega(p.id, item, 2)));
    const prod = await m.json('GET', `/api/pedidos/${p.id}`, 'dev-producao');
    expect(prod.status).toBe(200);
    expect(JSON.stringify(prod.corpo)).not.toMatch(/centavos|preco/);
    const at = await m.json('GET', `/api/pedidos/${p.id}`, 'dev-atendimento');
    expect(JSON.stringify(at.corpo)).toMatch(/preco_unitario_centavos/);
    expect(JSON.stringify(at.corpo)).not.toMatch(/titulo|parcela/);
    const ent = await um<{ id: string }>(m, `SELECT id FROM entregas`);
    expect(
      JSON.stringify((await m.json('GET', `/api/entregas/${ent.id}`, 'dev-producao')).corpo),
    ).not.toMatch(/centavos/);
    expect((await m.json('GET', `/api/pedidos/${p.id}`, 'dona-b')).status).toBe(404);
    expect((await m.json('GET', '/api/pedidos', 'dev-marketing')).status).toBe(403);
    expect(
      (
        await m.json('POST', '/api/entradas', 'dev-atendimento', {
          tipo: 'estruturada',
          conteudo: pedido(c.produto),
        })
      ).status,
    ).toBe(403);
    const b = await enviarEProcessar(m, entrega(p.id, item, 1), 'dona-b');
    expect(b.propostas).toHaveLength(0);
  });
});

describe('banco: paridade e imutabilidade da 0008', () => {
  it('transições do pedido: domínio × _transicoes_pedido', async () => {
    const r = await m.db
      .prepare(`SELECT de, para FROM _transicoes_pedido ORDER BY de, para`)
      .all<{ de: string; para: string }>();
    const dom = Object.entries(TRANSICOES_PEDIDO)
      .flatMap(([de, ps]) => ps.map((para) => ({ de, para })))
      .sort((a, b) => (a.de + a.para < b.de + b.para ? -1 : 1));
    expect(r.results).toEqual(dom);
    expect(
      await tenta(
        m,
        `INSERT INTO _transicoes_pedido (de, para) VALUES ('cancelado', 'confirmado')`,
      ),
    ).toBe(false);
  });

  it('pedido só muda por transição válida com versão +1; itens, entregas e fatos são imutáveis', async () => {
    const c = await cenarioProduto(m);
    const { p, item } = await pedidoAprovado(c.produto, 2);
    expect(
      await tenta(
        m,
        `UPDATE pedidos SET estado = 'encerrado', versao = versao + 1 WHERE id = ?`,
        p.id,
      ),
    ).toBe(false);
    expect(await tenta(m, `UPDATE pedidos SET estado = 'pronto' WHERE id = ?`, p.id)).toBe(false);
    expect(
      await tenta(
        m,
        `UPDATE pedidos SET estado = 'pronto', versao = versao + 1 WHERE id = ?`,
        p.id,
      ),
    ).toBe(true);
    expect(await tenta(m, `UPDATE pedido_itens SET quantidade = 9`)).toBe(false);
    expect(await tenta(m, `DELETE FROM pedidos`)).toBe(false);
    await aprovarGrupo(m, await enviarEProcessar(m, entrega(p.id, item, 2)));
    expect(await tenta(m, `UPDATE entrega_itens SET quantidade = 1`)).toBe(false);
    expect(await tenta(m, `UPDATE faturamento_fatos SET valor_centavos = 1`)).toBe(false);
    expect(
      await tenta(
        m,
        `INSERT INTO pedido_cancelamentos (id, empresa_id, pedido_item_id, quantidade, motivo, proposta_id, criado_em) VALUES ('c', 'emp-a', ?, 1, 'depois', 'p', 0)`,
        item,
      ),
    ).toBe(false);
  });
});
