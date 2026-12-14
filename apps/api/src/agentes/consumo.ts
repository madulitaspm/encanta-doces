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

/** Dia do consumo: UTC. A cota gratuita da Cloudflare reinicia à meia-noite UTC. */
export const diaUTC = (agora: number): string => new Date(agora).toISOString().slice(0, 10);

export type ResultadoReservaIA =
  | { ok: true }
  | { ok: false; motivo: 'LIMITE_DIARIO' | 'ORCAMENTO_INDETERMINADO' };

/**
 * Reserva ATÔMICA do pior caso contra DOIS tetos: o GLOBAL da aplicação (a franquia é da conta) e o
 * da empresa. Cada UPDATE só muda a linha se o limite continuar respeitado; se o da empresa falhar,
 * devolve-se o global. QUALQUER erro de banco (não foi possível validar o orçamento) BLOQUEIA a
 * chamada: sem orçamento verificado, o modelo não é chamado.
 */
export async function reservarChamada(
  db: D1Database,
  empresaId: string,
  dia: string,
  neurons: number,
  c: ConfiguracaoAgentes,
  agora: number,
): Promise<ResultadoReservaIA> {
  if (neurons > c.limiteNeuronsDia || neurons > c.limiteNeuronsEmpresaDia)
    return { ok: false, motivo: 'LIMITE_DIARIO' };
  try {
    await db
      .prepare(`INSERT OR IGNORE INTO agente_consumo_global (dia, atualizado_em) VALUES (?, ?)`)
      .bind(dia, agora)
      .run();
    await db
      .prepare(
        `INSERT OR IGNORE INTO agente_consumo (empresa_id, dia, atualizado_em) VALUES (?, ?, ?)`,
      )
      .bind(empresaId, dia, agora)
      .run();
    const g = await db
      .prepare(
        `UPDATE agente_consumo_global
            SET chamadas = chamadas + 1, neurons_reservados = neurons_reservados + ?1, atualizado_em = ?2
          WHERE dia = ?3 AND chamadas + 1 <= ?4 AND neurons_reservados + ?1 <= ?5`,
      )
      .bind(neurons, agora, dia, c.limiteChamadasDia, c.limiteNeuronsDia)
      .run();
    if ((g.meta.changes ?? 0) !== 1) return { ok: false, motivo: 'LIMITE_DIARIO' };
    const e = await db
      .prepare(
        `UPDATE agente_consumo
            SET chamadas = chamadas + 1, neurons_reservados = neurons_reservados + ?1, atualizado_em = ?2
          WHERE empresa_id = ?3 AND dia = ?4 AND chamadas + 1 <= ?5
            AND neurons_reservados + ?1 <= MIN(?7, COALESCE((SELECT limite_neurons_dia FROM ia_cotas_empresa WHERE empresa_id = ?3), ?6))`,
      )
      .bind(
        neurons,
        agora,
        empresaId,
        dia,
        c.limiteChamadasDia,
        c.limiteNeuronsEmpresaDia,
        c.limiteNeuronsDia,
      )
      .run();
    if ((e.meta.changes ?? 0) !== 1) {
      await db
        .prepare(
          `UPDATE agente_consumo_global SET chamadas = MAX(0, chamadas - 1), neurons_reservados = MAX(0, neurons_reservados - ?1), atualizado_em = ?2 WHERE dia = ?3`,
        )
        .bind(neurons, agora, dia)
        .run();
      return { ok: false, motivo: 'LIMITE_DIARIO' };
    }
    return { ok: true };
  } catch {
    return { ok: false, motivo: 'ORCAMENTO_INDETERMINADO' };
  }
}

