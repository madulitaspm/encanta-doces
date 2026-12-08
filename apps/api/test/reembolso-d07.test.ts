/** D07 — reembolso: sem duplicidade, mesmo com duas propostas pendentes. DADOS FICTÍCIOS. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import { bloqueios, cenarioProduto, HOJE, pedido, pedidoCriado, PRECO, um } from './apoio-02c';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const mov = (tipo: string, conta: string, valor: number, extra: Record<string, unknown> = {}) => ({
  tipo,
  conta_id: conta,
  data: HOJE,
  valor_centavos: valor,
  evidencia: 'Comprovante fictício',
  ...extra,
});

async function cenario() {
  const x = await cenarioProduto(m);
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'conta_financeira',
      nome: 'Conta D07',
      tipo_conta: 'conta_pagamento',
    }),
  );
  const c = (
    await um<{ id: string }>(m, `SELECT id FROM contas_financeiras WHERE nome = ?`, 'Conta D07')
  ).id;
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
  return { c, p };
}

describe('D07 — reembolso sem duplicidade', () => {
  it('segundo reembolso do mesmo excedente é bloqueado após o primeiro aprovado', async () => {
    const { c, p } = await cenario();
    await aprovarGrupo(
      m,
      await enviarEProcessar(
        m,
        mov('reembolso', c, PRECO, { pedido_id: p.id, motivo: 'Primeiro reembolso' }),
      ),
    );
    const outro = await enviarEProcessar(
      m,
      mov('reembolso', c, 2 * PRECO, { pedido_id: p.id, motivo: 'Repetido indevido' }),
    );
    expect(bloqueios(outro, 'lancamento.reembolso')).toMatch(/excedente/);
    expect(await m.contar('movimentos_financeiros', `tipo = 'reembolso'`)).toBe(1);
  });

  it('duas propostas pendentes do mesmo excedente: só uma pode ser aprovada', async () => {
    const { c, p } = await cenario();
    const a = await enviarEProcessar(
      m,
      mov('reembolso', c, 2 * PRECO, {
        pedido_id: p.id,
        motivo: 'Proposta A',
        identificador: 'A-FICT',
      }),
    );
    const b = await enviarEProcessar(
      m,
      mov('reembolso', c, 2 * PRECO, {
        pedido_id: p.id,
        motivo: 'Proposta B',
        identificador: 'B-FICT',
      }),
    );
    await aprovarGrupo(m, a);
    await aprovarGrupo(m, b).catch(() => undefined);
    expect(await m.contar('movimentos_financeiros', `tipo = 'reembolso'`)).toBe(1);
    expect(await m.contar('reembolsos_pedido')).toBe(1);
  });
});
