import type { NovaReserva, Orcamento, RegistroConsumo, ResultadoReserva } from '@encanta/ai';
import { executarLote, guardaCondicao } from '../db/lote';

/**
 * Registro de consumo de IA no D1. A reserva é UM lote atômico: duas guardas (orçamento
 * diário e mensal) + INSERT. O D1 serializa as escritas, então reservas concorrentes
 * enxergam umas às outras e o orçamento não é ultrapassado (condicionante 4).
 * Soma considerada: custo real quando liquidado; senão, custo estimado (reservado).
 */
const SOMA = (coluna: 'periodo_dia' | 'periodo_mes') =>
  `SELECT 1 WHERE (SELECT COALESCE(SUM(COALESCE(custo_real_micro_usd, custo_estimado_micro_usd)), 0)
     FROM ia_consumo WHERE ${coluna} = ? AND status != 'cancelado') + ? <= ?`;

export class RegistroConsumoD1 implements RegistroConsumo {
  constructor(private readonly db: D1Database) {}

  async reservar(r: NovaReserva, o: Orcamento): Promise<ResultadoReserva> {
    for (const v of [o.diarioMicroUsd, o.mensalMicroUsd, r.estimadoMicroUsd])
      if (!Number.isSafeInteger(v) || v < 0) throw new RangeError('Valor de orçamento inválido');
    const dia = await executarLote(this.db, [
      guardaCondicao(
        this.db,
        'orcamento_dia',
        SOMA('periodo_dia'),
        r.periodo.dia,
        r.estimadoMicroUsd,
        o.diarioMicroUsd,
      ),
      guardaCondicao(
        this.db,
        'orcamento_mes',
        SOMA('periodo_mes'),
        r.periodo.mes,
        r.estimadoMicroUsd,
        o.mensalMicroUsd,
      ),
      this.db
        .prepare(
          `INSERT INTO ia_consumo (id, periodo_dia, periodo_mes, provedor, simulacao, proposito, status,
             custo_estimado_micro_usd, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, 'reservado', ?, ?)`,
        )
        .bind(
          r.id,
          r.periodo.dia,
          r.periodo.mes,
          r.provedor,
          r.simulacao ? 1 : 0,
          r.proposito,
          r.estimadoMicroUsd,
          r.agora,
        ),
    ]);
    if (dia.ok) return { ok: true };
    if (dia.motivo === 'GUARDA_FALHOU') return { ok: false, motivo: 'ORCAMENTO' };
    throw new Error(dia.erro);
  }

  async liquidar(
    id: string,
    uso: { custoMicroUsd: number; tokensEntrada: number; tokensSaida: number },
    agora: number,
  ): Promise<void> {
    const r = await executarLote(this.db, [
      guardaCondicao(
        this.db,
        'reserva_aberta',
        `SELECT 1 FROM ia_consumo WHERE id = ? AND status = 'reservado'`,
        id,
      ),
      this.db
        .prepare(
          `UPDATE ia_consumo SET status = 'liquidado', custo_real_micro_usd = ?, tokens_entrada = ?,
             tokens_saida = ?, liquidado_em = ? WHERE id = ?`,
        )
        .bind(uso.custoMicroUsd, uso.tokensEntrada, uso.tokensSaida, agora, id),
    ]);
    if (!r.ok) throw new Error(`Falha ao liquidar consumo ${id}: ${r.motivo}`);
  }

  async totalPeriodo(campo: 'periodo_dia' | 'periodo_mes', valor: string): Promise<number> {
    const r = await this.db
      .prepare(
        `SELECT COALESCE(SUM(COALESCE(custo_real_micro_usd, custo_estimado_micro_usd)), 0) AS total
           FROM ia_consumo WHERE ${campo} = ? AND status != 'cancelado'`,
      )
      .bind(valor)
      .first<{ total: number }>();
    return r?.total ?? 0;
  }
}
