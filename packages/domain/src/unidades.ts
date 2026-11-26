import { decimal, dividir, fracao, multiplicar, type Fracao } from './fracao';
import { falha, ok, type Resultado, type Valor } from './valor';

/**
 * Unidades-base (p.10): g, mL e un. Quantidades são guardadas em MILÉSIMOS da unidade-base
 * (inteiros). Massa ↔ volume só com densidade validada.
 */
export type Dimensao = 'massa' | 'volume' | 'unidade';
export type Unidade = 'kg' | 'g' | 'mg' | 'L' | 'mL' | 'un' | 'dz';

const TABELA: Record<Unidade, { dimensao: Dimensao; milesimos: bigint }> = {
  kg: { dimensao: 'massa', milesimos: 1_000_000n },
  g: { dimensao: 'massa', milesimos: 1_000n },
  mg: { dimensao: 'massa', milesimos: 1n },
  L: { dimensao: 'volume', milesimos: 1_000_000n },
  mL: { dimensao: 'volume', milesimos: 1_000n },
  un: { dimensao: 'unidade', milesimos: 1_000n },
  dz: { dimensao: 'unidade', milesimos: 12_000n },
};

export const UNIDADE_BASE: Record<Dimensao, 'g' | 'mL' | 'un'> = {
  massa: 'g',
  volume: 'mL',
  unidade: 'un',
};

export interface Quantidade {
  readonly dimensao: Dimensao;
  /** Milésimos da unidade-base (mg, µL·1000 = mL/1000, milésimo de unidade). */
  readonly milesimos: bigint;
}

export type ErroUnidade =
  | 'UNIDADE_DESCONHECIDA'
  | 'NUMERO_INVALIDO'
  | 'QUANTIDADE_NAO_POSITIVA'
  | 'PRECISAO_EXCEDIDA'
  | 'DIMENSOES_INCOMPATIVEIS'
  | 'DENSIDADE_NAO_VALIDADA';

export function ehUnidade(u: string): u is Unidade {
  return Object.prototype.hasOwnProperty.call(TABELA, u);
}

/** Converte "1,5" kg em Quantidade (1 500 000 milésimos de g). Exige valor positivo e exato. */
export function paraBase(valor: string, unidade: string): Resultado<Quantidade, ErroUnidade> {
  if (!ehUnidade(unidade)) return falha('UNIDADE_DESCONHECIDA', unidade);
  let f: Fracao;
  try {
    f = decimal(valor);
  } catch {
    return falha('NUMERO_INVALIDO', valor);
  }
  if (f.n <= 0n) return falha('QUANTIDADE_NAO_POSITIVA', valor);
  const { dimensao, milesimos } = TABELA[unidade];
  const total = multiplicar(f, fracao(milesimos));
  if (total.d !== 1n) return falha('PRECISAO_EXCEDIDA', `${valor} ${unidade}`);
  return ok({ dimensao, milesimos: total.n });
}

/** Garante que duas quantidades estão na mesma dimensão, sem conversão implícita. */
export function mesmaDimensao(a: Quantidade, b: Quantidade): boolean {
  return a.dimensao === b.dimensao;
}

/**
 * Converte massa ↔ volume usando densidade em g/mL. Densidade estimada ou ausente bloqueia
 * a conversão (p.10: "não converter massa em volume sem densidade validada").
 */
export function converterComDensidade(
  q: Quantidade,
  destino: 'massa' | 'volume',
  densidadeGPorMl: Valor<Fracao>,
): Resultado<Fracao, ErroUnidade> {
  if (q.dimensao === destino) return ok(fracao(q.milesimos));
  if (q.dimensao === 'unidade') return falha('DIMENSOES_INCOMPATIVEIS', 'unidade');
  if (!densidadeGPorMl.conhecido || densidadeGPorMl.qualidade !== 'confirmado')
    return falha('DENSIDADE_NAO_VALIDADA');
  const d = densidadeGPorMl.valor;
  if (d.n <= 0n) return falha('DENSIDADE_NAO_VALIDADA', 'densidade não positiva');
  const m = fracao(q.milesimos);
  return ok(destino === 'massa' ? multiplicar(m, d) : dividir(m, d));
}
