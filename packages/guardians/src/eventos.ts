import type { IdGuardiao } from './tipos';

/**
 * Contrato de automações e eventos (p.28), complementado por GUARDIANS.md
 * ("compra -> financeiro/estoque/precificação/vendas"). Só os guardiões necessários são
 * ativados. O orquestrador é código, não um oitavo guardião (GUARDIANS.md).
 */
export const TIPOS_EVENTO = [
  'receita.aprovada',
  'compra.confirmada',
  'venda.confirmada',
  'producao.realizada',
  'custo.atualizado',
  'prazo.proximo',
  'prazo.vencido',
  'campanha.aprovada',
  'correcao.confirmada',
] as const;

export type TipoEvento = (typeof TIPOS_EVENTO)[number];

export interface Roteamento {
  consumidores: readonly IdGuardiao[];
  /** Consumidores ativados somente quando pertinente (p.28). */
  quandoPertinente: readonly IdGuardiao[];
  efeitos: string;
  fonte: string;
}

export const ROTEAMENTO: Readonly<Record<TipoEvento, Roteamento>> = {
  'receita.aprovada': {
    consumidores: ['producao', 'precificacao'],
    quandoPertinente: ['conteudo', 'vendas'],
    efeitos: 'ficha e cálculo',
    fonte: 'p.28; p.18',
  },
  'compra.confirmada': {
    consumidores: ['financeiro', 'producao', 'precificacao'],
    quandoPertinente: ['vendas'],
    efeitos: 'custos, estoque e alerta de margem',
    fonte: 'p.28; p.19; GUARDIANS.md',
  },
  'venda.confirmada': {
    consumidores: ['atendimento', 'financeiro', 'producao'],
    quandoPertinente: ['precificacao'],
    efeitos: 'venda, caixa se recebido, baixa/reserva',
    fonte: 'p.28; p.21',
  },
  'producao.realizada': {
    consumidores: ['producao', 'precificacao'],
    quandoPertinente: [],
    efeitos: 'consumo, lote, rendimento, perdas',
    fonte: 'p.28; p.20',
  },
  'custo.atualizado': {
    consumidores: ['precificacao', 'vendas'],
    quandoPertinente: [],
    efeitos: 'recalcular fichas e alertar promoções',
    fonte: 'p.28',
  },
  'prazo.proximo': {
    consumidores: ['planner'],
    quandoPertinente: [],
    efeitos: 'alerta agrupado ao Planner + guardião responsável pelo domínio',
    fonte: 'p.28; p.17',
  },
  'prazo.vencido': {
    consumidores: ['planner'],
    quandoPertinente: [],
    efeitos: 'alerta agrupado ao Planner + guardião responsável pelo domínio',
    fonte: 'p.28; p.17',
  },
  'campanha.aprovada': {
    consumidores: ['conteudo', 'vendas', 'atendimento', 'producao'],
    quandoPertinente: [],
    efeitos: 'preparar execução autorizada',
    fonte: 'p.28; p.23',
  },
  'correcao.confirmada': {
    consumidores: ['planner'],
    quandoPertinente: [],
    efeitos: 'reprocessar dependências e invalidar propostas antigas',
    fonte: 'p.28; p.16',
  },
};

/** Guardião responsável por domínio de prazo (Auditoria 001, ponto 9; p.17). */
export const RESPONSAVEL_PRAZO = {
  validade_alimentar: 'producao',
  vencimento_financeiro: 'financeiro',
  compromisso: {
    entrega: 'atendimento',
    pedido: 'atendimento',
    fornecedor: 'producao',
    obrigacao: 'financeiro',
    tarefa: 'planner',
    campanha: 'vendas',
  },
} as const satisfies {
  validade_alimentar: IdGuardiao;
  vencimento_financeiro: IdGuardiao;
  compromisso: Record<string, IdGuardiao>;
};

/** Guardiões a ativar para um evento (consumidores + pertinentes solicitados), sempre com o Planner. */
export function guardioesAtivados(
  evento: TipoEvento,
  pertinentes: readonly IdGuardiao[] = [],
): IdGuardiao[] {
  const r = ROTEAMENTO[evento];
  const extras = pertinentes.filter((g) => r.quandoPertinente.includes(g));
  return [...new Set<IdGuardiao>([...r.consumidores, ...extras, 'planner'])];
}
