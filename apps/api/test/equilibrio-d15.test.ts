/**
 * D15.2/D15.3 — ponto de equilíbrio empresarial por mix e filtros do ranking. DADOS FICTÍCIOS.
 * Invariante: mix de um único produto == equilíbrio hipotético desse produto.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import { cenarioProduto } from './apoio-02c';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

async function precosEParametros(completo: boolean) {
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
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'parametros',
      valor_hora_centavos: 1800,
      ...(completo
        ? {
            taxa_percentual_pb: 200,
            tarifa_fixa_centavos: 0,
            imposto_pb: 600,
            unidades_mes: 600,
            horas_mes: 100,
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
          }
        : {}),
    }),
  );
  await m.cron(3);
}

interface Mix {
  disponivel: boolean;
  tipo: string;
  hipotetico: boolean;
  motivos?: string[];
  unidades_totais?: number;
  faturamento_centavos?: number;
  por_produto?: { produto_id: string; unidades: number }[];
}
const mix = (corpo: unknown) =>
  m.json<Mix>('POST', '/api/simulacoes/equilibrio-mix', 'dona', corpo);

describe('D15.2 — equilíbrio empresarial por mix', () => {
  it('sem parâmetros: indisponível e explica o que falta (nunca zero)', async () => {
    const c = await cenarioProduto(m);
    await precosEParametros(false);
    const r = await mix({ origem: 'cenario', itens: [{ produto_id: c.produto, peso: 1 }] });
    expect(r.status).toBe(200);
    expect(r.corpo.disponivel).toBe(false);
    expect(r.corpo.tipo).toBe('empresarial_por_mix');
    expect(r.corpo.motivos!.join(' ')).toMatch(/configurad/i);
  });

  it('histórico sem entregas: indisponível ("sem composição"), nunca inventa proporções', async () => {
    await cenarioProduto(m);
    await precosEParametros(true);
    const r = await mix({ origem: 'historico' });
    expect(r.corpo.disponivel).toBe(false);
    expect(r.corpo.motivos!.join(' ')).toMatch(/sem composição/);
  });

  it('com parâmetros: mix de um produto == equilíbrio hipotético do produto; despesa já contada fora', async () => {
    const c = await cenarioProduto(m);
    await precosEParametros(true);
    const r = await mix({ origem: 'cenario', itens: [{ produto_id: c.produto, peso: 5 }] });
    expect(r.corpo.disponivel).toBe(true);
    expect(r.corpo.hipotetico).toBe(false);
    const l = await m.json<{
      produtos: { ponto_equilibrio: { unidades: number; hipotetico_so_este_produto: boolean } }[];
    }>('GET', '/api/precificacao/lucro', 'dona');
    const hip = l.corpo.produtos[0]!.ponto_equilibrio;
    expect(hip.hipotetico_so_este_produto).toBe(true);
    expect(r.corpo.unidades_totais).toBe(hip.unidades);
    expect(r.corpo.por_produto![0]!.unidades).toBe(hip.unidades);
  });

  it('entrada inválida e permissão', async () => {
    expect((await mix({ origem: 'cenario', itens: [] })).status).toBe(400);
    expect((await mix({ origem: 'cenario', itens: [{ produto_id: 'x', peso: 0 }] })).status).toBe(
      400,
    );
    const sem = await m.json('POST', '/api/simulacoes/equilibrio-mix', 'dev-producao', {
      origem: 'historico',
    });
    expect(sem.status).toBe(403);
  });

  it('filtro de período do ranking: data inválida e intervalo invertido são recusados', async () => {
    expect((await m.req('GET', '/api/precificacao/lucro?inicio=01-02-2027', 'dona')).status).toBe(
      400,
    );
    expect(
      (await m.req('GET', '/api/precificacao/lucro?inicio=2027-02-01&fim=2027-01-01', 'dona'))
        .status,
    ).toBe(400);
    const ok = await m.json<{ ranking_rentabilidade: { periodo: { inicio: string | null } } }>(
      'GET',
      '/api/precificacao/lucro?inicio=2027-01-01&fim=2027-01-31',
      'dona',
    );
    expect(ok.corpo.ranking_rentabilidade.periodo.inicio).toBe('2027-01-01');
  });
});
