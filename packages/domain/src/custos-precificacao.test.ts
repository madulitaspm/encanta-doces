/**
 * Exemplo de p.55 (Anexo C) e fórmulas de p.10. Dados FICTÍCIOS, como no Documento Mestre.
 */
import { describe, expect, it } from 'vitest';
import { POLITICA_PROVISORIA } from './arredondamento';
import { calcularCustoReceita, type EntradaCustoReceita, type PrecoInsumo } from './custos';
import { fracao } from './fracao';
import {
  avaliarPreco,
  cenariosDeMargem,
  contribuicaoUnitaria,
  margemSobreVenda,
  markup,
  precoEquilibrio,
  precoParaMargem,
  simularPromocao,
} from './precificacao';
import { conhecido, desconhecido, type Valor } from './valor';

const P = POLITICA_PROVISORIA;
const precoIngredientes: PrecoInsumo = {
  insumoId: 'ingredientes-ficticios',
  precoCentavos: 4000,
  conteudoMilesimos: 1_000_000n,
  dimensao: 'massa',
  qualidade: 'confirmado',
  data: '2026-11-20',
};

function entradaExemplo(sobrescrever: Partial<EntradaCustoReceita> = {}): EntradaCustoReceita {
  return {
    itens: [
      { insumoId: 'ingredientes-ficticios', dimensao: 'massa', quantidadeMilesimos: 1_000_000n },
    ],
    precos: new Map<string, Valor<PrecoInsumo>>([
      ['ingredientes-ficticios', conhecido(precoIngredientes)],
    ]),
    rendimentoUnidades: conhecido(10),
    perdaIngredientesPb: conhecido(500),
    embalagemPorUnidadeCentavos: conhecido(150),
    energiaPorReceitaCentavos: conhecido(300),
    maoDeObra: conhecido({ minutos: 30, valorHoraCentavos: 2000 }),
    ...sobrescrever,
  };
}

describe('custo de receita (p.55)', () => {
  it('ingredientes 4,00 + perdas 0,20 + embalagem 1,50 + energia 0,30 + tempo 1,00 = 7,00 por pote', () => {
    const c = calcularCustoReceita(entradaExemplo(), P);
    expect(c.status).toBe('conhecido');
    if (c.status !== 'conhecido') return;
    expect(c.totalCentavos).toBe(7000);
    expect(c.unitarioCentavos).toBe(700);
    expect(c.unitario).toEqual(fracao(700));
    expect(c.componentes.perdas).toEqual(fracao(200));
    expect(c.componentes.maoDeObra).toEqual(fracao(1000));
    expect(c.contemEstimativa).toBe(false);
  });

  it('custo ausente torna o custo DESCONHECIDO, nunca zero (T-02)', () => {
    const c = calcularCustoReceita(
      entradaExemplo({
        embalagemPorUnidadeCentavos: desconhecido('não informado'),
        maoDeObra: desconhecido('valor da hora pendente'),
      }),
      P,
    );
    expect(c).toEqual({
      status: 'desconhecido',
      faltantes: ['custo de embalagem', 'tempo e valor da hora'],
      inconsistencias: [],
    });
  });

  it('insumo sem preço, receita sem itens e rendimento desconhecido aparecem como faltantes', () => {
    const semPreco = calcularCustoReceita(entradaExemplo({ precos: new Map() }), P);
    expect(semPreco).toMatchObject({
      status: 'desconhecido',
      faltantes: ['custo do insumo ingredientes-ficticios'],
    });
    const semItens = calcularCustoReceita(entradaExemplo({ itens: [] }), P);
    expect(semItens).toMatchObject({ faltantes: ['itens da receita'] });
    const semRend = calcularCustoReceita(
      entradaExemplo({ rendimentoUnidades: desconhecido('a confirmar') }),
      P,
    );
    expect(semRend).toMatchObject({ faltantes: ['rendimento'] });
  });

  it('valor estimado é sinalizado', () => {
    const c = calcularCustoReceita(
      entradaExemplo({ energiaPorReceitaCentavos: conhecido(300, 'estimado') }),
      P,
    );
    expect(c).toMatchObject({ status: 'conhecido', contemEstimativa: true });
  });

  it('zero confirmado é diferente de desconhecido; outros custos somam', () => {
    const c = calcularCustoReceita(
      entradaExemplo({
        embalagemPorUnidadeCentavos: conhecido(0),
        outrosPorReceitaCentavos: conhecido(100),
      }),
      P,
    );
    expect(c).toMatchObject({ status: 'conhecido', totalCentavos: 5600 });
  });

  it('inconsistências: unidade incompatível, quantidades e rendimento inválidos, perda fora do intervalo', () => {
    const incompat = calcularCustoReceita(
      entradaExemplo({
        itens: [
          { insumoId: 'ingredientes-ficticios', dimensao: 'volume', quantidadeMilesimos: 1n },
        ],
      }),
      P,
    );
    expect(incompat).toMatchObject({
      status: 'desconhecido',
      inconsistencias: ['unidade incompatível no insumo ingredientes-ficticios'],
    });
    const qtd = calcularCustoReceita(
      entradaExemplo({
        itens: [{ insumoId: 'ingredientes-ficticios', dimensao: 'massa', quantidadeMilesimos: 0n }],
      }),
      P,
    );
    expect(qtd).toMatchObject({ status: 'desconhecido' });
    expect(
      calcularCustoReceita(entradaExemplo({ rendimentoUnidades: conhecido(0) }), P),
    ).toMatchObject({
      inconsistencias: ['rendimento deve ser inteiro positivo'],
    });
    expect(
      calcularCustoReceita(entradaExemplo({ perdaIngredientesPb: conhecido(10_000) }), P),
    ).toMatchObject({
      inconsistencias: ['perda fora do intervalo'],
    });
  });
});

