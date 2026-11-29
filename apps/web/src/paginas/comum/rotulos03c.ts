/** Rótulos legíveis dos estados e tipos do servidor; o que não é conhecido aparece como veio. */
const humanizar = (v: string) => v.replace(/_/g, ' ');
const com = (mapa: Readonly<Record<string, string>>) => (v: string | null | undefined) =>
  v === null || v === undefined ? '' : (mapa[v] ?? humanizar(v));

export const rotuloEstadoPedido = com({
  rascunho: 'Rascunho',
  confirmado: 'Confirmado',
  em_producao: 'Em produção',
  pronto: 'Pronto',
  entregue: 'Entregue',
  encerrado: 'Encerrado',
  cancelado: 'Cancelado',
  devolvido: 'Devolvido',
});
export const rotuloSituacaoEntrega = com({
  nenhuma: 'Nada entregue',
  parcial: 'Entrega parcial',
  total: 'Entregue por completo',
  completa: 'Entregue por completo',
});
export const rotuloSituacaoPagamento = com({
  nenhum: 'Sem pagamento',
  parcial: 'Pago em parte',
  total: 'Pago por completo',
  pago: 'Pago por completo',
  excedente: 'Pago a mais',
  estornado: 'Com estorno',
});
export const rotuloModalidade = com({ retirada: 'Retirada', entrega: 'Entrega' });
export const rotuloOrigemPedido = com({ pedido: 'Pedido', balcao: 'Venda de balcão' });
export const rotuloTipoConta = com({
  conta_bancaria: 'Conta bancária',
  conta_pagamento: 'Conta de pagamento',
  caixa: 'Caixa',
  carteira: 'Carteira',
});
export const rotuloTipoMovimento = com({
  recebimento: 'Recebimento',
  pagamento: 'Pagamento',
  aporte: 'Aporte',
  retirada: 'Retirada',
  transferencia: 'Transferência',
  estorno: 'Estorno',
  despesa: 'Despesa',
});
export const rotuloNaturezaTitulo = com({ receber: 'A receber', pagar: 'A pagar' });
export const rotuloEstadoTitulo = com({
  aberto: 'Aberto',
  quitado: 'Quitado',
  cancelado: 'Cancelado',
  renegociado: 'Renegociado',
});
export const rotuloEstadoProducao = com({
  planejada: 'Planejada',
  realizada: 'Realizada',
  cancelada: 'Cancelada',
});
export const rotuloEstadoLote = com({
  disponivel: 'Disponível',
  bloqueado: 'Bloqueado',
  esgotado: 'Esgotado',
  vencido: 'Vencido',
  descartado: 'Descartado',
});
export const rotuloOrigemLote = com({
  compra: 'Compra',
  producao: 'Produção',
  contagem: 'Contagem',
});
export const rotuloTipoMovimentoEstoque = com({
  entrada_compra: 'Entrada de compra',
  entrada_producao: 'Entrada de produção',
  ajuste_positivo: 'Ajuste para mais',
  estorno_entrada: 'Estorno de entrada',
  consumo_producao: 'Consumo em produção',
  consumo_producao_reservado: 'Consumo em produção (reservado)',
  saida_venda: 'Saída por venda',
  saida_venda_reservada: 'Saída por venda (reservada)',
  perda: 'Perda',
  descarte: 'Descarte',
  ajuste_negativo: 'Ajuste para menos',
  estorno_saida: 'Estorno de saída',
  reserva: 'Reserva',
  liberacao_reserva: 'Liberação de reserva',
});
export const rotuloQualidade = com({
  confirmado: 'Confirmado',
  estimado: 'Estimado',
  desconhecido: 'Desconhecido',
  a_confirmar: 'A confirmar',
  provisorio: 'Provisório',
});
export const rotuloValidade = com({
  confirmada: 'Validade confirmada',
  informada: 'Validade informada',
  desconhecida: 'Validade desconhecida',
  a_confirmar: 'Validade a confirmar',
});
export const rotuloFicha = com({
  completa: 'Completa',
  incompleta: 'Incompleta',
  provisoria: 'Provisória',
  inconsistente: 'Inconsistente',
});

/** Identificador curto (8 primeiros caracteres) para tabelas; o completo fica no detalhe. */
export const idCurto = (id: string): string => id.slice(0, 8);
