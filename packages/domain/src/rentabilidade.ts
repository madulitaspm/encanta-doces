import { comparar, dividir, fracao, multiplicar, subtrair, ZERO, type Fracao } from './fracao';
import { arredondarNumero, type PoliticaArredondamento } from './arredondamento';
import type { Valor } from './valor';

/**
 * Rentabilidade por produto e ranking. Lucro bruto = receita − custo (custo histórico
 * preservado na venda). Produto com receita ou custo desconhecido NÃO entra no ranking:
 * vai para "sem informação", nunca com lucro zero. Estes números NÃO são lucro líquido.
 */
export interface EntradaRentabilidade {
  produtoId: string;
  receitaCentavos: Valor<number>;
  custoCentavos: Valor<number>;
}

export interface LinhaRentabilidade {
  produtoId: string;
  receitaCentavos: number;
  custoCentavos: number;
  lucroBrutoCentavos: number;
  /** Margem bruta sobre a receita, em pontos-base; null quando a receita é zero. */
  margemBrutaPb: number | null;
  contemEstimativa: boolean;
}

export interface RankingRentabilidade {
  ranking: LinhaRentabilidade[];
  semInformacao: { produtoId: string; motivo: string }[];
}

export function rankearRentabilidade(
  itens: readonly EntradaRentabilidade[],
  politica: PoliticaArredondamento,
): RankingRentabilidade {
  const ranking: (LinhaRentabilidade & { margem: Fracao | null })[] = [];
  const semInformacao: { produtoId: string; motivo: string }[] = [];
  for (const i of itens) {
    const faltas: string[] = [];
    if (!i.receitaCentavos.conhecido)
      faltas.push(`receita: ${i.receitaCentavos.motivo || 'não informada'}`);
    if (!i.custoCentavos.conhecido)
      faltas.push(`custo: ${i.custoCentavos.motivo || 'não informado'}`);
    if (!i.receitaCentavos.conhecido || !i.custoCentavos.conhecido) {
      semInformacao.push({ produtoId: i.produtoId, motivo: faltas.join('; ') });
      continue;
    }
    const r = i.receitaCentavos.valor;
    const c = i.custoCentavos.valor;
    const lucro = r - c;
    const margem = r > 0 ? dividir(fracao(lucro), fracao(r)) : null;
    ranking.push({
      produtoId: i.produtoId,
      receitaCentavos: r,
      custoCentavos: c,
      lucroBrutoCentavos: lucro,
      margemBrutaPb: margem
        ? arredondarNumero(multiplicar(margem, fracao(10_000)), politica.percentual)
        : null,
      contemEstimativa:
        i.receitaCentavos.qualidade === 'estimado' || i.custoCentavos.qualidade === 'estimado',
      margem,
    });
  }
  ranking.sort((a, b) => {
    if (b.lucroBrutoCentavos !== a.lucroBrutoCentavos)
      return b.lucroBrutoCentavos - a.lucroBrutoCentavos;
    return a.produtoId < b.produtoId ? -1 : 1;
  });
  return { ranking: ranking.map(({ margem: _m, ...l }) => l), semInformacao };
}

/** Variação percentual entre dois custos conhecidos, em pontos-base (null se base ≤ 0). */
export function variacaoCustoPb(
  anterior: Fracao,
  atual: Fracao,
  politica: PoliticaArredondamento,
): number | null {
  if (comparar(anterior, ZERO) <= 0) return null;
  return arredondarNumero(
    multiplicar(dividir(subtrair(atual, anterior), anterior), fracao(10_000)),
    politica.percentual,
  );
}