describe('precificação (p.10)', () => {
  const p = { custoUnitario: fracao(700), taxaPercentualPb: 200, tarifaFixaCentavos: 0 };

  it('custo 7,00, taxa 2%, preço 12,90 → contribuição 5,64 e margem 43,7%', () => {
    expect(contribuicaoUnitaria(1290, p)).toEqual(fracao(5642, 10)); // 564,2 centavos exatos
    const a = avaliarPreco(1290, p, P);
    expect(a).toEqual({
      ok: true,
      valor: {
        precoCentavos: 1290,
        contribuicaoCentavos: 564,
        margemPb: 4374,
        markupPb: 8429,
        equilibrioCentavos: 715,
        abaixoDoEquilibrio: false,
      },
    });
  });

  it('preço de equilíbrio ≈ 7,15 arredondado para cima', () => {
    expect(precoEquilibrio(p)).toEqual(fracao(7_000_000, 9_800)); // 714,28… centavos
    expect(avaliarPreco(714, p, P)).toMatchObject({
      valor: { abaixoDoEquilibrio: true, equilibrioCentavos: 715 },
    });
  });

  it('tabela de p.55: R$ 10,00 → 2,80 (28%); R$ 10,30 → 3,09 (30,0%)', () => {
    expect(avaliarPreco(1000, p, P)).toMatchObject({
      valor: { contribuicaoCentavos: 280, margemPb: 2800 },
    });
    expect(avaliarPreco(1030, p, P)).toMatchObject({
      valor: { contribuicaoCentavos: 309, margemPb: 3004 },
    });
  });

  it('margem (sobre venda) ≠ markup (sobre custo): 10,30 tem markup ≈ 47%', () => {
    expect(avaliarPreco(1030, p, P)).toMatchObject({ valor: { markupPb: 4714 } });
    expect(markup(1030, fracao(0))).toMatchObject({ ok: false, erro: 'CUSTO_NAO_POSITIVO' });
  });

  it('cenários 25/35/45% garantem margem ≥ alvo', () => {
    const c = cenariosDeMargem(p, P);
    expect(c.map((x) => x.margemAlvoPb)).toEqual([2500, 3500, 4500]);
    for (const x of c) {
      const m = margemSobreVenda(x.precoCentavos!, p);
      expect(m.ok && Number(m.valor.n * 10_000n) / Number(m.valor.d)).toBeGreaterThanOrEqual(
        x.margemAlvoPb,
      );
    }
    expect(c[0]).toMatchObject({ precoCentavos: 959 }); // 700 / 0,73 = 958,9 → 959
  });

  it('margem impossível (taxa + margem ≥ 100%) é rejeitada', () => {
    expect(precoParaMargem(p, 9_800)).toMatchObject({ ok: false, erro: 'MARGEM_IMPOSSIVEL' });
    expect(cenariosDeMargem(p, P, [9_900])[0]).toMatchObject({
      precoCentavos: null,
      motivo: 'MARGEM_IMPOSSIVEL',
    });
  });

  it('tarifa fixa entra no equilíbrio', () => {
    const comTarifa = { ...p, tarifaFixaCentavos: 49 };
    expect(precoEquilibrio(comTarifa)).toEqual(fracao(749 * 10_000, 9_800));
  });

  it('valida parâmetros', () => {
    expect(() => precoEquilibrio({ ...p, taxaPercentualPb: 10_000 })).toThrow();
    expect(() => precoEquilibrio({ ...p, tarifaFixaCentavos: -1 })).toThrow();
    expect(() => precoEquilibrio({ ...p, custoUnitario: fracao(-1) })).toThrow();
    expect(margemSobreVenda(0, p)).toMatchObject({ ok: false });
    expect(avaliarPreco(0, p, P)).toMatchObject({ ok: false });
  });

  it('promoção abaixo do equilíbrio exibe perda e exige decisão excepcional (T-10)', () => {
    const s = simularPromocao(650, 10, p, P);
    expect(s).toMatchObject({
      abaixoDoEquilibrio: true,
      exigeDecisaoExcepcional: true,
      perdaEstimadaCentavos: 630,
    });
    const ok = simularPromocao(1190, 10, p, P);
    expect(ok).toMatchObject({
      abaixoDoEquilibrio: false,
      exigeDecisaoExcepcional: false,
      perdaEstimadaCentavos: 0,
    });
    expect(() => simularPromocao(1190, 0, p, P)).toThrow();
  });
});
