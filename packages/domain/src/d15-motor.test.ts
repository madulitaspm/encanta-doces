import { describe, expect, it } from 'vitest';
import { fracao, comparar } from './fracao';
import { conhecido, desconhecido } from './valor';
import { POLITICA_PROVISORIA as P } from './arredondamento';
import { propagarCustos, receitasAfetadas, type NoReceita } from './subreceitas';
import { pontoDeEquilibrio, margemDeSeguranca } from './equilibrio';
import { rankearRentabilidade, variacaoCustoPb } from './rentabilidade';

const no = (
  id: string,
  custo: number | null,
  rend: number,
  usos: NoReceita['usos'] = [],
): NoReceita => ({
  id,
  custoProprioLote: custo === null ? desconhecido('sem preço') : conhecido(fracao(custo)),
  rendimento: conhecido(rend),
  usos,
});

describe('D15 — receitas compostas', () => {
  it('propaga custo da sub-receita proporcionalmente ao rendimento', () => {
    const r = propagarCustos([
      no('creme', 1000, 10),
      no('bolo', 500, 5, [{ receitaId: 'creme', unidades: fracao(4) }]),
    ]);
    const bolo = r.get('bolo')!;
    expect(bolo.conhecido && bolo.valor.totalLote).toEqual(fracao(900));
    expect(bolo.conhecido && bolo.valor.unitario).toEqual(fracao(180));
  });
  it('custo desconhecido da sub-receita propaga e nunca vira zero', () => {
    const r = propagarCustos([
      no('creme', null, 10),
      no('bolo', 500, 5, [{ receitaId: 'creme', unidades: fracao(1) }]),
    ]);
    expect(r.get('bolo')!.conhecido).toBe(false);
  });
  it('ciclo é indisponível, não zero', () => {
    const r = propagarCustos([
      no('a', 1, 1, [{ receitaId: 'b', unidades: fracao(1) }]),
      no('b', 1, 1, [{ receitaId: 'a', unidades: fracao(1) }]),
    ]);
    expect(r.get('a')!.conhecido).toBe(false);
  });
  it('rendimento inválido torna indisponível', () => {
    const r = propagarCustos([no('x', 100, 0)]);
    expect(r.get('x')!.conhecido).toBe(false);
  });
  it('reprocessamento: receitas afetadas transitivamente', () => {
    const nos = [
      no('creme', 1, 1),
      no('bolo', 1, 1, [{ receitaId: 'creme', unidades: fracao(1) }]),
      no('festa', 1, 1, [{ receitaId: 'bolo', unidades: fracao(1) }]),
      no('outra', 1, 1),
    ];
    expect(receitasAfetadas(nos, ['creme'])).toEqual(['bolo', 'creme', 'festa']);
  });
});

describe('D15 — ponto de equilíbrio', () => {
  const parametros = { custoUnitario: fracao(400), taxaPercentualPb: 0, tarifaFixaCentavos: 0 };
  it('arredonda unidades para cima', () => {
    const r = pontoDeEquilibrio({
      precoCentavos: 1000,
      parametros,
      despesasFixasMensaisCentavos: conhecido(1000),
    });
    expect(r.ok && r.valor.conhecido && r.valor.valor.unidades).toBe(2); // 1000/600 = 1,67
    expect(r.ok && r.valor.conhecido && r.valor.valor.faturamentoCentavos).toBe(2000);
  });
  it('despesa fixa não configurada → indisponível', () => {
    const r = pontoDeEquilibrio({
      precoCentavos: 1000,
      parametros,
      despesasFixasMensaisCentavos: desconhecido('Não configurado'),
    });
    expect(r.ok && r.valor.conhecido).toBe(false);
  });
  it('preço que não cobre custo → erro explícito', () => {
    const r = pontoDeEquilibrio({
      precoCentavos: 400,
      parametros,
      despesasFixasMensaisCentavos: conhecido(1),
    });
    expect(r.ok).toBe(false);
  });
  it('margem de segurança', () => {
    expect(margemDeSeguranca(100, 80)).toBe(2000);
    expect(margemDeSeguranca(0, 80)).toBeNull();
  });
});

describe('D15 — rentabilidade', () => {
  it('ordena por lucro bruto e separa o que não tem informação', () => {
    const r = rankearRentabilidade(
      [
        { produtoId: 'a', receitaCentavos: conhecido(1000), custoCentavos: conhecido(400) },
        { produtoId: 'b', receitaCentavos: conhecido(2000), custoCentavos: conhecido(500) },
        {
          produtoId: 'c',
          receitaCentavos: conhecido(900),
          custoCentavos: desconhecido('sem custo'),
        },
      ],
      P,
    );
    expect(r.ranking.map((l) => l.produtoId)).toEqual(['b', 'a']);
    expect(r.ranking[0]!.margemBrutaPb).toBe(7500);
    expect(r.semInformacao).toEqual([{ produtoId: 'c', motivo: 'custo: sem custo' }]);
  });
  it('variação de custo; base zero é nula', () => {
    expect(variacaoCustoPb(fracao(100), fracao(110), P)).toBe(1000);
    expect(comparar(fracao(1), fracao(1))).toBe(0);
    expect(variacaoCustoPb(fracao(0), fracao(5), P)).toBeNull();
  });
});

describe('D15 — equilíbrio por mix', () => {
  const produtos = [
    { produtoId: 'a', precoCentavos: 1000, contribuicaoUnitaria: fracao(600), peso: 3 },
    { produtoId: 'b', precoCentavos: 2000, contribuicaoUnitaria: fracao(1000), peso: 1 },
  ];
  it('divide as despesas fixas uma única vez entre todos os produtos', async () => {
    const { equilibrioPorMix } = await import('./equilibrio');
    // contribuição média = (3×600 + 1×1000)/4 = 700 → 14.000 / 700 = 20 unidades; 15 de A e 5 de B
    const r = equilibrioPorMix(conhecido(14_000), produtos);
    expect(r.ok && r.valor.conhecido && r.valor.valor.unidadesTotais).toBe(20);
    expect(r.ok && r.valor.conhecido && r.valor.valor.porProduto.map((p) => p.unidades)).toEqual([
      15, 5,
    ]);
    expect(r.ok && r.valor.conhecido && r.valor.valor.faturamentoCentavos).toBe(
      15 * 1000 + 5 * 2000,
    );
  });
  it('mix vazio, peso inválido, contribuição ≤ 0 e despesa não configurada', async () => {
    const { equilibrioPorMix } = await import('./equilibrio');
    expect(equilibrioPorMix(conhecido(1), [])).toMatchObject({ ok: false, erro: 'MIX_VAZIO' });
    expect(equilibrioPorMix(conhecido(1), [{ ...produtos[0]!, peso: 0 }])).toMatchObject({
      erro: 'PESO_INVALIDO',
    });
    expect(
      equilibrioPorMix(conhecido(1), [{ ...produtos[0]!, contribuicaoUnitaria: fracao(-1) }]),
    ).toMatchObject({
      erro: 'SEM_CONTRIBUICAO',
    });
    const r = equilibrioPorMix(desconhecido('Não configurado'), produtos);
    expect(r.ok && r.valor.conhecido).toBe(false);
  });
});
