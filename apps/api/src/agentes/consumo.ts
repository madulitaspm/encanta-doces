import type { ConfiguracaoAgentes } from '../config';
import { tokensDoTexto } from './modelo';

/**
 * Controle de consumo (CUSTO ZERO). Antes de CADA chamada ao modelo reserva-se o pior caso
 * (entrada = 1 token por caractere; saída = `max_tokens`) contra os limites diários de chamadas e
 * de neurons, de forma atômica no D1 (várias chamadas simultâneas não ultrapassam o limite). Depois
 * da chamada a reserva é trocada pelo uso real. Sem limite configurado, nenhuma chamada acontece.
 * A cota gratuita pode ser compartilhada com outros projetos da conta: por isso o limite desta
 * aplicação é configurado ABAIXO da cota diária (ver docs/IA_GUARDIOES.md).
 */
export const neuronsDe = (
  tokensEntrada: number,
  tokensSaida: number,
  c: Pick<ConfiguracaoAgentes, 'neuronsEntradaPorMilhao' | 'neuronsSaidaPorMilhao'>,
): number =>
  Math.ceil(
    (tokensEntrada * c.neuronsEntradaPorMilhao + tokensSaida * c.neuronsSaidaPorMilhao) / 1_000_000,
  );

/** Pior caso de neurons de uma chamada com este prompt. */
export const neuronsMaximos = (
  prompt: readonly { conteudo: string }[],
  maxTokensSaida: number,
  c: ConfiguracaoAgentes,
): number =>
  neuronsDe(
    prompt.reduce((t, m) => t + tokensDoTexto(m.conteudo), 0),
    maxTokensSaida,
    c,
  );

export type ResultadoReservaIA = { ok: true } | { ok: false; motivo: 'LIMITE_DIARIO' };

export async function reservarChamada(
  db: D1Database,
  empresaId: string,
  dia: string,
  neurons: number,
  c: ConfiguracaoAgentes,
  agora: number,
): Promise<ResultadoReservaIA> {
  if (neurons > c.limiteNeuronsDia) return { ok: false, motivo: 'LIMITE_DIARIO' };
  await db
    .prepare(
      `INSERT OR IGNORE INTO agente_consumo (empresa_id, dia, atualizado_em) VALUES (?, ?, ?)`,
    )
    .bind(empresaId, dia, agora)
    .run();
  const r = await db
    .prepare(
      `UPDATE agente_consumo
          SET chamadas = chamadas + 1, neurons_reservados = neurons_reservados + ?1, atualizado_em = ?2
        WHERE empresa_id = ?3 AND dia = ?4
          AND chamadas + 1 <= ?5 AND neurons_reservados + ?1 <= ?6`,
    )
    .bind(neurons, agora, empresaId, dia, c.limiteChamadasDia, c.limiteNeuronsDia)
    .run();
  return (r.meta.changes ?? 0) === 1 ? { ok: true } : { ok: false, motivo: 'LIMITE_DIARIO' };
}

/** Troca a reserva (pior caso) pelo uso real. `real` nunca zera uma chamada que de fato ocorreu. */
export async function liquidarChamada(
  db: D1Database,
  empresaId: string,
  dia: string,
  reservado: number,
  uso: { tokensEntrada: number; tokensSaida: number; neurons: number },
  agora: number,
): Promise<void> {
  await db
    .prepare(
      `UPDATE agente_consumo
          SET neurons_reservados = MAX(0, neurons_reservados - ?1 + ?2),
              neurons_estimados = neurons_estimados + ?2,
              tokens_entrada = tokens_entrada + ?3, tokens_saida = tokens_saida + ?4, atualizado_em = ?5
        WHERE empresa_id = ?6 AND dia = ?7`,
    )
    .bind(reservado, uso.neurons, uso.tokensEntrada, uso.tokensSaida, agora, empresaId, dia)
    .run();
}

/** Chamada que falhou sem uso medido: a reserva PERMANECE (conservador) e conta como uso. */
export async function manterReservaComoUso(
  db: D1Database,
  empresaId: string,
  dia: string,
  reservado: number,
  agora: number,
): Promise<void> {
  await db
    .prepare(
      `UPDATE agente_consumo SET neurons_estimados = neurons_estimados + ?1, atualizado_em = ?2 WHERE empresa_id = ?3 AND dia = ?4`,
    )
    .bind(reservado, agora, empresaId, dia)
    .run();
}

export interface ConsumoDoDia {
  dia: string;
  chamadas: number;
  tokens_entrada: number;
  tokens_saida: number;
  neurons_reservados: number;
  neurons_estimados: number;
}
export async function consumoDoDia(
  db: D1Database,
  empresaId: string,
  dia: string,
): Promise<ConsumoDoDia> {
  const r = await db
    .prepare(
      `SELECT dia, chamadas, tokens_entrada, tokens_saida, neurons_reservados, neurons_estimados FROM agente_consumo WHERE empresa_id = ? AND dia = ?`,
    )
    .bind(empresaId, dia)
    .first<ConsumoDoDia>();
  return (
    r ?? {
      dia,
      chamadas: 0,
      tokens_entrada: 0,
      tokens_saida: 0,
      neurons_reservados: 0,
      neurons_estimados: 0,
    }
  );
}
