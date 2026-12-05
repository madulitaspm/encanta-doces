/**
 * Q7 (aprovada 02/12/2026) — integração: custo médio ponderado, parâmetros por Central,
 * custo histórico da venda, lucro estimado e alerta de aumento de custo. DADOS FICTÍCIOS.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import { cenarioProduto, tenta, um } from './apoio-02c';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

interface Medida {
  disponibilidade: string;
  centavos?: number | null;
  pb?: number | null;
  faltantes: string[];
}
interface Produto {
  nome: string;
  preco_venda_centavos: number;
  ponto_equilibrio: { disponivel: boolean; motivo?: string };
  custo_producao_medio: Medida;
  margem_contribuicao: Medida;
  lucro_estimado: Medida;
  margem_lucro_estimada_pb: Medida;
  custo_producao_reposicao_centavos: number | null;
  componentes_por_unidade_centavos: Record<string, number | null>;
}
/** Preços de reposição de mercado (R$ 40/kg de mistura; pote a R$ 1,50). */
async function precos() {
  for (const e of [
    { insumo: 'Mistura fictícia', preco_centavos: 4000, conteudo: '1', unidade: 'kg' },
    { insumo: 'Pote fictício', preco_centavos: 1500, conteudo: '10', unidade: 'un' },
  ])
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'preco_insumo',
        data_referencia: '2026-11-20',
        fornecedor: 'Fornecedor fictício',
        ...e,
      }),
    );
  await m.cron(3);
}

interface Resp {
  limite_alerta_pb: number;
  ranking_rentabilidade: {
    nao_e_lucro_liquido: boolean;
    ranking: { produto_id: string }[];
    sem_informacao: { produto_id: string; motivo: string }[];
  };
  produtos: Produto[];
  alertas_aumento_de_custo: { nome: string; variacao_pb: number }[];
}
const ler = async () =>
  (await m.json<Resp>('GET', '/api/precificacao/lucro?data=2027-01-15')).corpo;

