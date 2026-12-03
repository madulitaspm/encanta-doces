/** Rastreio de lote (insumo → produção → lote de produto → entrega). DADOS FICTÍCIOS; D1 local. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import { cenarioProduto, HOJE, pedido, pedidoCriado, itemDoPedido, um } from './apoio-02c';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

type Rastreio = {
  producoes: { id: string; lote_produto_id: string | null }[];
  lotes_de_produto: string[];
  entregas: { entrega_id: string; quantidade: number; pedido_id: string | null }[];
  pedidos_ocultos: boolean;
};

describe('rastreio de lote', () => {
  it('liga o lote de insumo à produção, ao lote de produto e à entrega', async () => {
    const c = await cenarioProduto(m, 10);
    await aprovarGrupo(m, await enviarEProcessar(m, pedido(c.produto, 3)));
    const p = await pedidoCriado(m);
    const item = await itemDoPedido(m, p.id);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'entrega',
        pedido_id: p.id,
        data_efetiva: HOJE,
        evidencia: 'Retirada fictícia',
        itens: [{ pedido_item_id: item.id, quantidade: 3 }],
      }),
    );
    const loteInsumo = (
      await um<{ id: string }>(
        m,
        `SELECT lote_id AS id FROM producao_consumos WHERE insumo_id = ? LIMIT 1`,
        c.mistura,
      )
    ).id;
    const r = (await m.json<Rastreio>('GET', `/api/estoque/lotes/${loteInsumo}/rastreio`)).corpo;
    expect(r.producoes).toHaveLength(1);
    expect(r.lotes_de_produto).toEqual([c.lote]);
    expect(r.entregas).toHaveLength(1);
    expect(r.entregas[0]).toMatchObject({ quantidade: 3, pedido_id: p.id });
    expect(r.pedidos_ocultos).toBe(false);
    // o próprio lote de produto também é rastreável
    const rp = (await m.json<Rastreio>('GET', `/api/estoque/lotes/${c.lote}/rastreio`)).corpo;
    expect(rp.entregas).toHaveLength(1);
  });

  it('lote sem uso não inventa vínculo; inexistente é 404; sem estoque:ler é 403', async () => {
    const c = await cenarioProduto(m, 10);
    const r = (await m.json<Rastreio>('GET', `/api/estoque/lotes/${c.lote}/rastreio`)).corpo;
    expect(r.entregas).toHaveLength(0);
    expect((await m.req('GET', '/api/estoque/lotes/nao-existe/rastreio')).status).toBe(404);
    expect(
      (await m.req('GET', `/api/estoque/lotes/${c.lote}/rastreio`, 'dev-marketing')).status,
    ).toBe(403);
  });
});
