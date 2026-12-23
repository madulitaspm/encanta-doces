import type { Context, Hono } from 'hono';
import { z } from 'zod';
import type { PrincipalUsuario } from '../auth/rbac';
import type { Configuracao, Env } from '../config';
import { emailDeRecuperacao, enviarEmail, transporteConfigurado } from '../email/transporte';
import { enviarLinkDeCadastro } from '../hotmart/link-cadastro';
import {
  acessoVale,
  desvincularCompra,
  vincularCompra,
  type EstadoCompra,
} from '../hotmart/webhook';
import { normalizarNome } from '../http/nome-exibicao';
import {
  consultarLink,
  consumirLink,
  criarLink,
  reabrirLink,
  revogarLink,
  revogarLinksDoUsuario,
  TokenDeLink,
} from './links';
import { permitirTentativa } from './limitador';
import { hashDe, novoId } from './nucleo';
import { gerarCredencialDeSenha, validarSenhaNova } from './senha';
import { cookieDeSessao, criarSessao, revogarSessoesDoUsuario, type SessaoWeb } from './sessao';

type Variaveis = { config: Configuracao; usuario: PrincipalUsuario; sessaoWeb?: SessaoWeb };
type C = Context<{ Bindings: Env; Variables: Variaveis }>;

const Email = z.string().trim().toLowerCase().email().max(254);
const Token = z.string().regex(TokenDeLink);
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
const CorpoEsqueci = z.object({ email: Email }).strict();
const CorpoNovaSenha = z
  .object({ token: Token, senha: z.string().max(300), manter: z.boolean().optional() })
  .strict();
const CorpoVerificar = z.object({ token: Token }).strict();
const CorpoConcluir = z
  .object({
    token: Token,
    nome: Nome,
    empresa: NomeEmpresa.optional(),
    senha: z.string().max(300),
    manter: z.boolean().optional(),
  })
  .strict();

const ipDe = (c: C) => c.req.header('cf-connecting-ip') ?? 'local';
const invalido = (c: C) => c.json({ erro: 'LINK_INVALIDO' }, 404);

async function auditar(db: D1Database, agora: number, acao: string, entidadeId: string) {
  await db
    .prepare(
      `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, fonte, motivo)
       VALUES (?, ?, 'sistema', 'links-por-email', ?, 'usuario', ?, 'acesso', NULL)`,
    )
    .bind(novoId(), agora, acao, entidadeId)
    .run();
}

async function limites(
  c: C,
  db: D1Database,
  agora: number,
  regras: readonly (readonly [string, string, number, number])[],
): Promise<boolean> {
  for (const [acao, origem, limite, janelaMs] of regras)
    if (!(await permitirTentativa(db, { acao, origem, limite, janelaMs, agora }))) return false;
  return true;
}

/**
 * Jornada pública sem códigos: o e-mail só leva um link seguro (uso único, expira); quem tem o link define
 * a senha. Nenhuma rota concede acesso ou troca senha só pelo e-mail digitado. Respostas neutras onde há
 * risco de enumeração de contas.
 */
