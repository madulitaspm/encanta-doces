/**
 * Pedidos, entregas e faturamento gerencial (Fase 02C-1; p.21; Q9; B2; B3).
 * - Pedido e previsão NÃO são faturamento; o faturamento é reconhecido na ENTREGA CONFIRMADA,
 *   pela quantidade entregue × preço acordado, com competência na data local EFETIVA.
 * - Pagamento é fato independente (estado derivado): a entrega não prova recebimento e o
 *   recebimento não prova entrega.
 * - Cancelamento atinge só o saldo não entregue; devolução é fato compensatório e nunca
 *   devolve alimento ao estoque vendável.
 * As mesmas transições são impostas no D1 (migração 0008); um teste compara as fontes.
 */
export const ESTADOS_PEDIDO = [
  'rascunho',
  'confirmado',
  'em_producao',
  'pronto',
  'entregue',
  'encerrado',
  'cancelado',
  'devolvido',
] as const;
export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];

export const TRANSICOES_PEDIDO: Readonly<Record<EstadoPedido, readonly EstadoPedido[]>> = {
  rascunho: ['confirmado', 'cancelado'],
  confirmado: ['em_producao', 'pronto', 'entregue', 'cancelado'],
  em_producao: ['pronto', 'entregue', 'cancelado'],
  pronto: ['entregue', 'cancelado'],
  entregue: ['encerrado', 'devolvido'],
  devolvido: ['encerrado'],
  encerrado: [],
  cancelado: [],
};

export const podeTransitarPedido = (de: EstadoPedido, para: EstadoPedido): boolean =>
  de === para || TRANSICOES_PEDIDO[de].includes(para);

export interface QuantidadesItem {
  quantidade: number;
  entregue: number;
  cancelado: number;
  devolvido: number;
}

/** Saldo ainda entregável (nunca negativo). */
export const saldoAEntregar = (i: QuantidadesItem): number =>
  Math.max(0, i.quantidade - i.entregue - i.cancelado);

export type SituacaoEntrega = 'nao_entregue' | 'parcial' | 'entregue' | 'cancelado';

/** Situação DERIVADA dos fatos (entregas e cancelamentos), não um estado gravado. */
export function situacaoEntrega(itens: readonly QuantidadesItem[]): SituacaoEntrega {
  const total = itens.reduce((t, i) => t + i.quantidade, 0);
  const entregue = itens.reduce((t, i) => t + i.entregue, 0);
  const cancelado = itens.reduce((t, i) => t + i.cancelado, 0);
  if (entregue === 0) return cancelado >= total ? 'cancelado' : 'nao_entregue';
  return entregue + cancelado >= total ? 'entregue' : 'parcial';
}

/**
 * Estado do pedido depois de um fato (entrega, cancelamento ou devolução), mantendo os
 * estados literais de p.21. Entrega parcial não muda o estado (é derivada).
 */
export function estadoAposFatos(
  atual: EstadoPedido,
  itens: readonly QuantidadesItem[],
): EstadoPedido {
  if (atual === 'encerrado' || atual === 'cancelado') return atual;
  const s = situacaoEntrega(itens);
  const entregue = itens.reduce((t, i) => t + i.entregue, 0);
  const devolvido = itens.reduce((t, i) => t + i.devolvido, 0);
  if (s === 'cancelado') return 'cancelado';
  if (s === 'entregue') return entregue > 0 && devolvido >= entregue ? 'devolvido' : 'entregue';
  return atual;
}

/** Valor de faturamento de uma entrega (inteiro, centavos); limite seguro verificado. */
export function valorItem(quantidade: number, precoUnitarioCentavos: number): number {
  const v = quantidade * precoUnitarioCentavos;
  if (!Number.isSafeInteger(v) || v < 0) throw new RangeError('VALOR_FORA_DO_LIMITE');
  return v;
}

export type SituacaoPagamento = 'pendente' | 'parcial' | 'recebido' | 'estornado';

/**
 * Situação de pagamento DERIVADA (p.21): nunca inferida da entrega. `estornado` quando houve
 * recebimento e ele foi integralmente estornado. Excedente é sinalizado à parte.
 */
export function situacaoPagamento(p: {
  devidoCentavos: number;
  alocadoLiquidoCentavos: number;
  houveEstorno: boolean;
}): { situacao: SituacaoPagamento; excedenteCentavos: number } {
  const excedente = Math.max(0, p.alocadoLiquidoCentavos - p.devidoCentavos);
  if (p.alocadoLiquidoCentavos <= 0)
    return { situacao: p.houveEstorno ? 'estornado' : 'pendente', excedenteCentavos: 0 };
  if (p.alocadoLiquidoCentavos >= p.devidoCentavos)
    return { situacao: 'recebido', excedenteCentavos: excedente };
  return { situacao: 'parcial', excedenteCentavos: 0 };
}

/**
 * Redução de obrigação (cancelamento do saldo não entregue, devolução comercial): distribuída
 * da ÚLTIMA parcela para a primeira, sem deixar valor líquido negativo. Valores já recebidos
 * não são estornados: o que exceder o devido vira EXCEDENTE a decidir (crédito/reembolso).
 */
export function distribuirReducao(
  parcelas: readonly { id: string; liquidoCentavos: number }[],
  reducaoCentavos: number,
): { ajustes: { parcelaId: string; valorCentavos: number }[]; naoAplicado: number } {
  let resta = reducaoCentavos;
  const ajustes: { parcelaId: string; valorCentavos: number }[] = [];
  for (const p of [...parcelas].reverse()) {
    if (resta <= 0) break;
    const r = Math.min(resta, Math.max(0, p.liquidoCentavos));
    if (r > 0) ajustes.push({ parcelaId: p.id, valorCentavos: -r });
    resta -= r;
  }
  return { ajustes, naoAplicado: resta };
}

/** Parcelamento padrão do compromisso a receber: uma parcela no vencimento informado. */
export function parcelasValidas(
  parcelas: readonly { vencimento: string; valorCentavos: number }[],
  totalCentavos: number,
): boolean {
  return (
    parcelas.length > 0 &&
    parcelas.every((p) => Number.isSafeInteger(p.valorCentavos) && p.valorCentavos > 0) &&
    parcelas.reduce((t, p) => t + p.valorCentavos, 0) === totalCentavos
  );
}
