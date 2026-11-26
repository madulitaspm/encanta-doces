import { arredondar, arredondarNumero, type PoliticaArredondamento } from './arredondamento';
import {
  comparar,
  dividir,
  fracao,
  multiplicar,
  somar,
  subtrair,
  ZERO,
  type Fracao,
} from './fracao';
import { falha, ok, type Resultado } from './valor';

/**
 * Fórmulas de p.10 (Guardião 1 — Precificação e Margem):
 *   contribuição = preço × (1 − taxa) − custo unitário − tarifa fixa
 *   margem       = contribuição / preço                     (sobre a venda)
 *   equilíbrio   = (custo + tarifa fixa) / (1 − taxa)
 *   preço p/ m   = (custo + tarifa fixa) / (1 − taxa − m), denominador > 0
 *   markup       = (preço − custo) / custo                  (sobre o custo)
 * Margem de contribuição não é lucro líquido.
 */
export interface ParametrosPreco {
  /** Custo unitário exato, em centavos (fração). */
  custoUnitario: Fracao;
  /** Taxa percentual de recebimento, em pontos-base (2% = 200). */
  taxaPercentualPb: number;
  /** Tarifa fixa por venda, em centavos. */
  tarifaFixaCentavos: number;
}

const PB = 10_000;
const pb = (v: number) => fracao(v, PB);

function validar(p: ParametrosPreco): void {
  if (
    !Number.isSafeInteger(p.taxaPercentualPb) ||
    p.taxaPercentualPb < 0 ||
    p.taxaPercentualPb >= PB
  )
    throw new RangeError('Taxa percentual fora do intervalo [0, 100%)');
  if (!Number.isSafeInteger(p.tarifaFixaCentavos) || p.tarifaFixaCentavos < 0)
    throw new RangeError('Tarifa fixa inválida');
  if (comparar(p.custoUnitario, ZERO) < 0) throw new RangeError('Custo negativo');
}

const custoMaisTarifa = (p: ParametrosPreco) =>
  somar(p.custoUnitario, fracao(p.tarifaFixaCentavos));

export function contribuicaoUnitaria(precoCentavos: number, p: ParametrosPreco): Fracao {
  validar(p);
  const liquido = multiplicar(fracao(precoCentavos), subtrair(fracao(1), pb(p.taxaPercentualPb)));
  return subtrair(liquido, custoMaisTarifa(p));
}

export function margemSobreVenda(
  precoCentavos: number,
  p: ParametrosPreco,
): Resultado<Fracao, 'PRECO_NAO_POSITIVO'> {
  if (precoCentavos <= 0) return falha('PRECO_NAO_POSITIVO');
  return ok(dividir(contribuicaoUnitaria(precoCentavos, p), fracao(precoCentavos)));
}

export function precoEquilibrio(p: ParametrosPreco): Fracao {
  validar(p);
  return dividir(custoMaisTarifa(p), subtrair(fracao(1), pb(p.taxaPercentualPb)));
}

export function precoParaMargem(
  p: ParametrosPreco,
  margemPb: number,
): Resultado<Fracao, 'MARGEM_IMPOSSIVEL'> {
  validar(p);
  const denominador = subtrair(subtrair(fracao(1), pb(p.taxaPercentualPb)), pb(margemPb));
  if (comparar(denominador, ZERO) <= 0)
    return falha('MARGEM_IMPOSSIVEL', 'taxa + margem devem ser menores que 100%');
  return ok(dividir(custoMaisTarifa(p), denominador));
}

export function markup(
  precoCentavos: number,
  custoUnitario: Fracao,
): Resultado<Fracao, 'CUSTO_NAO_POSITIVO'> {
  if (comparar(custoUnitario, ZERO) <= 0) return falha('CUSTO_NAO_POSITIVO');
  return ok(dividir(subtrair(fracao(precoCentavos), custoUnitario), custoUnitario));
}

