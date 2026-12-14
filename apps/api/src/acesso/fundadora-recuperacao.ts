import type { Context, Hono } from 'hono';
import { z } from 'zod';
import type { Configuracao, Env } from '../config';
import type { PrincipalUsuario } from '../auth/rbac';
import { permitirTentativa } from './limitador';
import { hashDe, novoId } from './nucleo';
import { gerarCredencialDeSenha, validarSenhaNova } from './senha';
import { cookieDeSessao, criarSessao, revogarSessoesDoUsuario } from './sessao';

type Variaveis = { config: Configuracao; usuario: PrincipalUsuario };
type C = Context<{ Bindings: Env; Variables: Variaveis }>;

const Email = z.string().trim().toLowerCase().email().max(254);
const Situacao = z.object({ codigo: z.string().min(1).max(200), email: Email }).strict();
const Recuperar = z
  .object({
    codigo: z.string().min(1).max(200),
    email: Email,
    senha: z.string().max(300),
    /** Vínculo explícito: o destino é SEMPRE o id configurado em ENCANTA_EMPRESA_ID (nunca digitado). */
    vincular_encanta: z.boolean().optional(),
    /** Desativa (sem apagar) outras proprietárias da empresa de destino e encerra as sessões delas. */
    desativar_outras: z.boolean().optional(),
  })
  .strict();

const mascara = (e: string): string => e.replace(/^(.).*@(.).*(\..+)$/, '$1***@$2***$3');

/**
 * Recuperação e vínculo da Fundadora SEM painel e SEM e-mail: a prova de identidade é o código secreto
 * `CODIGO_FUNDADORA` (≥ 24 caracteres), que só quem controla o painel da Cloudflare consegue cadastrar.
 * Nada aqui é decidido pelo e-mail digitado: ele só aponta a conta; a Fundadora é sempre o id interno.
 */
