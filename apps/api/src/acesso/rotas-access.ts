import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { buscarChavesDoAccess, verificarJwtAccess, type BuscarChaves } from '../auth/access';
import type { PrincipalUsuario } from '../auth/rbac';
import type { Configuracao, Env } from '../config';
import {
  acessoVale,
  desvincularCompra,
  vincularCompra,
  type EstadoCompra,
} from '../hotmart/webhook';
import { normalizarNome } from '../http/nome-exibicao';
import { permitirTentativa } from './limitador';
import { novoId } from './nucleo';
import { cookieDeSessao, criarSessao, type SessaoWeb } from './sessao';

type Variaveis = { config: Configuracao; usuario: PrincipalUsuario; sessaoWeb?: SessaoWeb };
type C = Context<{ Bindings: Env; Variables: Variaveis }>;

export type IdentidadeAccess = { email: string; sub: string; iss: string };

const Nome = z
  .string()
  .transform((v) => v.normalize('NFC').replace(/\s+/g, ' ').trim())
  .pipe(
    z
      .string()
      .min(3)
      .max(120)
      .regex(/^[\p{L}][\p{L}\p{M} '’.-]*$/u),
  );
const NomeEmpresa = z
  .string()
  .transform((v) => v.normalize('NFC').replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(2).max(80));
const CorpoConcluir = z
  .object({ nome: Nome, empresa: NomeEmpresa.optional(), manter: z.boolean().optional() })
  .strict();

const ipDe = (c: C) => c.req.header('cf-connecting-ip') ?? 'local';

/** Valida o JWT do Access NO SERVIDOR (assinatura, emissor, audiência, validade, assunto e e-mail). */
export async function identidadeDoAccess(
  c: { req: { header(n: string): string | undefined } },
  cfg: Configuracao,
  buscarChaves: BuscarChaves,
  agoraMs: number,
): Promise<IdentidadeAccess | null> {
  const a = cfg.accessIdentidade;
  if (!a) return null;
  const r = await verificarJwtAccess(
    c.req.header('cf-access-jwt-assertion'),
    { teamDomain: a.teamDomain, aud: a.aud },
    buscarChaves,
    agoraMs,
    true,
  );
  return r.ok ? { email: r.email, sub: r.sub, iss: r.iss } : null;
}

export async function usuarioDaIdentidade(
  db: D1Database,
  i: Pick<IdentidadeAccess, 'sub' | 'iss'>,
): Promise<{ usuarioId: string } | null> {
  const r = await db
    .prepare(
      `SELECT i.usuario_id AS id FROM identidades_access i JOIN usuarios u ON u.id = i.usuario_id
        WHERE i.emissor = ? AND i.assunto = ? AND u.ativo = 1`,
    )
    .bind(i.iss, i.sub)
    .first<{ id: string }>();
  return r ? { usuarioId: r.id } : null;
}

/** Compra aprovada e vigente, ainda sem conta, do mesmo ambiente (teste × real), para o e-mail verificado. */
async function compraPendente(c: C, db: D1Database, email: string, agora: number) {
  const { results } = await db
    .prepare(
      `SELECT id, email, estado, acesso_ate, empresa_id, teste FROM hotmart_compras
        WHERE lower(email) = ? AND empresa_id IS NULL ORDER BY atualizado_em DESC LIMIT 5`,
    )
    .bind(email)
    .all<{
      id: string;
      email: string;
      estado: EstadoCompra;
      acesso_ate: number | null;
      empresa_id: string | null;
      teste: number;
    }>();
  const modoTeste = c.env.HOTMART_MODO_TESTE === '1';
  return (
    results.find(
      (r) => acessoVale(r.estado, r.acesso_ate, agora) && (r.teste === 1) === modoTeste,
    ) ?? null
  );
}

async function auditar(db: D1Database, agora: number, acao: string, usuarioId: string) {
  await db
    .prepare(
      `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, fonte, motivo)
       VALUES (?, ?, 'sistema', 'cloudflare-access', ?, 'usuario', ?, 'acesso', NULL)`,
    )
    .bind(novoId(), agora, acao, usuarioId)
    .run();
}

/**
 * Entrada pela identidade individual do Cloudflare Access (aditiva ao modo `sessao`; sem senha, código ou
 * Passkey do Grimorium). O vínculo é (emissor, assunto) → ID interno do usuário. O e-mail do token (já
 * verificado pelo Access) só serve para o PRIMEIRO vínculo de uma conta existente e para localizar a compra
 * Hotmart de quem ainda não tem conta; permissões e empresa vêm sempre do banco, nunca do e-mail.
 */
export function registrarRotasAccess(
  app: Hono<{ Bindings: Env; Variables: Variaveis }>,
  relogio: () => number,
  buscarChaves: BuscarChaves = buscarChavesDoAccess,
): void {
  const ligado = (c: C) => !!c.get('config').accessIdentidade && !!c.get('config').acessoWeb;
  const negar = (c: C) => c.json({ erro: 'ACCESS_INVALIDO' }, 401);

  app.post('/api/acesso/access/entrar', async (c) => {
    if (!ligado(c)) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
    const cfg = c.get('config');
    const agora = relogio();
    const db = c.env.DB;
    c.header('cache-control', 'no-store');
    if (
      !(await permitirTentativa(db, {
        acao: 'access-entrar-ip',
        origem: ipDe(c),
        limite: 60,
        janelaMs: 3_600_000,
        agora,
      }))
    )
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const id = await identidadeDoAccess(c, cfg, buscarChaves, agora);
    if (!id) return negar(c);

    let usuarioId = (await usuarioDaIdentidade(db, id))?.usuarioId ?? null;
    if (!usuarioId) {
      // Primeiro acesso desta identidade: só vincula se o e-mail verificado aponta para UMA conta ativa que
      // ainda não tem outra identidade Access. Nada é criado por e-mail e nenhum perfil é concedido aqui.
      const { results } = await db
        .prepare(
          `SELECT u.id AS id, (SELECT 1 FROM identidades_access i WHERE i.usuario_id = u.id) AS ligada
             FROM usuarios u WHERE lower(u.identificador) = ? AND u.ativo = 1 LIMIT 2`,
        )
        .bind(id.email)
        .all<{ id: string; ligada: number | null }>();
      if (results.length > 1) return c.json({ erro: 'SEM_LICENCA' }, 403);
      const u = results[0];
      if (u) {
        if (u.ligada) return c.json({ erro: 'IDENTIDADE_DIVERGENTE' }, 403);
        try {
          await db
            .prepare(
              `INSERT INTO identidades_access (id, emissor, assunto, usuario_id, criado_em, ultimo_uso_em)
               VALUES (?, ?, ?, ?, ?, ?)`,
            )
            .bind(novoId(), id.iss, id.sub, u.id, agora, agora)
            .run();
        } catch {
          return c.json({ erro: 'IDENTIDADE_DIVERGENTE' }, 403);
        }
        await auditar(db, agora, 'acesso.access.vinculo', u.id);
        usuarioId = u.id;
      } else {
        const compra = await compraPendente(c, db, id.email, agora);
        if (!compra) return c.json({ erro: 'SEM_LICENCA' }, 403);
        return c.json({ ok: true, estado: 'onboarding', email: id.email });
      }
    }
    await db
      .prepare(`UPDATE identidades_access SET ultimo_uso_em = ? WHERE emissor = ? AND assunto = ?`)
      .bind(agora, id.iss, id.sub)
      .run();
    const sessao = await criarSessao(db, {
      usuarioId,
      credencialId: null,
      aparelho: 'Cloudflare Access',
      agora,
      lembrar: false,
    });
    c.header('set-cookie', cookieDeSessao(cfg.acessoWeb!, sessao.token, false));
    return c.json({ ok: true, estado: 'entrou' });
  });

  // Onboarding de quem comprou: nome e empresa. O e-mail e o assunto vêm SÓ do JWT verificado; a compra, do banco.
  app.post('/api/acesso/access/concluir', async (c) => {
    if (!ligado(c)) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
    const cfg = c.get('config');
    const agora = relogio();
    const db = c.env.DB;
    c.header('cache-control', 'no-store');
    if (
      !(await permitirTentativa(db, {
        acao: 'access-concluir-ip',
        origem: ipDe(c),
        limite: 15,
        janelaMs: 3_600_000,
        agora,
      }))
    )
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const id = await identidadeDoAccess(c, cfg, buscarChaves, agora);
    if (!id) return negar(c);
    const b = CorpoConcluir.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    if (await usuarioDaIdentidade(db, id)) return c.json({ erro: 'CONTA_JA_EXISTE' }, 409);
    const existe = await db
      .prepare(`SELECT 1 AS x FROM usuarios WHERE lower(identificador) = ?`)
      .bind(id.email)
      .first();
    if (existe) return c.json({ erro: 'EMAIL_JA_CADASTRADO' }, 409);
    const compra = await compraPendente(c, db, id.email, agora);
    if (!compra) return c.json({ erro: 'SEM_LICENCA' }, 403);
    const empresaId = novoId();
    const usuarioId = novoId();
    if (!(await vincularCompra(db, { compraId: compra.id, empresaId, usuarioId, agora })))
      return c.json({ erro: 'SEM_LICENCA' }, 403);
    const primeiro = normalizarNome(b.data.nome.split(/\s+/)[0] ?? '');
    try {
      await db.batch([
        db
          .prepare(`INSERT INTO empresas (id, nome, ficticia, criado_em) VALUES (?, ?, 0, ?)`)
          .bind(empresaId, b.data.empresa ?? 'Minha empresa', agora),
        db
          .prepare(
            `INSERT INTO usuarios (id, empresa_id, identificador, perfil, ativo, criado_em, autocadastro)
             VALUES (?, ?, ?, 'proprietaria', 1, ?, 1)`,
          )
          .bind(usuarioId, empresaId, id.email, agora),
        db
          .prepare(
            `INSERT INTO identidades_access (id, emissor, assunto, usuario_id, criado_em, ultimo_uso_em)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .bind(novoId(), id.iss, id.sub, usuarioId, agora, agora),
        db
          .prepare(
            `INSERT INTO perfil_pessoa (usuario_id, nome_completo, atualizado_em) VALUES (?, ?, ?)`,
          )
          .bind(usuarioId, b.data.nome, agora),
        ...(typeof primeiro === 'string'
          ? [
              db
                .prepare(
                  `INSERT INTO preferencias_usuario (usuario_id, nome_exibicao, atualizado_em) VALUES (?, ?, ?)`,
                )
                .bind(usuarioId, primeiro, agora),
            ]
          : []),
      ]);
    } catch {
      await desvincularCompra(db, compra.id);
      return c.json({ erro: 'EMAIL_JA_CADASTRADO' }, 409);
    }
    const sessao = await criarSessao(db, {
      usuarioId,
      credencialId: null,
      aparelho: 'Cloudflare Access',
      agora,
      lembrar: false,
    });
    await auditar(db, agora, 'acesso.access.cadastro', usuarioId);
    c.header('set-cookie', cookieDeSessao(cfg.acessoWeb!, sessao.token, false));
    return c.json({ ok: true, estado: 'entrou' }, 201);
  });
}