export interface AvaliacaoPreco {
  precoCentavos: number;
  contribuicaoCentavos: number;
  margemPb: number;
  markupPb: number | null;
  equilibrioCentavos: number;
  abaixoDoEquilibrio: boolean;
}

/** Resumo arredondado para exibição; os valores exatos permanecem nas funções acima. */
export function avaliarPreco(
  precoCentavos: number,
  p: ParametrosPreco,
  politica: PoliticaArredondamento,
): Resultado<AvaliacaoPreco, 'PRECO_NAO_POSITIVO'> {
  const m = margemSobreVenda(precoCentavos, p);
  if (!m.ok) return m;
  const mk = markup(precoCentavos, p.custoUnitario);
  const eq = precoEquilibrio(p);
  return ok({
    precoCentavos,
    contribuicaoCentavos: arredondarNumero(
      contribuicaoUnitaria(precoCentavos, p),
      politica.monetario,
    ),
    margemPb: arredondarNumero(multiplicar(m.valor, fracao(PB)), politica.percentual),
    markupPb: mk.ok
      ? arredondarNumero(multiplicar(mk.valor, fracao(PB)), politica.percentual)
      : null,
    equilibrioCentavos: Number(arredondar(eq, politica.precoMinimo)),
    abaixoDoEquilibrio: comparar(fracao(precoCentavos), eq) < 0,
  });
}

export const CENARIOS_PADRAO_PB = [2_500, 3_500, 4_500] as const;

export interface Cenario {
  margemAlvoPb: number;
  /** Preço arredondado PARA CIMA, garantindo margem ≥ alvo. */
  precoCentavos: number | null;
  contribuicaoCentavos: number | null;
  motivo?: string;
}

/** Cenários de 25%, 35% e 45% ou margens escolhidas (p.10; p.53). */
export function cenariosDeMargem(
  p: ParametrosPreco,
  politica: PoliticaArredondamento,
  margensPb: readonly number[] = CENARIOS_PADRAO_PB,
): Cenario[] {
  return margensPb.map((margemAlvoPb) => {
    const r = precoParaMargem(p, margemAlvoPb);
    if (!r.ok)
      return { margemAlvoPb, precoCentavos: null, contribuicaoCentavos: null, motivo: r.erro };
    const preco = Number(arredondar(r.valor, politica.precoMinimo));
    return {
      margemAlvoPb,
      precoCentavos: preco,
      contribuicaoCentavos: arredondarNumero(contribuicaoUnitaria(preco, p), politica.monetario),
    };
  });
}

export interface SimulacaoPromocao {
  precoPromocionalCentavos: number;
  quantidade: number;
  contribuicaoTotalCentavos: number;
  abaixoDoEquilibrio: boolean;
  /** Perda estimada (positiva) quando abaixo do equilíbrio. */
  perdaEstimadaCentavos: number;
  /** Abaixo do equilíbrio exige decisão excepcional explícita (p.15; T-10). */
  exigeDecisaoExcepcional: boolean;
}

export function simularPromocao(
  precoPromocionalCentavos: number,
  quantidade: number,
  p: ParametrosPreco,
  politica: PoliticaArredondamento,
): SimulacaoPromocao {
  if (!Number.isSafeInteger(quantidade) || quantidade <= 0)
    throw new RangeError('Quantidade deve ser inteira positiva');
  const total = multiplicar(contribuicaoUnitaria(precoPromocionalCentavos, p), fracao(quantidade));
  const abaixo = comparar(fracao(precoPromocionalCentavos), precoEquilibrio(p)) < 0;
  const totalCent = arredondarNumero(total, politica.monetario);
  return {
    precoPromocionalCentavos,
    quantidade,
    contribuicaoTotalCentavos: totalCent,
    abaixoDoEquilibrio: abaixo,
    perdaEstimadaCentavos: totalCent < 0 ? -totalCent : 0,
    exigeDecisaoExcepcional: abaixo,
  };
}
