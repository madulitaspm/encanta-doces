import { aleatorio, hashDe, novoId } from './nucleo';

/** Links seguros de uso único enviados por e-mail (migração 0062). Só o hash do token fica no banco. */
export const PRAZO_LINK_CADASTRO_MS = 72 * 3_600_000;
export const PRAZO_LINK_RECUPERACAO_MS = 60 * 60_000;
export type TipoLink = 'cadastro' | 'recuperacao';
export const TokenDeLink = /^[A-Za-z0-9_-]{43}$/;

export interface LinkAberto {
  id: string;
  compra_id: string | null;
  usuario_id: string | null;
}

/** Cria um link novo e revoga os anteriores ainda abertos do mesmo alvo (só o mais recente vale). */
export async function criarLink(
  db: D1Database,
  p: { tipo: TipoLink; compraId?: string; usuarioId?: string; agora: number },
): Promise<{ id: string; token: string }> {
  const token = aleatorio(32);
  const id = novoId();
  const alvo = p.tipo === 'cadastro' ? 'compra_id' : 'usuario_id';
  const alvoId = p.tipo === 'cadastro' ? p.compraId : p.usuarioId;
  const prazo = p.tipo === 'cadastro' ? PRAZO_LINK_CADASTRO_MS : PRAZO_LINK_RECUPERACAO_MS;
  await db.batch([
    db
      .prepare(
        `UPDATE links_acesso SET revogado_em = ?
          WHERE tipo = ? AND ${alvo} = ? AND usado_em IS NULL AND revogado_em IS NULL`,
      )
      .bind(p.agora, p.tipo, alvoId ?? null),
    db
      .prepare(
        `INSERT INTO links_acesso (id, tipo, token_hash, compra_id, usuario_id, criado_em, expira_em)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        p.tipo,
        await hashDe(token),
        p.compraId ?? null,
        p.usuarioId ?? null,
        p.agora,
        p.agora + prazo,
      ),
  ]);
  return { id, token };
}

/** Consulta (sem consumir) um link aberto: não usado, não revogado e dentro da validade. */
export async function consultarLink(
  db: D1Database,
  token: string,
  tipo: TipoLink,
  agora: number,
): Promise<LinkAberto | null> {
  if (!TokenDeLink.test(token)) return null;
  return await db
    .prepare(
      `SELECT id, compra_id, usuario_id FROM links_acesso
        WHERE token_hash = ? AND tipo = ? AND usado_em IS NULL AND revogado_em IS NULL AND expira_em > ?`,
    )
    .bind(await hashDe(token), tipo, agora)
    .first<LinkAberto>();
}

/** Consumo atômico: de várias requisições simultâneas, exatamente uma vence. */
export async function consumirLink(db: D1Database, id: string, agora: number): Promise<boolean> {
  const r = await db
    .prepare(
      `UPDATE links_acesso SET usado_em = ?
        WHERE id = ? AND usado_em IS NULL AND revogado_em IS NULL AND expira_em > ?`,
    )
    .bind(agora, id, agora)
    .run();
  return (r.meta?.changes ?? 0) === 1;
}

/** Desfaz o consumo quando a etapa seguinte falha (para a pessoa poder tentar de novo com o mesmo link). */
export async function reabrirLink(db: D1Database, id: string): Promise<void> {
  await db.prepare(`UPDATE links_acesso SET usado_em = NULL WHERE id = ?`).bind(id).run();
}

export async function revogarLinksDoUsuario(
  db: D1Database,
  usuarioId: string,
  agora: number,
): Promise<void> {
  await db
    .prepare(
      `UPDATE links_acesso SET revogado_em = ?
        WHERE usuario_id = ? AND usado_em IS NULL AND revogado_em IS NULL`,
    )
    .bind(agora, usuarioId)
    .run();
}

export async function revogarLink(db: D1Database, id: string, agora: number): Promise<void> {
  await db
    .prepare(`UPDATE links_acesso SET revogado_em = ? WHERE id = ? AND usado_em IS NULL`)
    .bind(agora, id)
    .run();
}
