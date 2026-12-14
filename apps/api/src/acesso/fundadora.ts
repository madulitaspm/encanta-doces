import type { Context, Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { Configuracao, Env } from '../config';
import type { Permissao, PrincipalUsuario } from '../auth/rbac';
import { permitirTentativa } from './limitador';
import { hashDe, novoId } from './nucleo';
import { registrarRotasFundadoraRecuperacao } from './fundadora-recuperacao';

type Variaveis = { config: Configuracao; usuario: PrincipalUsuario };
type C = Context<{ Bindings: Env; Variables: Variaveis }>;

/** A Fundadora é decidida SÓ por esta consulta ao D1, pelo id interno da conta autenticada. */
export async function ehFundadora(db: D1Database, usuarioId: string): Promise<boolean> {
  const r = await db
    .prepare(
      `SELECT 1 AS ok FROM fundadora f JOIN usuarios u ON u.id = f.usuario_id WHERE f.usuario_id = ? AND u.ativo = 1`,
    )
    .bind(usuarioId)
    .first();
  return r !== null;
}

export async function temaDaEmpresa(
  db: D1Database,
  empresaId: string,
): Promise<'grimorium' | 'encanta'> {
  const r = await db
    .prepare(`SELECT tema FROM empresas WHERE id = ?`)
    .bind(empresaId)
    .first<{ tema: string }>();
  return r?.tema === 'encanta' ? 'encanta' : 'grimorium';
}

export interface ContextoDaSessao {
  fuso: string;
  tema: 'grimorium' | 'encanta';
  nomeExibicao: string | null;
  fundadora: boolean;
  fundadoraAberta: boolean;
  empresaNome: string;
  empresaLogo: boolean;
  /** null = a empresa não tem perfil (anterior ao cadastro em duas etapas: não precisa da etapa 2). */
  perfilConcluido: boolean | null;
}

/**
 * Tudo o que `/api/sessao` precisa do D1 além da autenticação, em UMA consulta (orçamento do plano
 * gratuito: 50 consultas por requisição; a sessão é lida a cada abertura de tela).
 */
export async function contextoDaSessao(
  db: D1Database,
  env: Env,
  usuarioId: string,
  empresaId: string,
): Promise<ContextoDaSessao> {
  const r = await db
    .prepare(
      `SELECT e.fuso AS fuso, e.tema AS tema,
              (SELECT nome_exibicao FROM preferencias_usuario WHERE usuario_id = ?1) AS nome,
              (SELECT COUNT(*) FROM fundadora f JOIN usuarios u ON u.id = f.usuario_id
                WHERE f.usuario_id = ?1 AND u.ativo = 1) AS eh,
              (SELECT COUNT(*) FROM fundadora) AS total,
              e.nome AS empresa_nome,
              (SELECT COUNT(*) FROM empresa_logo WHERE empresa_id = ?2) AS logo,
              (SELECT CASE WHEN concluido_em IS NULL THEN 0 ELSE 1 END FROM empresa_perfil WHERE empresa_id = ?2) AS perfil
         FROM empresas e WHERE e.id = ?2`,
    )
    .bind(usuarioId, empresaId)
    .first<{
      fuso: string;
      tema: string;
      nome: string | null;
      eh: number;
      total: number;
      empresa_nome: string | null;
      logo: number;
      perfil: number | null;
    }>();
  const segredo = (env.CODIGO_FUNDADORA ?? '').trim();
  const segredoOk = segredo.length >= 24 && new Set(segredo).size >= 12;
  return {
    fuso: r?.fuso ?? 'America/Sao_Paulo',
    tema: r?.tema === 'encanta' ? 'encanta' : 'grimorium',
    nomeExibicao: r?.nome ?? null,
    fundadora: (r?.eh ?? 0) > 0,
    fundadoraAberta: segredoOk && (r?.total ?? 0) === 0,
    empresaNome: r?.empresa_nome ?? '',
    empresaLogo: (r?.logo ?? 0) > 0,
    perfilConcluido: r?.perfil === null || r?.perfil === undefined ? null : r.perfil === 1,
  };
}

/** A reivindicação está aberta se ninguém foi designada e o segredo seguro está configurado. */
export async function fundadoraAberta(db: D1Database, env: Env): Promise<boolean> {
  const segredo = (env.CODIGO_FUNDADORA ?? '').trim();
  if (segredo.length < 24 || new Set(segredo).size < 12) return false;
  const r = await db.prepare(`SELECT COUNT(*) AS n FROM fundadora`).first<{ n: number }>();
  return (r?.n ?? 0) === 0;
}

/** Barreira das rotas administrativas: 404 uniforme para quem não é a Fundadora (não revela que existem). */
export const fundadoraObrigatoria: MiddlewareHandler<{
  Bindings: Env;
  Variables: Variaveis;
}> = async (c, next) => {
  if (!(await ehFundadora(c.env.DB, c.get('usuario').id)))
    return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
  await next();
};

const Corpo = z.object({ codigo: z.string().min(1).max(200) }).strict();

/**
 * Reivindicação única da Fundadora: a pessoa JÁ AUTENTICADA informa o código secreto (segredo
 * `CODIGO_FUNDADORA`, ≥ 24 caracteres, cadastrado no painel da Cloudflare). Vale uma vez: depois que a
 * linha existe, a rota recusa. Não depende do e-mail, não cria conta e não mexe em senha nem sessão.
 */
export function registrarRotasFundadora(
  app: Hono<{ Bindings: Env; Variables: Variaveis }>,
  autenticado: MiddlewareHandler<{ Bindings: Env; Variables: Variaveis }>,
  permissao: (p: Permissao) => MiddlewareHandler<{ Bindings: Env; Variables: Variaveis }>,
  relogio: () => number,
): void {
  registrarRotasFundadoraRecuperacao(app, relogio);
  app.post('/api/fundadora/reivindicar', autenticado, permissao('sessao:ler'), async (c: C) => {
    const segredo = (c.env.CODIGO_FUNDADORA ?? '').trim();
    if (segredo.length < 24 || new Set(segredo).size < 12)
      return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
    const u = c.get('usuario');
    const agora = relogio();
    const db = c.env.DB;
    for (const [acao, origem, limite] of [
      ['fundadora', u.id, 5],
      ['fundadora-global', 'global', 20],
    ] as const)
      if (!(await permitirTentativa(db, { acao, origem, limite, janelaMs: 3_600_000, agora })))
        return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const b = Corpo.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const [a, h] = await Promise.all([hashDe(b.data.codigo.trim()), hashDe(segredo)]);
    let dif = a.length ^ h.length;
    for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ (h.charCodeAt(i) || 0);
    if (dif !== 0) return c.json({ erro: 'CODIGO_INVALIDO' }, 403);
    // Só a proprietária ativa de uma empresa pode ser Fundadora; o INSERT é atômico e único.
    const [ins] = await db.batch([
      db
        .prepare(
          `INSERT OR IGNORE INTO fundadora (usuario_id, designada_em)
           SELECT id, ? FROM usuarios WHERE id = ? AND perfil = 'proprietaria' AND ativo = 1`,
        )
        .bind(agora, u.id),
    ]);
    if ((ins?.meta?.changes ?? 0) !== 1) return c.json({ erro: 'FUNDADORA_JA_DEFINIDA' }, 409);
    // O tema próprio vale só para a empresa Encanta Doces declarada por id; designar uma conta nunca
    // transforma a empresa dela em Encanta Doces.
    if ((c.env.ENCANTA_EMPRESA_ID ?? '') !== '' && c.env.ENCANTA_EMPRESA_ID === u.empresaId)
      await db.prepare(`UPDATE empresas SET tema = 'encanta' WHERE id = ?`).bind(u.empresaId).run();
    await db
      .prepare(
        `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, fonte)
         VALUES (?, ?, 'usuario', ?, 'fundadora.designada', 'usuario', ?, 'acesso')`,
      )
      .bind(novoId(), agora, u.id, u.id)
      .run();
    c.header('cache-control', 'no-store');
    return c.json({ ok: true, fundadora: true }, 201);
  });
}
