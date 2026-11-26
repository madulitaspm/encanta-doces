import type { Fracao } from './fracao';

/**
 * Modos de arredondamento. A política definitiva está PENDENTE de decisão da proprietária
 * (Q8). Os cálculos guardam o valor exato e só arredondam na saída.
 */
export type ModoArredondamento = 'meio_para_cima' | 'meio_par' | 'para_cima' | 'para_baixo';

export interface PoliticaArredondamento {
  /** Valores monetários exibidos/gravados (centavos). */
  monetario: ModoArredondamento;
  /** Preço de equilíbrio e preço sugerido: nunca abaixo do exato (p.10: "arredondado para cima"). */
  precoMinimo: 'para_cima';
  /** Percentuais em pontos-base. */
  percentual: ModoArredondamento;
  /** Quantidades em milésimos da unidade-base. */
  quantidade: ModoArredondamento;
  /** Marcação explícita: política ainda não aprovada. */
  provisoria: boolean;
}

export const POLITICA_PROVISORIA: PoliticaArredondamento = {
  monetario: 'meio_para_cima',
  precoMinimo: 'para_cima',
  percentual: 'meio_para_cima',
  quantidade: 'meio_para_cima',
  provisoria: true,
};

/** Arredonda uma fração para inteiro conforme o modo. */
export function arredondar(f: Fracao, modo: ModoArredondamento): bigint {
  const { n, d } = f;
  const q = n / d; // trunca em direção a zero
  const r = n % d;
  if (r === 0n) return q;
  const negativo = n < 0n;
  const piso = negativo ? q - 1n : q;
  const teto = piso + 1n;
  switch (modo) {
    case 'para_cima':
      return teto;
    case 'para_baixo':
      return piso;
    case 'meio_para_cima':
    case 'meio_par': {
      const dobroResto = 2n * (n - piso * d); // distância ao piso, ×2, em unidades de 1/d
      if (dobroResto < d) return piso;
      if (dobroResto > d) return teto;
      if (modo === 'meio_par') return piso % 2n === 0n ? piso : teto;
      return negativo ? piso : teto; // meio: afasta de zero
    }
  }
}

export const arredondarNumero = (f: Fracao, modo: ModoArredondamento): number =>
  Number(arredondar(f, modo));
