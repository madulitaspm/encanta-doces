import { arredondar, type PoliticaArredondamento } from './arredondamento';
import { dividir, fracao, multiplicar, subtrair, type Fracao } from './fracao';
import type { ItemReceita } from './custos';

/**
 * Calculadora de rendimento (p.6; REQUIREMENTS.md): unidades desejadas → insumos,
 * indicando arredondamentos e, opcionalmente, receitas inteiras.
 */
export interface ItemEscalado extends ItemReceita {
  quantidadeExata: Fracao;
  arredondado: boolean;
  diferencaMilesimos: Fracao;
}

export interface PlanoRendimento {
  unidadesDesejadas: number;
  unidadesProduzidas: number;
  receitasInteiras: number | null;
  fator: Fracao;
  itens: ItemEscalado[];
  sobraUnidades: number;
}

export function calcularRendimento(
  itens: ItemReceita[],
  rendimentoReceita: number,
  unidadesDesejadas: number,
  politica: PoliticaArredondamento,
  opcoes: { somenteReceitasInteiras?: boolean } = {},
): PlanoRendimento {
  for (const [nome, v] of [
    ['rendimento', rendimentoReceita],
    ['unidades desejadas', unidadesDesejadas],
  ] as const) {
    if (!Number.isSafeInteger(v) || v <= 0)
      throw new RangeError(`${nome} deve ser inteiro positivo`);
  }
  let receitasInteiras: number | null = null;
  let unidadesProduzidas = unidadesDesejadas;
  let fator = fracao(unidadesDesejadas, rendimentoReceita);
  if (opcoes.somenteReceitasInteiras) {
    receitasInteiras = Math.ceil(unidadesDesejadas / rendimentoReceita);
    unidadesProduzidas = receitasInteiras * rendimentoReceita;
    fator = fracao(receitasInteiras);
  }
  const escalados = itens.map((item) => {
    const exata = multiplicar(fracao(item.quantidadeMilesimos), fator);
    const final = arredondar(exata, politica.quantidade);
    return {
      ...item,
      quantidadeMilesimos: final,
      quantidadeExata: exata,
      arredondado: exata.d !== 1n,
      diferencaMilesimos: subtrair(fracao(final), exata),
    };
  });
  return {
    unidadesDesejadas,
    unidadesProduzidas,
    receitasInteiras,
    fator: dividir(fator, fracao(1)),
    itens: escalados,
    sobraUnidades: unidadesProduzidas - unidadesDesejadas,
  };
}
