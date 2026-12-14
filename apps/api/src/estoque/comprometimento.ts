import { avaliarLote } from '@encanta/domain';
import { loteDominio } from '../guardioes/estoque';
import { COLUNAS_LOTE, type LoteMemoria } from '../memoria/memoria';

/**
 * Grimorium — quantidade COMPROMETIDA com produções (derivada, sem escrita própria).
 *
 * Compromete o ingrediente confirmado no checklist de uma execução que ainda não consumiu o estoque:
 *  - execução em andamento, pausada ou finalizada, desde que a produção continue PLANEJADA
 *    (finalizada = consumo ainda pendente de aprovação).
 * Some quando a produção é realizada ou cancelada (a proposta aprovada baixa o estoque físico pelo mecanismo
 * existente — por isso nada é descontado duas vezes) ou quando a execução é cancelada.
 * Não é reserva de lote: lote, validade, aprovação e movimentação única seguem só no mecanismo atual.
 */
export const CONDICAO_COMPROMETE = `(e.estado IN ('em_andamento', 'pausada', 'finalizada')
    AND EXISTS (
      SELECT 1 FROM producoes p WHERE p.empresa_id = e.empresa_id AND p.id = e.producao_id AND p.estado = 'planejada'))`;

export async function comprometidoPorInsumo(
  db: D1Database,
  empresaId: string,
  fora?: { execucaoId: string; ordem: number },
): Promise<Map<string, number>> {
  const r = await db
    .prepare(
      `SELECT i.insumo_id AS insumo_id,
              SUM(COALESCE(i.quantidade_usada_milesimos, i.quantidade_prevista_milesimos, 0)) AS total
         FROM producao_execucao_itens i
         JOIN producao_execucoes e ON e.id = i.execucao_id AND e.empresa_id = i.empresa_id
        WHERE i.empresa_id = ?1 AND i.tipo = 'ingrediente' AND i.confirmado = 1
          AND ${CONDICAO_COMPROMETE}
          AND NOT (i.execucao_id = ?2 AND i.ordem = ?3)
        GROUP BY i.insumo_id`,
    )
    .bind(empresaId, fora?.execucaoId ?? '', fora?.ordem ?? 0)
    .all<{ insumo_id: string; total: number }>();
  return new Map(r.results.map((x) => [x.insumo_id, x.total]));
}

/** Saldo LIBERADO (utilizável pelas regras de lote/validade) por insumo, já sem as reservas de lote. */
export async function liberadoPorInsumo(
  db: D1Database,
  empresaId: string,
  hoje: string,
): Promise<Map<string, number>> {
  const lotes = await db
    .prepare(
      `SELECT ${COLUNAS_LOTE} FROM lotes WHERE empresa_id = ? AND item_tipo = 'insumo' AND saldo_milesimos > 0`,
    )
    .bind(empresaId)
    .all<LoteMemoria>();
  const m = new Map<string, number>();
  for (const l of lotes.results) {
    const livre = l.saldo_milesimos - l.reservado_milesimos;
    if (!avaliarLote(loteDominio(l, livre), hoje).podeOfertar || !l.insumo_id) continue;
    m.set(l.insumo_id, (m.get(l.insumo_id) ?? 0) + livre);
  }
  return m;
}