export function registrarRotasFundadoraRecuperacao(
  app: Hono<{ Bindings: Env; Variables: Variaveis }>,
  relogio: () => number,
): void {
  const naoEncontrado = (c: C) => c.json({ erro: 'NAO_ENCONTRADO' }, 404);

  /** Valida configuração, limites e o código (comparação sem atalho). Devolve null se aprovado. */
  async function portao(c: C, codigo: string, agora: number): Promise<Response | null> {
    const segredo = (c.env.CODIGO_FUNDADORA ?? '').trim();
    if (!c.get('config').acessoWeb || segredo.length < 24 || new Set(segredo).size < 12)
      return naoEncontrado(c);
    const ip = c.req.header('cf-connecting-ip') ?? 'local';
    for (const [acao, origem, limite] of [
      ['fundadora-rec-ip', ip, 5],
      ['fundadora-rec-global', 'global', 15],
    ] as const)
      if (
        !(await permitirTentativa(c.env.DB, { acao, origem, limite, janelaMs: 3_600_000, agora }))
      )
        return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const [a, h] = await Promise.all([hashDe(codigo.trim()), hashDe(segredo)]);
    let dif = a.length ^ h.length;
    for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ (h.charCodeAt(i) || 0);
    return dif === 0 ? null : c.json({ erro: 'CODIGO_INVALIDO' }, 403);
  }

  /** A conta-alvo: a Fundadora já designada ou, se ninguém foi designada, a proprietária ativa com o e-mail. */
  async function alvoDe(db: D1Database, email: string) {
    const f = await db
      .prepare(
        `SELECT u.id, u.identificador, u.empresa_id, u.ativo, u.perfil FROM fundadora f JOIN usuarios u ON u.id = f.usuario_id`,
      )
      .first<{
        id: string;
        identificador: string;
        empresa_id: string;
        ativo: number;
        perfil: string;
      }>();
    if (f) return f.identificador.toLowerCase() === email ? { ...f, fundadora: true } : null;
    const u = await db
      .prepare(
        `SELECT id, identificador, empresa_id, ativo, perfil FROM usuarios WHERE lower(identificador) = ? AND perfil = 'proprietaria' AND ativo = 1`,
      )
      .bind(email)
      .first<{
        id: string;
        identificador: string;
        empresa_id: string;
        ativo: number;
        perfil: string;
      }>();
    return u ? { ...u, fundadora: false } : null;
  }

  // Pedido de redefinição da cliente: só registra que ela pediu (a Fundadora vê no painel, confere a
  // identidade fora do sistema e emite o código). Resposta SEMPRE igual: não revela se a conta existe.
  app.post('/api/acesso/senha/solicitar', async (c: C) => {
    if (!c.get('config').acessoWeb) return naoEncontrado(c);
    const agora = relogio();
    const db = c.env.DB;
    const b = z
      .object({ email: Email })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const ip = c.req.header('cf-connecting-ip') ?? 'local';
    for (const [acao, origem, limite] of [
      ['solicitar-ip', ip, 5],
      ['solicitar-global', 'global', 60],
      ['solicitar-email', b.data.email, 3],
    ] as const)
      if (!(await permitirTentativa(db, { acao, origem, limite, janelaMs: 3_600_000, agora })))
        return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    await db
      .prepare(
        `INSERT INTO pedidos_redefinicao (usuario_id, pedido_em)
         SELECT id, ? FROM usuarios
          WHERE lower(identificador) = ? AND ativo = 1
            AND NOT EXISTS (SELECT 1 FROM fundadora f WHERE f.usuario_id = usuarios.id)
         ON CONFLICT (usuario_id) DO UPDATE SET pedido_em = excluded.pedido_em`,
      )
      .bind(agora, b.data.email)
      .run();
    c.header('cache-control', 'no-store');
    return c.json({ ok: true });
  });

  // Consulta SOMENTE de leitura: situação da conta e da empresa Encanta Doces, antes de qualquer vínculo.
  app.post('/api/fundadora/situacao', async (c: C) => {
    const agora = relogio();
    const b = Situacao.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const barrado = await portao(c, b.data.codigo, agora);
    if (barrado) return barrado;
    const db = c.env.DB;
    const alvo = await alvoDe(db, b.data.email);
    const destino = (c.env.ENCANTA_EMPRESA_ID ?? '').trim();
    const emp = destino
      ? await db
          .prepare(`SELECT id, nome, tema FROM empresas WHERE id = ?`)
          .bind(destino)
          .first<{ id: string; nome: string | null; tema: string }>()
      : null;
    const pessoas = emp
      ? (
          await db
            .prepare(`SELECT id, identificador, perfil, ativo FROM usuarios WHERE empresa_id = ?`)
            .bind(emp.id)
            .all<{ id: string; identificador: string; perfil: string; ativo: number }>()
        ).results.map((p) => ({
          id: p.id,
          email: mascara(p.identificador),
          perfil: p.perfil,
          ativo: p.ativo === 1,
          e_a_conta: alvo?.id === p.id,
        }))
      : [];
    c.header('cache-control', 'no-store');
    return c.json({
      conta: alvo
        ? {
            encontrada: true,
            fundadora: alvo.fundadora,
            empresa_atual: alvo.empresa_id,
            ja_na_encanta: emp !== null && alvo.empresa_id === emp.id,
          }
        : { encontrada: false },
      encanta: emp
        ? { configurada: true, id: emp.id, nome: emp.nome, tema: emp.tema, pessoas }
        : { configurada: destino !== '', encontrada: false },
    });
  });

  app.post('/api/fundadora/recuperar', async (c: C) => {
    const agora = relogio();
    const b = Recuperar.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const barrado = await portao(c, b.data.codigo, agora);
    if (barrado) return barrado;
    const motivo = validarSenhaNova(b.data.senha, b.data.email);
    if (motivo) return c.json({ erro: motivo }, 422);
    const db = c.env.DB;
    const alvo = await alvoDe(db, b.data.email);
    if (!alvo) return c.json({ erro: 'RECUPERACAO_INDISPONIVEL' }, 409);
    const destino = (c.env.ENCANTA_EMPRESA_ID ?? '').trim();
    let vincular = false;
    if (b.data.vincular_encanta === true) {
      // Só o id declarado pela Fundadora no ambiente; a existência é conferida antes de qualquer escrita.
      if (destino === '') return c.json({ erro: 'EMPRESA_NAO_AUTORIZADA' }, 409);
      const existe = await db
        .prepare(`SELECT 1 AS ok FROM empresas WHERE id = ?`)
        .bind(destino)
        .first();
      if (!existe) return c.json({ erro: 'EMPRESA_NAO_ENCONTRADA' }, 409);
      vincular = true;
    }
    const outras =
      vincular && b.data.desativar_outras === true
        ? (
            await db
              .prepare(
                `SELECT id FROM usuarios WHERE empresa_id = ? AND perfil = 'proprietaria' AND ativo = 1 AND id <> ?`,
              )
              .bind(destino, alvo.id)
              .all<{ id: string }>()
          ).results.map((r) => r.id)
        : [];
    const cred = await gerarCredencialDeSenha(b.data.senha);
    const aud = (acao: string, entidadeId: string, antes: string | null, depois: string | null) =>
      db
        .prepare(
          `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, antes, depois, fonte)
           VALUES (?, ?, 'sistema', 'fundadora-recuperacao', ?, 'usuario', ?, ?, ?, 'acesso')`,
        )
        .bind(novoId(), agora, acao, entidadeId, antes, depois);
    const ops = [
      db
        .prepare(
          `INSERT INTO credenciais_senha (usuario_id, salt, hash, iteracoes, definida_em, trocada_em)
           VALUES (?1, ?2, ?3, ?4, ?5, ?5)
           ON CONFLICT (usuario_id) DO UPDATE SET salt = ?2, hash = ?3, iteracoes = ?4, trocada_em = ?5`,
        )
        .bind(alvo.id, cred.salt, cred.hash, cred.iteracoes, agora),
      db
        .prepare(`INSERT OR IGNORE INTO fundadora (usuario_id, designada_em) VALUES (?, ?)`)
        .bind(alvo.id, agora),
      aud('fundadora.senha_redefinida', alvo.id, null, null),
    ];
    if (vincular) {
      ops.push(
        db.prepare(`UPDATE usuarios SET empresa_id = ? WHERE id = ?`).bind(destino, alvo.id),
        db.prepare(`UPDATE empresas SET tema = 'encanta' WHERE id = ?`).bind(destino),
        // `antes` guarda a empresa anterior: é o que permite reverter o vínculo.
        aud('fundadora.vinculada_empresa', alvo.id, alvo.empresa_id, destino),
      );
      for (const o of outras)
        ops.push(
          db.prepare(`UPDATE usuarios SET ativo = 0 WHERE id = ?`).bind(o),
          aud('fundadora.outra_proprietaria_desativada', o, '1', '0'),
        );
    }
    await db.batch(ops);
    for (const id of [alvo.id, ...outras])
      await revogarSessoesDoUsuario(db, { usuarioId: id, motivo: 'senha-recuperada', agora });
    const sessao = await criarSessao(db, {
      usuarioId: alvo.id,
      credencialId: null,
      aparelho: 'Navegador',
      agora,
    });
    c.header('set-cookie', cookieDeSessao(c.get('config').acessoWeb!, sessao.token));
    c.header('cache-control', 'no-store');
    return c.json({ ok: true, fundadora: true, vinculada: vincular, desativadas: outras.length });
  });
}
