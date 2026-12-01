import type { Perfil } from '../auth/rbac';
import { aleatorio, hashDe, LIMITES, novoId, PRAZOS } from './nucleo';

export interface ConviteValido {
  id: string;
  usuarioId: string;
  empresaId: string;
  perfil: Perfil;
  identificador: string;
  expiraEm: number;
}

/**
 * Emite um convite individual de uso único. O CONVITE NÃO CONCEDE PERMISSÃO: aponta para um usuário JÁ
 * cadastrado e guarda o perfil da emissão; se o perfil mudar antes do uso, o convite deixa de valer.
 */
export async function emitirConvite(
  db: D1Database,
  p: { usuarioId: string; perfil: Perfil; criadoPor: string; agora: number },
): Promise<{ id: string; token: string; expiraEm: number } | 'LIMITE_DE_CONVITES'> {
  const abertos = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM convites_acesso
        WHERE usuario_id = ? AND usado_em IS NULL AND revogado_em IS NULL AND expira_em > ?`,
    )
    .bind(p.usuarioId, p.agora)
    .first<{ n: number }>();
  if ((abertos?.n ?? 0) >= LIMITES.convitesAbertos) return 'LIMITE_DE_CONVITES';
  const token = aleatorio(32);
  const id = novoId();
  const expiraEm = p.agora + PRAZOS.conviteMs;
  await db
    .prepare(
      `INSERT INTO convites_acesso (id, usuario_id, perfil_na_emissao, token_hash, criado_por, criado_em, expira_em)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, p.usuarioId, p.perfil, await hashDe(token), p.criadoPor, p.agora, expiraEm)
    .run();
  return { id, token, expiraEm };
}

/** Consulta (SEM consumir) um convite: precisa estar aberto, o usuário ativo e o perfil igual ao da emissão. */
export async function consultarConvite(
  db: D1Database,
  token: string,
  agora: number,
): Promise<ConviteValido | null> {
  const r = await db
    .prepare(
      `SELECT c.id, c.usuario_id, c.expira_em, u.empresa_id, u.perfil, u.identificador
         FROM convites_acesso c JOIN usuarios u ON u.id = c.usuario_id
        WHERE c.token_hash = ? AND c.usado_em IS NULL AND c.revogado_em IS NULL AND c.expira_em > ?
          AND u.ativo = 1 AND u.perfil = c.perfil_na_emissao`,
    )
    .bind(await hashDe(token), agora)
    .first<{
      id: string;
      usuario_id: string;
      expira_em: number;
      empresa_id: string;
      perfil: Perfil;
      identificador: string;
    }>();
  return r
    ? {
        id: r.id,
        usuarioId: r.usuario_id,
        empresaId: r.empresa_id,
        perfil: r.perfil,
        identificador: r.identificador,
        expiraEm: r.expira_em,
      }
    : null;
}

/** Consumo ATÔMICO: só uma requisição vence a corrida (UPDATE condicional + conferência de `changes`). */
export async function consumirConvite(
  db: D1Database,
  conviteId: string,
  agora: number,
): Promise<boolean> {
  const r = await db
    .prepare(
      `UPDATE convites_acesso SET usado_em = ?
        WHERE id = ? AND usado_em IS NULL AND revogado_em IS NULL AND expira_em > ?`,
    )
    .bind(agora, conviteId, agora)
    .run();
  return (r.meta?.changes ?? 0) === 1;
}

export async function revogarConvitesDoUsuario(
  db: D1Database,
  usuarioId: string,
  agora: number,
): Promise<number> {
  const r = await db
    .prepare(
      `UPDATE convites_acesso SET revogado_em = ? WHERE usuario_id = ? AND usado_em IS NULL AND revogado_em IS NULL`,
    )
    .bind(agora, usuarioId)
    .run();
  return r.meta?.changes ?? 0;
}