export function registrarRotasLinks(
  app: Hono<{ Bindings: Env; Variables: Variaveis }>,
  relogio: () => number,
  buscar: typeof fetch = fetch,
): void {
  const web = (c: C) => c.get('config').acessoWeb;

  // "Esqueci minha senha": resposta SEMPRE igual; só quem controla a caixa de e-mail recebe o link.
  app.post('/api/acesso/senha/esqueci', async (c) => {
    const cfg = web(c);
    if (!cfg) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
    const agora = relogio();
    const db = c.env.DB;
    const b = CorpoEsqueci.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const chave = await hashDe(b.data.email);
    if (
      !(await limites(c, db, agora, [
        ['esqueci-ip', ipDe(c), 6, 3_600_000],
        ['esqueci-email', chave, 3, 3_600_000],
        ['esqueci-global', 'global', 300, 86_400_000],
      ]))
    )
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const u = await db
      .prepare(
        `SELECT id FROM usuarios WHERE lower(identificador) = ? AND ativo = 1 AND instr(identificador, '@') > 0`,
      )
      .bind(b.data.email)
      .first<{ id: string }>();
    if (u && transporteConfigurado(c.env)) {
      const { id, token } = await criarLink(db, { tipo: 'recuperacao', usuarioId: u.id, agora });
      const r = await enviarEmail(
        c.env,
        emailDeRecuperacao(b.data.email, `${cfg.origem}/nova-senha#${token}`, 60),
        buscar,
      );
      if (!r.ok) await revogarLink(db, id, agora);
      else await auditar(db, agora, 'acesso.recuperacao.link_enviado', u.id);
    }
    c.header('cache-control', 'no-store');
    return c.json({ ok: true }, 202);
  });

  // Nova senha pelo link: consome o token de forma atômica, troca a senha, encerra as demais sessões.
  app.post('/api/acesso/senha/nova', async (c) => {
    const cfg = web(c);
    if (!cfg) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
    const agora = relogio();
    const db = c.env.DB;
    if (!(await limites(c, db, agora, [['nova-senha-ip', ipDe(c), 15, 3_600_000]])))
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const b = CorpoNovaSenha.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const link = await consultarLink(db, b.data.token, 'recuperacao', agora);
    if (!link?.usuario_id) return invalido(c);
    const u = await db
      .prepare(`SELECT id, identificador FROM usuarios WHERE id = ? AND ativo = 1`)
      .bind(link.usuario_id)
      .first<{ id: string; identificador: string }>();
    if (!u) return invalido(c);
    const motivo = validarSenhaNova(b.data.senha, u.identificador);
    if (motivo) return c.json({ erro: motivo }, 422); // o link continua aberto para nova tentativa
    if (!(await consumirLink(db, link.id, agora))) return invalido(c);
    const cred = await gerarCredencialDeSenha(b.data.senha);
    await db
      .prepare(
        `INSERT INTO credenciais_senha (usuario_id, salt, hash, iteracoes, definida_em)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT (usuario_id) DO UPDATE SET salt = ?2, hash = ?3, iteracoes = ?4, trocada_em = ?5`,
      )
      .bind(u.id, cred.salt, cred.hash, cred.iteracoes, agora)
      .run();
    await revogarLinksDoUsuario(db, u.id, agora);
    await revogarSessoesDoUsuario(db, { usuarioId: u.id, motivo: 'senha-redefinida', agora });
    const sessao = await criarSessao(db, {
      usuarioId: u.id,
      credencialId: null,
      aparelho: 'Navegador',
      agora,
      lembrar: b.data.manter === true,
    });
    await auditar(db, agora, 'acesso.senha.redefinida_por_link', u.id);
    c.header('set-cookie', cookieDeSessao(cfg, sessao.token, b.data.manter === true));
    c.header('cache-control', 'no-store');
    return c.json({ ok: true });
  });

  // Mostra à pessoa para qual e-mail o link vale (sem consumir). Resposta única para qualquer defeito do link.
  app.post('/api/acesso/cadastro/verificar', async (c) => {
    if (!web(c)) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
    const agora = relogio();
    const db = c.env.DB;
    if (!(await limites(c, db, agora, [['cadastro-link-ip', ipDe(c), 30, 3_600_000]])))
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const b = CorpoVerificar.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const compra = await compraDoLink(c, db, b.data.token, agora);
    c.header('cache-control', 'no-store');
    return compra ? c.json({ ok: true, email: compra.email }) : invalido(c);
  });

  // Conclui o cadastro: senha + nome + empresa. O e-mail vem SEMPRE da compra, nunca do que a pessoa digita.
  app.post('/api/acesso/cadastro/concluir', async (c) => {
    const cfg = web(c);
    if (!cfg) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
    const agora = relogio();
    const db = c.env.DB;
    if (!(await limites(c, db, agora, [['cadastro-concluir-ip', ipDe(c), 15, 3_600_000]])))
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const b = CorpoConcluir.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const compra = await compraDoLink(c, db, b.data.token, agora);
    if (!compra) return invalido(c);
    const motivo = validarSenhaNova(b.data.senha, compra.email);
    if (motivo) return c.json({ erro: motivo }, 422);
    const existe = await db
      .prepare(`SELECT 1 AS x FROM usuarios WHERE lower(identificador) = ?`)
      .bind(compra.email)
      .first();
    if (existe) return c.json({ erro: 'EMAIL_JA_CADASTRADO' }, 409);
    if (!(await consumirLink(db, compra.linkId, agora))) return invalido(c);
    const empresaId = novoId();
    const usuarioId = novoId();
    if (!(await vincularCompra(db, { compraId: compra.id, empresaId, usuarioId, agora }))) {
      return invalido(c);
    }
    const cred = await gerarCredencialDeSenha(b.data.senha);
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
          .bind(usuarioId, empresaId, compra.email, agora),
        db
          .prepare(
            `INSERT INTO credenciais_senha (usuario_id, salt, hash, iteracoes, definida_em) VALUES (?, ?, ?, ?, ?)`,
          )
          .bind(usuarioId, cred.salt, cred.hash, cred.iteracoes, agora),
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
      await reabrirLink(db, compra.linkId);
      return c.json({ erro: 'EMAIL_JA_CADASTRADO' }, 409);
    }
    const sessao = await criarSessao(db, {
      usuarioId,
      credencialId: null,
      aparelho: 'Navegador',
      agora,
      lembrar: b.data.manter === true,
    });
    await auditar(db, agora, 'acesso.cadastro_por_link', usuarioId);
    c.header('set-cookie', cookieDeSessao(cfg, sessao.token, b.data.manter === true));
    c.header('cache-control', 'no-store');
    return c.json({ ok: true, perfil: 'proprietaria' }, 201);
  });

  // "Não recebi meu link": resposta SEMPRE igual; só reenvia ao e-mail da própria compra aprovada.
  app.post('/api/acesso/cadastro/reenviar', async (c) => {
    if (!web(c)) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
    const agora = relogio();
    const db = c.env.DB;
    const b = CorpoEsqueci.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const chave = await hashDe(b.data.email);
    if (
      !(await limites(c, db, agora, [
        ['reenviar-ip', ipDe(c), 6, 3_600_000],
        ['reenviar-email', chave, 3, 3_600_000],
        ['reenviar-global', 'global', 300, 86_400_000],
      ]))
    )
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const compra = await db
      .prepare(
        `SELECT id FROM hotmart_compras WHERE email = ? AND empresa_id IS NULL ORDER BY atualizado_em DESC LIMIT 1`,
      )
      .bind(b.data.email)
      .first<{ id: string }>();
    if (compra) await enviarLinkDeCadastro(c.env, db, compra.id, agora, { reenviar: true, buscar });
    c.header('cache-control', 'no-store');
    return c.json({ ok: true }, 202);
  });
}

/** Link de cadastro ABERTO + compra ainda aprovada, sem conta e do mesmo ambiente (teste × real). */
async function compraDoLink(c: C, db: D1Database, token: string, agora: number) {
  const link = await consultarLink(db, token, 'cadastro', agora);
  if (!link?.compra_id) return null;
  const compra = await db
    .prepare(
      `SELECT id, email, estado, acesso_ate, empresa_id, teste FROM hotmart_compras WHERE id = ?`,
    )
    .bind(link.compra_id)
    .first<{
      id: string;
      email: string | null;
      estado: EstadoCompra;
      acesso_ate: number | null;
      empresa_id: string | null;
      teste: number;
    }>();
  if (
    !compra?.email ||
    compra.empresa_id !== null ||
    !acessoVale(compra.estado, compra.acesso_ate, agora) ||
    (compra.teste === 1) !== (c.env.HOTMART_MODO_TESTE === '1')
  )
    return null;
  return { id: compra.id, email: compra.email.toLowerCase(), linkId: link.id };
}
