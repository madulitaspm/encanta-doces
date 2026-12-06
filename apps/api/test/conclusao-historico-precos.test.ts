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
  it('variação compara preços por quantidade somente dentro do fornecedor da compra', async () => {
    await aprovarGrupo(m, await enviarEProcessar(m, receitaFicticia()));
    for (const [n, fornecedor, quantidade, valor] of [
      ['1', 'Fornecedor A fictício', '2', 2000],
      ['2', 'Fornecedor B fictício', '2', 9900],
      ['3', 'Fornecedor A fictício', '1', 1200],
    ] as const) {
      await aprovarGrupo(
        m,
        await enviarEProcessar(m, {
          tipo: 'compra',
          fornecedor,
          novo_fornecedor_confirmado: true,
          numero: n,
          serie: '1',
          data_compra: `2027-01-1${n}`,
          itens: [
            {
              insumo: 'Mistura fictícia',
              quantidade,
              unidade: 'kg',
              preco_total_centavos: valor,
              validade: '2027-03-01',
              conservacao_adequada: true,
            },
          ],
        }),
      );
    }
    const id = (await m.db
      .prepare("SELECT id FROM insumos WHERE nome = 'Mistura fictícia'")
      .first<{ id: string }>())!.id;
    const { corpo } = await m.json<{ historico_precos: unknown[] }>(
      'GET',
      `/api/memoria/insumos/${id}`,
    );
    expect(corpo.historico_precos).toMatchObject([
      {
        fornecedor_nome: 'Fornecedor A fictício',
        variacao_pb: 2000,
        preco_unitario_milicentavos: expect.any(Number),
      },
      { fornecedor_nome: 'Fornecedor B fictício', variacao_pb: null },
      { fornecedor_nome: 'Fornecedor A fictício', variacao_pb: null },
    ]);
  });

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
