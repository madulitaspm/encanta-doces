import { describe, expect, it } from 'vitest';
import { POLITICA_PROVISORIA } from './arredondamento';
import { fracao } from './fracao';
import {
  calcularLucroUnitario,
  custoDeReposicao,
  custoMedioPonderado,
  precisaRevisarPreco,
  ratearDespesasFixas,
  ratearDespesasFixasPorDespesa,
  variacaoReposicaoPb,
  type EntradaLucro,
} from './lucro';
import { conhecido, desconhecido } from './valor';

const c = (n: number) => conhecido(fracao(n));
// Bolo de pote a R$ 12,00: ingredientes 4,40; embalagem 0,60; mão de obra 6,00 (20 min a R$ 18/h)
const base = (): EntradaLucro => ({
  precoCentavos: 1200,
  ingredientes: c(440),
  embalagens: c(60),
  maoDeObra: c(600),
  outrosDiretos: c(0),
  taxaPercentualPb: conhecido(0),
  tarifaFixaCentavos: conhecido(0),
  impostoPercentualPb: conhecido(0),
  despesasFixasPorUnidade: c(200),
});

describe('custo médio ponderado e reposição', () => {
  it('pondera pela quantidade restante', () => {
    const r = custoMedioPonderado([
      { quantidade: 3000n, custoUnitario: fracao(4) },
      { quantidade: 1000n, custoUnitario: fracao(8) },
    ]);
    expect(r).toMatchObject({ conhecido: true });
    expect(r.conhecido && r.valor).toEqual(fracao(5));
  });
  it('sem saldo é desconhecido, nunca zero', () => {
    expect(custoMedioPonderado([{ quantidade: 0n, custoUnitario: fracao(4) }]).conhecido).toBe(
      false,
    );
    expect(custoMedioPonderado([]).conhecido).toBe(false);
  });
  it('reposição é a compra mais recente; variação e revisão de preço', () => {
    const rep = custoDeReposicao([
      { data: '2026-11-01', custoUnitario: fracao(400) },
      { data: '2026-12-01', custoUnitario: fracao(500) },
    ]);
    const medio = conhecido(fracao(440));
    expect(variacaoReposicaoPb(medio, rep)).toBe(1364);
    expect(precisaRevisarPreco(medio, rep)).toBe(true);
    expect(precisaRevisarPreco(medio, conhecido(fracao(450)))).toBe(false);
    expect(variacaoReposicaoPb(medio, desconhecido('x'))).toBeNull();
    expect(custoDeReposicao([]).conhecido).toBe(false);
  });
});

describe('rateio de despesas fixas', () => {
  const despesas = [
    { id: 'aluguel', valorMensalCentavos: 80_000 },
    { id: 'luz', valorMensalCentavos: 40_000 },
    { id: 'ajudante', valorMensalCentavos: 50_000, jaContadaNoCusto: true },
  ];
  it('por unidade; exclui o que já está no custo (sem dupla contagem)', () => {
    const r = ratearDespesasFixas(despesas, { tipo: 'por_unidade', unidadesNoMes: conhecido(600) });
    expect(r.totalMensalCentavos).toBe(120_000);
    expect(r.excluidasPorDuplicidade).toEqual(['ajudante']);
    expect(r.porUnidade).toMatchObject({ conhecido: true, valor: fracao(200) });
  });
  it('por hora e por percentual da receita', () => {
    const h = ratearDespesasFixas(despesas, {
      tipo: 'por_hora',
      horasProdutivasNoMes: conhecido(100),
      minutosDoProduto: 20,
    });
    expect(h.porUnidade).toMatchObject({ conhecido: true, valor: fracao(400) });
    const p = ratearDespesasFixas(
      despesas,
      { tipo: 'percentual_receita', receitaDoMesCentavos: conhecido(720_000) },
      1200,
    );
    expect(p.porUnidade).toMatchObject({ conhecido: true, valor: fracao(200) });
  });
  it('base desconhecida ou zero → indisponível', () => {
    expect(
      ratearDespesasFixas(despesas, {
        tipo: 'por_unidade',
        unidadesNoMes: desconhecido('sem dado'),
      }).porUnidade.conhecido,
    ).toBe(false);
    expect(
      ratearDespesasFixas(despesas, { tipo: 'por_unidade', unidadesNoMes: conhecido(0) }).porUnidade
        .conhecido,
    ).toBe(false);
  });

  it('aplica um único critério diferente a cada despesa e soma sem duplicidade', () => {
    const r = ratearDespesasFixasPorDespesa(
      [
        { id: 'aluguel', valorMensalCentavos: 60_000, criterioRateio: 'por_unidade' },
        { id: 'energia', valorMensalCentavos: 30_000, criterioRateio: 'por_hora' },
        { id: 'marketing', valorMensalCentavos: 20_000, criterioRateio: 'percentual_receita' },
        { id: 'mao-de-obra', valorMensalCentavos: 70_000, jaContadaNoCusto: true },
      ],
      {
        unidadesNoMes: conhecido(600),
        horasProdutivasNoMes: conhecido(100),
        receitaDoMesCentavos: conhecido(500_000),
        minutosDoProduto: 20,
        precoUnitarioCentavos: 1000,
      },
    );
    expect(r.totalMensalCentavos).toBe(110_000);
    expect(r.excluidasPorDuplicidade).toEqual(['mao-de-obra']);
    expect(
      r.itens.map((i) =>
        i.porUnidade === null ? null : i.porUnidade.conhecido ? i.porUnidade.valor : null,
      ),
    ).toEqual([fracao(100), fracao(100), fracao(40), null]);
    expect(r.porUnidade).toMatchObject({ conhecido: true, valor: fracao(240) });
  });

  it('não presume critério nem redistribui despesa sem base', () => {
    const r = ratearDespesasFixasPorDespesa(
      [
        { id: 'sem-criterio', valorMensalCentavos: 1000 },
        { id: 'sem-base', valorMensalCentavos: 2000, criterioRateio: 'por_hora' },
      ],
      {
        unidadesNoMes: conhecido(100),
        horasProdutivasNoMes: desconhecido('horas não informadas'),
        receitaDoMesCentavos: conhecido(100_000),
        minutosDoProduto: 10,
        precoUnitarioCentavos: 1000,
      },
    );
    expect(r.porUnidade.conhecido).toBe(false);
    expect(r.itens[0]?.porUnidade?.conhecido).toBe(false);
    expect(r.itens[1]?.porUnidade?.conhecido).toBe(false);
  });
  it('valor inválido é recusado', () => {
    expect(() =>
      ratearDespesasFixas([{ id: 'x', valorMensalCentavos: -1 }], {
        tipo: 'por_unidade',
        unidadesNoMes: conhecido(1),
      }),
    ).toThrow(RangeError);
  });
});

