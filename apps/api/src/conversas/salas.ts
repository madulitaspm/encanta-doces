import type { IdGuardiao } from '@encanta/guardians';

/**
 * A018-02: tipos de entrada que cada SALA (guardião) pode originar. Texto enviado numa sala é
 * interpretado e só segue se o tipo interpretado pertence ao domínio daquela sala; fora dele a
 * entrada falha com `SALA_INCOMPATIVEL` (nada é proposto). A sala geral (Planner, só da
 * proprietária) aceita todos. Vendas originam metas e Conteúdo, o calendário editorial.
 */
const PRODUCAO = [
  'receita',
  'fornecedor',
  'compra',
  'estoque_inicial',
  'perda',
  'descarte',
  'ajuste_positivo',
  'ajuste_negativo',
  'estorno',
  'confirmacao_lote',
  'insumo_parametros',
  'producao_planejada',
  'producao_realizada',
  'reserva',
  'liberacao_reserva',
  'compromisso',
  'compromisso_conclusao',
  'compromisso_cancelamento',
  'rotina',
  'inventario_abertura',
  'inventario_contagem',
  'inventario_encerramento',
] as const;
const PRECIFICACAO = ['preco_insumo', 'parametros', 'preco_produto', 'receita_composicao'] as const;
const FINANCEIRO = [
  'conta_financeira',
  'saldo_inicial',
  'recebimento',
  'pagamento',
  'aporte',
  'retirada',
  'taxa',
  'reembolso',
  'transferencia',
  'conciliacao',
  'estorno_financeiro',
  'titulo',
  'parcelamento_compra',
  'renegociacao',
  'fechamento',
] as const;
const ATENDIMENTO = [
  'pedido',
  'entrega',
  'venda_balcao',
  'pedido_cancelamento',
  'devolucao',
  'reserva_pedido',
  'liberacao_reserva_pedido',
  'cliente',
  'atendimento',
  'pedido_cliente',
  'pedido_origem',
  'canal_config',
  'limite_automacao',
  'resposta_rapida',
] as const;

export const TIPOS_POR_SALA: Readonly<Record<IdGuardiao, readonly string[] | 'todos'>> = {
  producao: PRODUCAO,
  precificacao: PRECIFICACAO,
  financeiro: FINANCEIRO,
  atendimento: ATENDIMENTO,
  vendas: ['meta', 'meta_registro'],
  conteudo: ['conteudo', 'metrica_conteudo', 'material', 'material_vinculo', 'social'],
  planner: 'todos',
};

export const tipoPermitidoNaSala = (sala: string, tipo: string): boolean => {
  const t = (TIPOS_POR_SALA as Record<string, readonly string[] | 'todos' | undefined>)[sala];
  return t === 'todos' || (t !== undefined && t.includes(tipo));
};

/** Sala da conversa de onde a entrada veio (ou `null` se não veio de conversa). */
export async function salaDaEntrada(
  db: D1Database,
  empresaId: string,
  entradaId: string,
): Promise<string | null> {
  const r = await db
    .prepare(
      `SELECT c.sala FROM mensagens m JOIN conversas c ON c.id = m.conversa_id AND c.empresa_id = m.empresa_id WHERE m.empresa_id = ? AND m.entrada_id = ?`,
    )
    .bind(empresaId, entradaId)
    .first<{ sala: string }>();
  return r?.sala ?? null;
}
