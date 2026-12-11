import type { Perfil, PrincipalUsuario } from '../auth/rbac';
import { ehPerfil } from '../auth/rbac';
import type { AcessoWebConfig } from '../config';
import { aleatorio, hashDe, novoId, PRAZOS } from './nucleo';

export interface SessaoWeb {
  id: string;
  /** Null em sessão aberta por senha (não há aparelho Passkey). */
  credencialId: string | null;
  verificadaEm: number;
}

/** Resolve o cookie de sessão em usuário + sessão, com UMA consulta ao D1 (mesmo custo do JWT do Access). */
export async function lerSessao(
  db: D1Database,
  token: string,
  agora: number,
): Promise<{ usuario: PrincipalUsuario; sessao: SessaoWeb; ultimoUsoEm: number } | null> {
  const r = await db
    .prepare(
      `SELECT s.id AS sessao_id, s.credencial_id, s.verificada_em, s.ultimo_uso_em,
              u.id AS usuario_id, u.empresa_id, u.perfil, u.identificador
         FROM sessoes_todas s
         JOIN usuarios u ON u.id = s.usuario_id
    LEFT JOIN credenciais_acesso c ON c.id = s.credencial_id
        WHERE s.token_hash = ? AND s.revogada_em IS NULL AND s.expira_em > ? AND (s.ultimo_uso_em > ? OR s.lembrar = 1)
          AND u.ativo = 1 AND (s.credencial_id IS NULL OR c.revogada_em IS NULL)`,
    )
    .bind(await hashDe(token), agora, agora - PRAZOS.ociosidadeMs)
    .first<{
      sessao_id: string;
      credencial_id: string | null;
      verificada_em: number;
      ultimo_uso_em: number;
      usuario_id: string;
      empresa_id: string;
      perfil: string;
      identificador: string;
    }>();
  if (!r || !ehPerfil(r.perfil)) return null;
  return {
    usuario: {
      tipo: 'usuario',
      id: r.usuario_id,
      perfil: r.perfil as Perfil,
      empresaId: r.empresa_id,
      identificador: r.identificador,
    },
    sessao: { id: r.sessao_id, credencialId: r.credencial_id, verificadaEm: r.verificada_em },
    ultimoUsoEm: r.ultimo_uso_em,
  };
}

/** Regrava o último uso no máximo a cada 10 minutos (o D1 gratuito limita as gravações). */
export async function tocarSessao(
  db: D1Database,
  sessaoId: string,
  ultimoUsoEm: number,
  agora: number,
): Promise<void> {
  if (agora - ultimoUsoEm < PRAZOS.toqueMs) return;
  // O id é único entre as duas tabelas (UUID): só uma delas tem a linha.
  await db.batch(
    ['sessoes_web', 'sessoes_senha'].map((t) =>
      db
        .prepare(`UPDATE ${t} SET ultimo_uso_em = ? WHERE id = ? AND revogada_em IS NULL`)
        .bind(agora, sessaoId),
    ),
  );
}

/** Cria uma sessão NOVA (o token é sempre gerado aqui: nunca se aceita um token vindo do cliente). */
export async function criarSessao(
  db: D1Database,
  p: {
    usuarioId: string;
    credencialId: string | null;
    aparelho: string;
    agora: number;
    /** Só sessão por senha: vida de 30 dias, sem corte por ociosidade. */
    lembrar?: boolean;
  },
): Promise<{ id: string; token: string }> {
  const token = aleatorio(32);
  const id = novoId();
  const comuns = [
    await hashDe(token),
    p.aparelho.slice(0, 60),
    p.agora,
    p.agora + (p.lembrar && !p.credencialId ? PRAZOS.conectadaMs : PRAZOS.sessaoMs),
    p.agora,
    p.agora,
  ];
  // Sessão por Passkey fica em `sessoes_web` (exige credencial); por senha, em `sessoes_senha`.
  await (
    p.credencialId
      ? db
          .prepare(
            `INSERT INTO sessoes_web (id, usuario_id, credencial_id, token_hash, aparelho, criada_em, expira_em, ultimo_uso_em, verificada_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(id, p.usuarioId, p.credencialId, ...comuns)
      : db
          .prepare(
            `INSERT INTO sessoes_senha (id, usuario_id, token_hash, aparelho, criada_em, expira_em, ultimo_uso_em, verificada_em, lembrar)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(id, p.usuarioId, ...comuns, p.lembrar ? 1 : 0)
  ).run();
  return { id, token };
}

export async function revogarSessao(
  db: D1Database,
  p: { id: string; usuarioId?: string; motivo: string; agora: number },
): Promise<boolean> {
  const rs = await db.batch(
    ['sessoes_web', 'sessoes_senha'].map((t) =>
      db
        .prepare(
          `UPDATE ${t} SET revogada_em = ?, motivo_revogacao = ?
            WHERE id = ? AND revogada_em IS NULL ${p.usuarioId ? 'AND usuario_id = ?' : ''}`,
        )
        .bind(p.agora, p.motivo, p.id, ...(p.usuarioId ? [p.usuarioId] : [])),
    ),
  );
  return rs.reduce((n, r) => n + (r.meta?.changes ?? 0), 0) === 1;
}

export async function revogarSessoesDoUsuario(
  db: D1Database,
  p: { usuarioId: string; motivo: string; agora: number; exceto?: string },
): Promise<number> {
  const rs = await db.batch(
    ['sessoes_web', 'sessoes_senha'].map((t) =>
      db
        .prepare(
          `UPDATE ${t} SET revogada_em = ?, motivo_revogacao = ?
            WHERE usuario_id = ? AND revogada_em IS NULL ${p.exceto ? 'AND id <> ?' : ''}`,
        )
        .bind(p.agora, p.motivo, p.usuarioId, ...(p.exceto ? [p.exceto] : [])),
    ),
  );
  return rs.reduce((n, r) => n + (r.meta?.changes ?? 0), 0);
}

// ---------------- cookie ----------------
export const nomeDoCookie = (cfg: AcessoWebConfig): string =>
  cfg.cookieSeguro ? '__Host-encanta_sessao' : 'encanta_sessao';

export function cookieDeSessao(cfg: AcessoWebConfig, token: string, lembrar = false): string {
  const vidaMs = lembrar ? PRAZOS.conectadaMs : PRAZOS.sessaoMs;
  return `${nomeDoCookie(cfg)}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(vidaMs / 1000)}${cfg.cookieSeguro ? '; Secure' : ''}`;
}

export const cookieLimpo = (cfg: AcessoWebConfig): string =>
  `${nomeDoCookie(cfg)}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${cfg.cookieSeguro ? '; Secure' : ''}`;

export function lerCookie(cabecalho: string | null | undefined, nome: string): string | undefined {
  if (!cabecalho) return undefined;
  for (const parte of cabecalho.split(';')) {
    const i = parte.indexOf('=');
    if (i > 0 && parte.slice(0, i).trim() === nome) return parte.slice(i + 1).trim();
  }
  return undefined;
}
