import { aleatorio, novoId, PRAZOS } from './nucleo';

export type FinalidadeDesafio = 'registro' | 'entrada';

/** Cria um desafio WebAuthn de uso único (256 bits aleatórios, 5 minutos). */
export async function criarDesafio(
  db: D1Database,
  p: { finalidade: FinalidadeDesafio; usuarioId?: string; conviteId?: string; agora: number },
): Promise<string> {
  const desafio = aleatorio(32);
  await db
    .prepare(
      `INSERT INTO desafios_acesso (id, desafio, finalidade, usuario_id, convite_id, criado_em, expira_em)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      novoId(),
      desafio,
      p.finalidade,
      p.usuarioId ?? null,
      p.conviteId ?? null,
      p.agora,
      p.agora + PRAZOS.desafioMs,
    )
    .run();
  return desafio;
}

/**
 * Consumo ATÔMICO do desafio: `UPDATE ... WHERE usado_em IS NULL ... RETURNING`. Devolve o vínculo (usuário/convite)
 * ou `null` se já foi usado, expirou, é de outra finalidade ou não existe — sem distinguir o motivo.
 */
export async function reivindicarDesafio(
  db: D1Database,
  desafio: string,
  finalidade: FinalidadeDesafio,
  agora: number,
): Promise<{ usuarioId: string | null; conviteId: string | null } | null> {
  const r = await db
    .prepare(
      `UPDATE desafios_acesso SET usado_em = ?
        WHERE desafio = ? AND finalidade = ? AND usado_em IS NULL AND expira_em > ?
        RETURNING usuario_id, convite_id`,
    )
    .bind(agora, desafio, finalidade, agora)
    .first<{ usuario_id: string | null; convite_id: string | null }>();
  return r ? { usuarioId: r.usuario_id, conviteId: r.convite_id } : null;
}