describe('resultado unitário (Q7)', () => {
  it('separa custo de produção, contribuição, lucro e markup', () => {
    const r = calcularLucroUnitario(base(), POLITICA_PROVISORIA);
    expect(r.custoProducao.centavos).toBe(1100); // 4,40 + 0,60 + 6,00
    expect(r.margemContribuicao.centavos).toBe(700); // 12 − 4,40 − 0,60
    expect(r.margemContribuicaoPb.pb).toBe(5833);
    expect(r.lucroEstimado.centavos).toBe(-100); // 7,00 − 6,00 − 2,00
    expect(r.margemLucroEstimadaPb.pb).toBe(-833);
    expect(r.markupPb.pb).toBe(909); // (12−11)/11
    expect(r.lucroEstimado.disponibilidade).toBe('completo');
  });
  it('taxa, tarifa e imposto reduzem contribuição e lucro', () => {
    const r = calcularLucroUnitario(
      {
        ...base(),
        taxaPercentualPb: conhecido(200),
        tarifaFixaCentavos: conhecido(30),
        impostoPercentualPb: conhecido(600),
      },
      POLITICA_PROVISORIA,
    );
    // 1200 − 440 − 60 − 24 − 30 − 72 = 574
    expect(r.margemContribuicao.centavos).toBe(574);
  });
  it('parâmetro desconhecido não vira zero: resultado indisponível com a lista do que falta', () => {
    const r = calcularLucroUnitario(
      {
        ...base(),
        maoDeObra: desconhecido('hora não configurada'),
        impostoPercentualPb: desconhecido('regime não definido'),
      },
      POLITICA_PROVISORIA,
    );
    expect(r.custoProducao).toMatchObject({
      disponibilidade: 'indisponivel',
      centavos: null,
      faltantes: ['mão de obra'],
    });
    expect(r.margemContribuicao).toMatchObject({
      disponibilidade: 'indisponivel',
      faltantes: ['imposto'],
    });
    expect(r.lucroEstimado.faltantes).toEqual(expect.arrayContaining(['mão de obra', 'imposto']));
    expect(r.markupPb.pb).toBeNull();
  });
  it('despesas fixas desconhecidas deixam só o lucro indisponível', () => {
    const r = calcularLucroUnitario(
      { ...base(), despesasFixasPorUnidade: desconhecido('sem critério') },
      POLITICA_PROVISORIA,
    );
    expect(r.margemContribuicao.centavos).toBe(700);
    expect(r.lucroEstimado.disponibilidade).toBe('indisponivel');
    expect(r.margemLucroEstimadaPb.pb).toBeNull();
  });
  it('estimativa contamina o resultado como "estimado"', () => {
    const r = calcularLucroUnitario(
      { ...base(), ingredientes: conhecido(fracao(440), 'estimado') },
      POLITICA_PROVISORIA,
    );
    expect(r.margemContribuicao.disponibilidade).toBe('estimado');
  });
  it('preço inválido é recusado', () => {
    expect(() =>
      calcularLucroUnitario({ ...base(), precoCentavos: 0 }, POLITICA_PROVISORIA),
    ).toThrow(RangeError);
  });
});