/** Troca a reserva (pior caso) pelo uso real, na empresa e no global. Nunca lança (a reserva fica). */
export async function liquidarChamada(
  db: D1Database,
  empresaId: string,
  dia: string,
  reservado: number,
  uso: { tokensEntrada: number; tokensSaida: number; tokensRaciocinio: number; neurons: number },
  agora: number,
): Promise<void> {
  try {
    await db.batch([
      db
        .prepare(
          `UPDATE agente_consumo
              SET neurons_reservados = MAX(0, neurons_reservados - ?1 + ?2),
                  neurons_estimados = neurons_estimados + ?2,
                  tokens_entrada = tokens_entrada + ?3, tokens_saida = tokens_saida + ?4,
                  tokens_raciocinio = tokens_raciocinio + ?5, atualizado_em = ?6
            WHERE empresa_id = ?7 AND dia = ?8`,
        )
        .bind(
          reservado,
          uso.neurons,
          uso.tokensEntrada,
          uso.tokensSaida,
          uso.tokensRaciocinio,
          agora,
          empresaId,
          dia,
        ),
      db
        .prepare(
          `UPDATE agente_consumo_global
              SET neurons_reservados = MAX(0, neurons_reservados - ?1 + ?2),
                  neurons_estimados = neurons_estimados + ?2, atualizado_em = ?3
            WHERE dia = ?4`,
        )
        .bind(reservado, uso.neurons, agora, dia),
    ]);
  } catch {
    /* a reserva (pior caso) permanece: conservador */
  }
}

/** Chamada que falhou sem uso medido: a reserva PERMANECE (conservador) e conta como uso. */
export async function manterReservaComoUso(
  db: D1Database,
  empresaId: string,
  dia: string,
  reservado: number,
  agora: number,
): Promise<void> {
  try {
    await db.batch([
      db
        .prepare(
          `UPDATE agente_consumo SET neurons_estimados = neurons_estimados + ?1, atualizado_em = ?2 WHERE empresa_id = ?3 AND dia = ?4`,
        )
        .bind(reservado, agora, empresaId, dia),
      db
        .prepare(
          `UPDATE agente_consumo_global SET neurons_estimados = neurons_estimados + ?1, atualizado_em = ?2 WHERE dia = ?3`,
        )
        .bind(reservado, agora, dia),
    ]);
  } catch {
    /* a reserva já está contada como reservada */
  }
}

export interface ConsumoDoDia {
  dia: string;
  chamadas: number;
  tokens_entrada: number;
  tokens_saida: number;
  tokens_raciocinio: number;
  neurons_reservados: number;
  neurons_estimados: number;
  /** Da aplicação inteira (todas as empresas): a franquia gratuita é da conta. */
  global_chamadas: number;
  global_neurons_reservados: number;
  global_neurons_estimados: number;
}
export async function consumoDoDia(
  db: D1Database,
  empresaId: string,
  dia: string,
): Promise<ConsumoDoDia> {
  const [e, g] = await Promise.all([
    db
      .prepare(
        `SELECT chamadas, tokens_entrada, tokens_saida, tokens_raciocinio, neurons_reservados, neurons_estimados FROM agente_consumo WHERE empresa_id = ? AND dia = ?`,
      )
      .bind(empresaId, dia)
      .first<
        Omit<
          ConsumoDoDia,
          'dia' | 'global_chamadas' | 'global_neurons_reservados' | 'global_neurons_estimados'
        >
      >(),
    db
      .prepare(
        `SELECT chamadas, neurons_reservados, neurons_estimados FROM agente_consumo_global WHERE dia = ?`,
      )
      .bind(dia)
      .first<{ chamadas: number; neurons_reservados: number; neurons_estimados: number }>(),
  ]);
  return {
    dia,
    chamadas: e?.chamadas ?? 0,
    tokens_entrada: e?.tokens_entrada ?? 0,
    tokens_saida: e?.tokens_saida ?? 0,
    tokens_raciocinio: e?.tokens_raciocinio ?? 0,
    neurons_reservados: e?.neurons_reservados ?? 0,
    neurons_estimados: e?.neurons_estimados ?? 0,
    global_chamadas: g?.chamadas ?? 0,
    global_neurons_reservados: g?.neurons_reservados ?? 0,
    global_neurons_estimados: g?.neurons_estimados ?? 0,
  };
}
