import type {
  Liquidacao,
  NovaReserva,
  Orcamento,
  RegistroConsumo,
  ResultadoLiquidacao,
  ResultadoReserva,
} from '@encanta/ai';
import { executarLote, guardaCondicao } from '../db/lote';

/**
 * Registro de consumo de IA no D1 (migrações 0001 e 0002).
 * - Reserva = UM lote atômico: guarda de bloqueio + guardas diária e mensal + INSERT.
 *   O D1 serializa escritas; reservas concorrentes enxergam umas às outras.
 * - Valor contabilizado: custo real se liquidado; senão, o LIMITE reservado (nunca a estimativa).
 * - Violação (custo real > limite reservado) bloqueia novas reservas até revisão humana.
 * - Liquidação idempotente: repetir com os mesmos valores devolve 'ja_liquidado'.
 */
const VALOR = `COALESCE(custo_real_micro_usd, limite_reservado_micro_usd, custo_estimado_micro_usd)`;
const SOMA = (coluna: 'periodo_dia' | 'periodo_mes') =>
  `SELECT 1 WHERE (SELECT COALESCE(SUM(${VALOR}), 0)
     FROM ia_consumo WHERE ${coluna} = ? AND status != 'cancelado') + ? <= ?`;
const VIOLACAO = `SELECT 1 FROM ia_consumo WHERE status = 'liquidado'
   AND custo_real_micro_usd > COALESCE(limite_reservado_micro_usd, custo_estimado_micro_usd)`;

export const RESERVA_EXPIRA_MS = 60 * 60 * 1000;

const inteiro = (v: number) => Number.isSafeInteger(v) && v >= 0;

export class RegistroConsumoD1 implements RegistroConsumo {
  constructor(private readonly db: D1Database) {}

  async iaBloqueada(): Promise<boolean> {
    return (await this.db.prepare(VIOLACAO).first()) !== null;
  }

  async reservar(r: NovaReserva, o: Orcamento): Promise<ResultadoReserva> {
    for (const v of [o.diarioMicroUsd, o.mensalMicroUsd, r.estimadoMicroUsd, r.limiteMicroUsd])
      if (!inteiro(v)) throw new RangeError('Valor de orçamento inválido');
    if (r.estimadoMicroUsd > r.limiteMicroUsd) throw new RangeError('Estimativa acima do limite');
    const lote = await executarLote(this.db, [
      guardaCondicao(this.db, 'ia_nao_bloqueada', `SELECT 1 WHERE NOT EXISTS (${VIOLACAO})`),
      guardaCondicao(
        this.db,
        'orcamento_dia',
        SOMA('periodo_dia'),
        r.periodo.dia,
        r.limiteMicroUsd,
        o.diarioMicroUsd,
      ),
      guardaCondicao(
        this.db,
        'orcamento_mes',
        SOMA('periodo_mes'),
        r.periodo.mes,
        r.limiteMicroUsd,
        o.mensalMicroUsd,
      ),
      this.db
        .prepare(
          `INSERT INTO ia_consumo (id, periodo_dia, periodo_mes, provedor, simulacao, proposito, status,
             custo_estimado_micro_usd, limite_reservado_micro_usd, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, 'reservado', ?, ?, ?)`,
        )
        .bind(
          r.id,
          r.periodo.dia,
          r.periodo.mes,
          r.provedor,
          r.simulacao ? 1 : 0,
          r.proposito,
          r.estimadoMicroUsd,
          r.limiteMicroUsd,
          r.agora,
        ),
    ]);
    if (lote.ok) return { ok: true };
    if (lote.motivo === 'GUARDA_FALHOU')
      return { ok: false, motivo: (await this.iaBloqueada()) ? 'IA_BLOQUEADA' : 'ORCAMENTO' };
    throw new Error(lote.erro);
  }

  async liquidar(id: string, l: Liquidacao, agora: number): Promise<ResultadoLiquidacao> {
    for (const v of [l.custoMicroUsd, l.tokensEntrada, l.tokensSaida])
      if (!inteiro(v)) throw new RangeError('Valores de liquidação inválidos');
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
             tokens_saida = ?, desfecho = ?, liquidado_em = ? WHERE id = ?`,
        )
        .bind(l.custoMicroUsd, l.tokensEntrada, l.tokensSaida, l.desfecho, agora, id),
    ]);
    if (r.ok) return 'liquidado';
    if (r.motivo !== 'GUARDA_FALHOU') throw new Error(r.erro);
    const atual = await this.db
      .prepare(
        `SELECT status, custo_real_micro_usd AS custo, tokens_entrada AS te, tokens_saida AS ts, desfecho
           FROM ia_consumo WHERE id = ?`,
      )
      .bind(id)
      .first<{ status: string; custo: number; te: number; ts: number; desfecho: string }>();
    if (!atual) return 'inexistente';
    const igual =
      atual.status === 'liquidado' &&
      atual.custo === l.custoMicroUsd &&
      atual.te === l.tokensEntrada &&
      atual.ts === l.tokensSaida &&
      atual.desfecho === l.desfecho;
    return igual ? 'ja_liquidado' : 'conflito';
  }

  /**
   * Reservas abertas há mais de `idadeMs` (ex.: processo interrompido) são liquidadas pelo
   * LIMITE reservado com desfecho 'expirada' (conservador). Idempotente e seguro sob concorrência.
   */
  async reconciliarExpiradas(agora: number, idadeMs = RESERVA_EXPIRA_MS): Promise<number> {
    const abertas = await this.db
      .prepare(
        `SELECT id, COALESCE(limite_reservado_micro_usd, custo_estimado_micro_usd) AS limite
           FROM ia_consumo WHERE status = 'reservado' AND criado_em <= ? LIMIT 100`,
      )
      .bind(agora - idadeMs)
      .all<{ id: string; limite: number }>();
    let liquidadas = 0;
    for (const { id, limite } of abertas.results) {
      const r = await this.liquidar(
        id,
        { custoMicroUsd: limite, tokensEntrada: 0, tokensSaida: 0, desfecho: 'expirada' },
        agora,
      );
      if (r === 'liquidado') liquidadas++;
    }
    return liquidadas;
  }

  async totalPeriodo(campo: 'periodo_dia' | 'periodo_mes', valor: string): Promise<number> {
    const r = await this.db
      .prepare(
        `SELECT COALESCE(SUM(${VALOR}), 0) AS total
           FROM ia_consumo WHERE ${campo} = ? AND status != 'cancelado'`,
      )
      .bind(valor)
      .first<{ total: number }>();
    return r?.total ?? 0;
  }
}