describe('Q7 — lucro estimado', () => {
  it('sem parâmetros, o que falta fica indisponível (nunca zero)', async () => {
    await cenarioProduto(m);
    const r = await ler();
    const p = r.produtos[0]!;
    expect(p.preco_venda_centavos).toBe(1290);
    expect(p.margem_contribuicao.centavos ?? null).toBeNull();
    expect(p.margem_contribuicao.disponibilidade).toBe('indisponivel');
    expect(p.margem_contribuicao.faltantes.join(' ')).toMatch(/taxa|tarifa|imposto/);
    expect(p.lucro_estimado.centavos ?? null).toBeNull();
    expect(r.limite_alerta_pb).toBe(500);
    // D15: equilíbrio bloqueado sem parâmetros; ranking sem entregas não inventa lucro
    expect(p.ponto_equilibrio.disponivel).toBe(false);
    expect(p.ponto_equilibrio.motivo).toBeTruthy();
    expect(r.ranking_rentabilidade.nao_e_lucro_liquido).toBe(true);
    expect(r.ranking_rentabilidade.ranking).toEqual([]);
  });

  it('protegido: só quem tem financeiro:ler', async () => {
    await cenarioProduto(m);
    const r = await m.req('GET', '/api/precificacao/lucro', 'dev-producao');
    expect(r.status).toBe(403);
  });

  it('com parâmetros aprovados na Central: separa contribuição, lucro e margem', async () => {
    await cenarioProduto(m);
    await precos();
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'parametros',
        valor_hora_centavos: 1800,
        taxa_percentual_pb: 200,
        tarifa_fixa_centavos: 0,
        imposto_pb: 600,
        criterio_rateio: 'por_unidade', // compatibilidade com despesas antigas sem critério próprio
        unidades_mes: 600,
        horas_mes: 100,
        limite_alerta_pb: 700,
        despesas_fixas: [
          {
            id: 'aluguel',
            nome: 'Aluguel',
            valor_mensal_centavos: 60_000,
            criterio_rateio: 'por_unidade',
          },
          {
            id: 'energia',
            nome: 'Energia',
            valor_mensal_centavos: 30_000,
            criterio_rateio: 'por_hora',
          },
          {
            id: 'ajudante',
            nome: 'Ajudante',
            valor_mensal_centavos: 99_999,
            ja_contada_no_custo: true,
          },
        ],
      }),
    );
    await m.cron(3);
    const r = await ler();
    expect(r.limite_alerta_pb).toBe(700);
    const p = r.produtos[0]!;
    expect(p.custo_producao_medio.disponibilidade).not.toBe('indisponivel');
    const custo = p.custo_producao_medio.centavos!;
    const contrib = p.margem_contribuicao.centavos!;
    const lucro = p.lucro_estimado.centavos!;
    const c = p.componentes_por_unidade_centavos;
    expect(c.despesas_fixas_rateadas).toBe(115); // aluguel: 60.000 / 600 = 100; energia: 30.000 / 6.000 min × 3 min = 15; ajudante excluído
    // identidades (tolerância de arredondamento de 2 centavos)
    const taxas = Math.round((1290 * 200) / 10_000);
    const imp = Math.round((1290 * 600) / 10_000);
    expect(
      Math.abs(
        contrib - (1290 - c.ingredientes! - c.embalagens! - c.gas_energia_outros! - taxas - imp),
      ),
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs(lucro - (contrib - c.mao_de_obra! - c.despesas_fixas_rateadas!)),
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs(custo - (c.ingredientes! + c.embalagens! + c.mao_de_obra! + c.gas_energia_outros!)),
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs(p.margem_lucro_estimada_pb.pb! - Math.round((lucro * 10_000) / 1290)),
    ).toBeLessThanOrEqual(20);
  });

  it('custo médio ponderado: segunda compra mais cara eleva o custo pela média, não pela última', async () => {
    const x = await cenarioProduto(m);
    await precos();
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, { tipo: 'parametros', valor_hora_centavos: 1800 }),
    );
    await m.cron(3);
    const antes = (await ler()).produtos[0]!.componentes_por_unidade_centavos.ingredientes!;
    // Nova compra (mesmo insumo) a preço 50% maior; o lote anterior ainda tem saldo.
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'compra',
        fornecedor: 'Atacado Fictício',
        numero: '9901',
        serie: '1',
        data_compra: '2027-01-12',
        itens: [
          {
            insumo: 'Mistura fictícia',
            quantidade: '5',
            unidade: 'kg',
            preco_total_centavos: 7500,
            validade: '2027-03-01',
            conservacao_adequada: true,
          },
        ],
      }),
    );
    await m.cron(3);
    const r2 = await ler();
    const depois = r2.produtos[0]!.componentes_por_unidade_centavos.ingredientes!;
    expect(depois).toBeGreaterThan(antes);
    // estoque a R$ 10/kg (compras) contra reposição de R$ 40/kg: alerta de aumento de custo
    expect(r2.alertas_aumento_de_custo.map((a) => a.nome)).toContain('Mistura fictícia');
    expect(r2.produtos[0]!.custo_producao_reposicao_centavos).not.toBeNull();
    expect(x.mistura).toBeTruthy();
  });
});

describe('Q7 — histórico preservado', () => {
  it('a entrega grava o custo vigente e o registro é imutável', async () => {
    const x = await cenarioProduto(m);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'venda_balcao',
        data_efetiva: '2027-01-15',
        evidencia: 'Relato fictício',
        itens: [{ produto: 'Bolo de pote fictício', quantidade: 2 }],
      }),
    );
    await m.cron(3);
    const h = await um<{ n: number }>(m, `SELECT COUNT(*) AS n FROM custo_venda_historico`);
    expect(h.n).toBeGreaterThan(0);
    const reg = await um<{ produto_id: string; custo_unitario_exato: string | null }>(
      m,
      `SELECT produto_id, custo_unitario_exato FROM custo_venda_historico LIMIT 1`,
    );
    expect(reg.produto_id).toBe(x.produto);
    expect(await tenta(m, `UPDATE custo_venda_historico SET custo_unitario_exato = '1/1'`)).toBe(
      false,
    );
    expect(await tenta(m, `DELETE FROM custo_venda_historico`)).toBe(false);
    // Fixture de entrega anterior à migração, sem registro de custo histórico.
    await m.db.prepare('DROP TRIGGER custo_venda_historico_sem_delete').run();
    await m.db.prepare('DELETE FROM custo_venda_historico').run();
    const ranking = (await ler()).ranking_rentabilidade;
    expect(ranking.ranking).toEqual([]);
    expect(ranking.sem_informacao).toMatchObject([{ produto_id: x.produto }]);
  });
});
