import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  aprovarGrupo,
  criarMundo,
  enviarEProcessar,
  receitaFicticia,
  type Mundo,
} from './apoio-02a';

/** Histórico de preços de insumo: só a proprietária; Produção continua calculando a ficha. */
let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

describe('GET /api/memoria/insumos/:id', () => {
  it('a proprietária vê o histórico; Produção, Atendimento e Marketing não recebem a chave', async () => {
    await aprovarGrupo(m, await enviarEProcessar(m, receitaFicticia()));
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'preco_insumo',
        insumo: 'Mistura fictícia',
        preco_centavos: 1000,
        conteudo: '1000',
        unidade: 'g',
        data_referencia: '2027-01-10',
        novo_confirmado: true,
      }),
    );
    const id = (await m.db
      .prepare(`SELECT id FROM insumos WHERE nome = 'Mistura fictícia'`)
      .first<{ id: string }>())!.id;
    const dona = (await (
      await m.req('GET', `/api/memoria/insumos/${id}`, 'dona')
    ).json()) as Record<string, unknown[]>;
    expect(dona['historico_precos']).toHaveLength(1);
    const prod = await m.req('GET', `/api/memoria/insumos/${id}`, 'dev-producao');
    const texto = await prod.text();
    expect(prod.status).toBe(200);
    expect(texto).not.toContain('historico_precos');
    expect(texto).not.toContain('preco_centavos');
    expect(JSON.parse(texto)).toMatchObject({ insumo: { id }, aliases: expect.any(Array) });
    for (const u of ['dev-atendimento', 'dev-marketing'])
      expect(
        (await (await m.req('GET', `/api/memoria/insumos/${id}`, u)).text()).includes(
          'preco_centavos',
        ),
      ).toBe(false);
  });
});
