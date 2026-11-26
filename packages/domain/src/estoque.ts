import { falha, ok, type Resultado } from './valor';

/**
 * Estoque básico (V1 ampliada — Auditoria 002, B1; p.12, p.20, p.25).
 * O saldo é DERIVADO de movimentos com tipo e sinal explícitos. Nunca negativo (T-08).
 * Produção planejada não altera estoque (T-07): só existe movimento de produção REALIZADA.
 */
export type TipoMovimento =
  | 'entrada_compra'
  | 'entrada_producao'
  | 'consumo_producao'
  | 'reserva'
  | 'liberacao_reserva'
  | 'saida_venda'
  | 'saida_venda_reservada'
  | 'perda'
  | 'descarte'
  | 'ajuste_positivo'
  | 'ajuste_negativo';

export interface Movimento {
  tipo: TipoMovimento;
  quantidadeMilesimos: bigint;
  /** Obrigatória para ajustes e descartes (p.12; T-08: "ajuste com evidência"). */
  evidencia?: string;
  motivo?: string;
}

export interface Saldo {
  fisico: bigint;
  reservado: bigint;
}

export const disponivel = (s: Saldo): bigint => s.fisico - s.reservado;
export const SALDO_ZERO: Saldo = { fisico: 0n, reservado: 0n };

export type ErroEstoque =
  | 'QUANTIDADE_NAO_POSITIVA'
  | 'ESTOQUE_NEGATIVO'
  | 'DISPONIVEL_INSUFICIENTE'
  | 'RESERVA_INSUFICIENTE'
  | 'EVIDENCIA_OBRIGATORIA';

const EXIGE_EVIDENCIA: ReadonlySet<TipoMovimento> = new Set([
  'ajuste_positivo',
  'ajuste_negativo',
  'descarte',
]);

export function aplicarMovimento(s: Saldo, m: Movimento): Resultado<Saldo, ErroEstoque> {
  const q = m.quantidadeMilesimos;
  if (q <= 0n) return falha('QUANTIDADE_NAO_POSITIVA');
  if (EXIGE_EVIDENCIA.has(m.tipo) && !m.evidencia?.trim()) return falha('EVIDENCIA_OBRIGATORIA');
  const livre = disponivel(s);
  switch (m.tipo) {
    case 'entrada_compra':
    case 'entrada_producao':
    case 'ajuste_positivo':
      return ok({ fisico: s.fisico + q, reservado: s.reservado });
    case 'consumo_producao':
    case 'saida_venda':
    case 'perda':
    case 'descarte':
    case 'ajuste_negativo':
      if (q > livre) return falha(q > s.fisico ? 'ESTOQUE_NEGATIVO' : 'DISPONIVEL_INSUFICIENTE');
      return ok({ fisico: s.fisico - q, reservado: s.reservado });
    case 'reserva':
      if (q > livre) return falha('DISPONIVEL_INSUFICIENTE');
      return ok({ fisico: s.fisico, reservado: s.reservado + q });
    case 'liberacao_reserva':
      if (q > s.reservado) return falha('RESERVA_INSUFICIENTE');
      return ok({ fisico: s.fisico, reservado: s.reservado - q });
    case 'saida_venda_reservada':
      if (q > s.reservado) return falha('RESERVA_INSUFICIENTE');
      return ok({ fisico: s.fisico - q, reservado: s.reservado - q });
  }
}

/** Reconstrói o saldo a partir do histórico; o primeiro movimento inválido interrompe. */
export function saldoDeMovimentos(
  movimentos: readonly Movimento[],
  inicial: Saldo = SALDO_ZERO,
): Resultado<Saldo, ErroEstoque> {
  let s = inicial;
  for (const [i, m] of movimentos.entries()) {
    const r = aplicarMovimento(s, m);
    if (!r.ok) return falha(r.erro, `movimento ${i}`);
    s = r.valor;
  }
  return ok(s);
}

export interface ProducaoRealizada {
  /** Consumo efetivo de cada insumo/embalagem informado pela proprietária. */
  consumos: { itemId: string; quantidadeMilesimos: bigint }[];
  unidadesProduzidas: bigint;
  unidadesPrevistas: bigint;
}

/** Diferença de rendimento real × previsto, a ser exibida (p.20 passo 04). */
export function divergenciaRendimento(p: ProducaoRealizada): {
  diferenca: bigint;
  divergente: boolean;
} {
  const diferenca = p.unidadesProduzidas - p.unidadesPrevistas;
  return { diferenca, divergente: diferenca !== 0n };
}
