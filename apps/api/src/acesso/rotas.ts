import type { Context, Hono, MiddlewareHandler } from 'hono';
import type { Permissao } from '../auth/rbac';
import { z } from 'zod';
import type { Configuracao, Env } from '../config';
import type { PrincipalUsuario } from '../auth/rbac';
import {
  consultarConvite,
  consumirConvite,
  emitirConvite,
  revogarConvitesDoUsuario,
} from './convites';
import { criarDesafio, reivindicarDesafio } from './desafios';
import { permitirTentativa } from './limitador';
import { LIMITES, novoId, PRAZOS, aleatorio } from './nucleo';
import {
  desafioDaResposta,
  opcoesDeEntrada,
  opcoesDeRegistro,
  verificarEntrada,
  verificarRegistro,
} from './passkey';
import {
  cookieDeSessao,
  cookieLimpo,
  criarSessao,
  revogarSessao,
  revogarSessoesDoUsuario,
  type SessaoWeb,
} from './sessao';

type Variaveis = { config: Configuracao; usuario: PrincipalUsuario; sessaoWeb?: SessaoWeb };
type C = Context<{ Bindings: Env; Variables: Variaveis }>;

const Aparelho = z.string().trim().min(1).max(60);
const Convite = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const CorpoRegistroOpcoes = z.object({ convite: Convite, aparelho: Aparelho }).strict();
const CorpoRegistro = z
  .object({ convite: Convite, aparelho: Aparelho, resposta: z.record(z.unknown()) })
  .strict();
const CorpoEntrada = z.object({ resposta: z.record(z.unknown()) }).strict();
const CorpoNovoConvite = z
  .object({
    identificador: z
      .string()
      .regex(/^[\w.-]{1,64}$/)
      .optional(),
  })
  .strict();

const naoEncontrado = (c: C) => c.json({ erro: 'NAO_ENCONTRADO' }, 404);
const recusado = (c: C) => c.json({ erro: 'NAO_AUTENTICADO' }, 401);

async function auditar(
  db: D1Database,
  p: {
    atorTipo: 'usuario' | 'sistema';
    atorId: string;
    acao: string;
    entidade: string;
    entidadeId: string;
    agora: number;
    motivo?: string;
  },
): Promise<void> {
  // Auditoria imutável: SOMENTE ids e nomes de ação. Nunca token, convite, desafio ou chave.
  await db
    .prepare(
      `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, fonte, motivo)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'acesso', ?)`,
    )
    .bind(
      novoId(),
      p.agora,
      p.atorTipo,
      p.atorId,
      p.acao,
      p.entidade,
      p.entidadeId,
      p.motivo ?? null,
    )
    .run();
}

const ipDe = (c: C): string => c.req.header('cf-connecting-ip') ?? 'local';

export function registrarRotasAcesso(
  app: Hono<{ Bindings: Env; Variables: Variaveis }>,
  autenticado: MiddlewareHandler<{ Bindings: Env; Variables: Variaveis }>,
  permissao: (p: Permissao) => MiddlewareHandler<{ Bindings: Env; Variables: Variaveis }>,
  relogio: () => number,
): void {
  /** As rotas só existem no modo `sessao`; nos demais modos respondem como qualquer rota desconhecida. */
  const acessoWeb = (c: C) => c.get('config').acessoWeb;

  // ---------------------------------------------------------------- públicas (limitadas)
  app.post('/api/acesso/passkey/registro/opcoes', async (c) => {
    const cfg = acessoWeb(c);
    if (!cfg) return naoEncontrado(c);
    const agora = relogio();
    const db = c.env.DB;
    if (
      !(await permitirTentativa(db, {
        acao: 'convite',
        origem: ipDe(c),
        limite: 15,
        janelaMs: 600_000,
        agora,
      }))
    )
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const b = CorpoRegistroOpcoes.safeParse(await c.req.json().catch(() => undefined));
    if (!b.success) return c.json({ erro: 'ENTRADA_INVALIDA' }, 400);
    const convite = await consultarConvite(db, b.data.convite, agora);
    if (!convite) return c.json({ erro: 'CONVITE_INVALIDO' }, 404);
    const creds = await db
      .prepare(
        `SELECT credential_id, transportes FROM credenciais_acesso WHERE usuario_id = ? AND revogada_em IS NULL`,
      )
      .bind(convite.usuarioId)
      .all<{ credential_id: string; transportes: string }>();
    if (creds.results.length >= LIMITES.credenciaisPorUsuario)
      return c.json({ erro: 'LIMITE_DE_APARELHOS' }, 409);
    await db
      .prepare(
        `INSERT OR IGNORE INTO acesso_usuarios (usuario_id, handle, criado_em) VALUES (?, ?, ?)`,
      )
      .bind(convite.usuarioId, aleatorio(32), agora)
      .run();
    const h = await db
      .prepare(`SELECT handle FROM acesso_usuarios WHERE usuario_id = ?`)
      .bind(convite.usuarioId)
      .first<{ handle: string }>();
    const desafio = await criarDesafio(db, {
      finalidade: 'registro',
      usuarioId: convite.usuarioId,
      conviteId: convite.id,
      agora,
    });
    const opcoes = await opcoesDeRegistro(cfg, {
      desafio,
      handle: h!.handle,
      identificador: convite.identificador,
      credenciais: creds.results,
    });
    return c.json({ opcoes, perfil: convite.perfil, expira_em: convite.expiraEm });
  });

  app.post('/api/acesso/passkey/registro/verificar', async (c) => {
    const cfg = acessoWeb(c);
    if (!cfg) return naoEncontrado(c);
    const agora = relogio();
    const db = c.env.DB;
    if (
      !(await permitirTentativa(db, {
        acao: 'registro',
        origem: ipDe(c),
        limite: 15,
        janelaMs: 600_000,
        agora,
      }))
    )
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const b = CorpoRegistro.safeParse(await c.req.json().catch(() => undefined));
    if (!b.success) return c.json({ erro: 'ENTRADA_INVALIDA' }, 400);
    const convite = await consultarConvite(db, b.data.convite, agora);
    if (!convite) return c.json({ erro: 'CONVITE_INVALIDO' }, 404);
    const desafio = desafioDaResposta(b.data.resposta as never);
    const vinculo = desafio ? await reivindicarDesafio(db, desafio, 'registro', agora) : null;
    if (
      !desafio ||
      !vinculo ||
      vinculo.conviteId !== convite.id ||
      vinculo.usuarioId !== convite.usuarioId
    )
      return c.json({ erro: 'REGISTRO_INVALIDO' }, 400);
    let verificado: Awaited<ReturnType<typeof verificarRegistro>> = null;
    try {
      verificado = await verificarRegistro(cfg, b.data.resposta as never, desafio);
    } catch {
      verificado = null;
    }
    if (!verificado) return c.json({ erro: 'REGISTRO_INVALIDO' }, 400);
    // Utilização ÚNICA e ATÔMICA do convite: só uma requisição vence.
    if (!(await consumirConvite(db, convite.id, agora)))
      return c.json({ erro: 'CONVITE_INVALIDO' }, 404);
    const credId = novoId();
    try {
      await db
        .prepare(
          `INSERT INTO credenciais_acesso (id, usuario_id, credential_id, chave_publica, contador, transportes, nome, multi_dispositivo, criada_em, ultimo_uso_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          credId,
          convite.usuarioId,
          verificado.credentialId,
          verificado.chavePublica,
          verificado.contador,
          JSON.stringify(verificado.transportes),
          b.data.aparelho,
          verificado.multiDispositivo ? 1 : 0,
          agora,
          agora,
        )
        .run();
    } catch {
      return c.json({ erro: 'REGISTRO_INVALIDO' }, 400);
    }
    const sessao = await criarSessao(db, {
      usuarioId: convite.usuarioId,
      credencialId: credId,
      aparelho: b.data.aparelho,
      agora,
    });
    await auditar(db, {
      atorTipo: 'usuario',
      atorId: convite.usuarioId,
      acao: 'acesso.aparelho.cadastrado',
      entidade: 'credencial',
      entidadeId: credId,
      agora,
    });
    c.header('set-cookie', cookieDeSessao(cfg, sessao.token));
    c.header('cache-control', 'no-store');
    return c.json({ ok: true, perfil: convite.perfil });
  });

  app.post('/api/acesso/passkey/entrada/opcoes', async (c) => {
    const cfg = acessoWeb(c);
    if (!cfg) return naoEncontrado(c);
    const agora = relogio();
    const db = c.env.DB;
    if (
      !(await permitirTentativa(db, {
        acao: 'entrada-opcoes',
        origem: ipDe(c),
        limite: 30,
        janelaMs: 600_000,
        agora,
      }))
    )
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const desafio = await criarDesafio(db, { finalidade: 'entrada', agora });
    return c.json({ opcoes: await opcoesDeEntrada(cfg, desafio) });
  });

  app.post('/api/acesso/passkey/entrada/verificar', async (c) => {
    const cfg = acessoWeb(c);
    if (!cfg) return naoEncontrado(c);
    const agora = relogio();
    const db = c.env.DB;
    if (
      !(await permitirTentativa(db, {
        acao: 'entrada',
        origem: ipDe(c),
        limite: 15,
        janelaMs: 600_000,
        agora,
      }))
    )
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const b = CorpoEntrada.safeParse(await c.req.json().catch(() => undefined));
    if (!b.success) return c.json({ erro: 'ENTRADA_INVALIDA' }, 400);
    const credId =
      typeof b.data.resposta['id'] === 'string' ? (b.data.resposta['id'] as string) : '';
    if (!/^[A-Za-z0-9_-]{1,1024}$/.test(credId)) return recusado(c);
    const cred = await db
      .prepare(
        `SELECT c.id, c.usuario_id, c.credential_id, c.chave_publica, c.contador, c.transportes, u.perfil
           FROM credenciais_acesso c JOIN usuarios u ON u.id = c.usuario_id
          WHERE c.credential_id = ? AND c.revogada_em IS NULL AND u.ativo = 1`,
      )
      .bind(credId)
      .first<{
        id: string;
        usuario_id: string;
        credential_id: string;
        chave_publica: string;
        contador: number;
        transportes: string;
        perfil: string;
      }>();
    const desafio = desafioDaResposta(b.data.resposta as never);
    const vinculo = desafio ? await reivindicarDesafio(db, desafio, 'entrada', agora) : null;
    if (!cred || !desafio || !vinculo) return recusado(c);
    let r: { novoContador: number } | null = null;
    try {
      r = await verificarEntrada(cfg, b.data.resposta as never, desafio, cred);
    } catch {
      r = null;
    }
    if (!r) return recusado(c);
    // Sessão NOVA a cada entrada (sem fixação): a sessão anterior deste aparelho, se houver, é encerrada.
    await db
      .prepare(`UPDATE credenciais_acesso SET contador = ?, ultimo_uso_em = ? WHERE id = ?`)
      .bind(r.novoContador, agora, cred.id)
      .run();
    await db
      .prepare(
        `UPDATE sessoes_web SET revogada_em = ?, motivo_revogacao = 'nova_entrada' WHERE credencial_id = ? AND revogada_em IS NULL`,
      )
      .bind(agora, cred.id)
      .run();
    const nome = await db
      .prepare(`SELECT nome FROM credenciais_acesso WHERE id = ?`)
      .bind(cred.id)
      .first<{ nome: string }>();
    const sessao = await criarSessao(db, {
      usuarioId: cred.usuario_id,
      credencialId: cred.id,
      aparelho: nome?.nome ?? 'aparelho',
      agora,
    });
    await auditar(db, {
      atorTipo: 'usuario',
      atorId: cred.usuario_id,
      acao: 'acesso.entrada',
      entidade: 'sessao',
      entidadeId: sessao.id,
      agora,
    });
    c.header('set-cookie', cookieDeSessao(cfg, sessao.token));
    c.header('cache-control', 'no-store');
    return c.json({ ok: true, perfil: cred.perfil });
  });

  // ---------------------------------------------------------------- autenticadas
  const exigirModo = (c: C) => (acessoWeb(c) ? null : naoEncontrado(c));
  const confirmadaRecentemente = (c: C): boolean => {
    const s = c.get('sessaoWeb');
    return !!s && relogio() - s.verificadaEm <= PRAZOS.confirmacaoMs;
  };

  app.get('/api/acesso/aparelhos', autenticado, permissao('sessao:ler'), async (c) => {
    const bloqueio = exigirModo(c);
    if (bloqueio) return bloqueio;
    const u = c.get('usuario');
    const atual = c.get('sessaoWeb');
    const agora = relogio();
    const creds = await c.env.DB.prepare(
      `SELECT id, nome, multi_dispositivo, criada_em, ultimo_uso_em FROM credenciais_acesso
        WHERE usuario_id = ? AND revogada_em IS NULL ORDER BY criada_em`,
    )
      .bind(u.id)
      .all<{
        id: string;
        nome: string;
        multi_dispositivo: number;
        criada_em: number;
        ultimo_uso_em: number | null;
      }>();
    const sess = await c.env.DB.prepare(
      `SELECT id, credencial_id, aparelho, criada_em, ultimo_uso_em, expira_em FROM sessoes_web
        WHERE usuario_id = ? AND revogada_em IS NULL AND expira_em > ? ORDER BY criada_em DESC`,
    )
      .bind(u.id, agora)
      .all<{
        id: string;
        credencial_id: string;
        aparelho: string;
        criada_em: number;
        ultimo_uso_em: number;
        expira_em: number;
      }>();
    return c.json({
      aparelhos: creds.results.map((x) => ({
        id: x.id,
        nome: x.nome,
        sincronizado: x.multi_dispositivo === 1,
        cadastrado_em: x.criada_em,
        ultimo_acesso_em: x.ultimo_uso_em,
        este_aparelho: x.id === atual?.credencialId,
      })),
      sessoes: sess.results.map((x) => ({
        id: x.id,
        aparelho: x.aparelho,
        iniciada_em: x.criada_em,
        ultimo_acesso_em: x.ultimo_uso_em,
        expira_em: x.expira_em,
        esta_sessao: x.id === atual?.id,
      })),
      confirmada_recentemente: confirmadaRecentemente(c),
    });
  });

  app.post('/api/acesso/sair', autenticado, permissao('sessao:ler'), async (c) => {
    const cfg = acessoWeb(c);
    if (!cfg) return naoEncontrado(c);
    const s = c.get('sessaoWeb');
    if (s)
      await revogarSessao(c.env.DB, {
        id: s.id,
        usuarioId: c.get('usuario').id,
        motivo: 'sair',
        agora: relogio(),
      });
    c.header('set-cookie', cookieLimpo(cfg));
    return c.json({ ok: true });
  });

  app.post('/api/acesso/sair-todos', autenticado, permissao('sessao:ler'), async (c) => {
    const cfg = acessoWeb(c);
    if (!cfg) return naoEncontrado(c);
    const u = c.get('usuario');
    const n = await revogarSessoesDoUsuario(c.env.DB, {
      usuarioId: u.id,
      motivo: 'sair_todos',
      agora: relogio(),
    });
    await auditar(c.env.DB, {
      atorTipo: 'usuario',
      atorId: u.id,
      acao: 'acesso.sair_todos',
      entidade: 'usuario',
      entidadeId: u.id,
      agora: relogio(),
    });
    c.header('set-cookie', cookieLimpo(cfg));
    return c.json({ ok: true, encerradas: n });
  });

  app.post('/api/acesso/sessoes/:id/revogar', autenticado, permissao('sessao:ler'), async (c) => {
    const bloqueio = exigirModo(c);
    if (bloqueio) return bloqueio;
    const ok = await revogarSessao(c.env.DB, {
      id: c.req.param('id'),
      usuarioId: c.get('usuario').id,
      motivo: 'revogada_pelo_usuario',
      agora: relogio(),
    });
    return ok ? c.json({ ok: true }) : naoEncontrado(c);
  });

  app.post(
    '/api/acesso/credenciais/:id/revogar',
    autenticado,
    permissao('sessao:ler'),
    async (c) => {
      const bloqueio = exigirModo(c);
      if (bloqueio) return bloqueio;
      if (!confirmadaRecentemente(c)) return c.json({ erro: 'CONFIRMAR_DE_NOVO' }, 403);
      const u = c.get('usuario');
      const agora = relogio();
      const id = c.req.param('id');
      const ativas = await c.env.DB.prepare(
        `SELECT id FROM credenciais_acesso WHERE usuario_id = ? AND revogada_em IS NULL`,
      )
        .bind(u.id)
        .all<{ id: string }>();
      if (!ativas.results.some((x) => x.id === id)) return naoEncontrado(c);
      // Nunca remove o último aparelho (evita o bloqueio acidental; para isso há a recuperação com convite do operador).
      if (ativas.results.length <= 1) return c.json({ erro: 'ULTIMO_APARELHO' }, 409);
      await c.env.DB.prepare(
        `UPDATE credenciais_acesso SET revogada_em = ? WHERE id = ? AND usuario_id = ?`,
      )
        .bind(agora, id, u.id)
        .run();
      await c.env.DB.prepare(
        `UPDATE sessoes_web SET revogada_em = ?, motivo_revogacao = 'credencial_revogada' WHERE credencial_id = ? AND revogada_em IS NULL`,
      )
        .bind(agora, id)
        .run();
      await auditar(c.env.DB, {
        atorTipo: 'usuario',
        atorId: u.id,
        acao: 'acesso.aparelho.revogado',
        entidade: 'credencial',
        entidadeId: id,
        agora,
      });
      return c.json({ ok: true });
    },
  );

  app.post('/api/acesso/convites', autenticado, permissao('sessao:ler'), async (c) => {
    const cfg = acessoWeb(c);
    if (!cfg) return naoEncontrado(c);
    if (!confirmadaRecentemente(c)) return c.json({ erro: 'CONFIRMAR_DE_NOVO' }, 403);
    const b = CorpoNovoConvite.safeParse(await c.req.json().catch(() => ({})));
    if (!b.success) return c.json({ erro: 'ENTRADA_INVALIDA' }, 400);
    const quem = c.get('usuario');
    const agora = relogio();
    if (
      !(await permitirTentativa(c.env.DB, {
        acao: `emitir:${quem.id}`,
        origem: quem.id,
        limite: 10,
        janelaMs: 3_600_000,
        agora,
      }))
    )
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    let alvo = { id: quem.id, perfil: quem.perfil, identificador: quem.identificador ?? quem.id };
    if (b.data.identificador && b.data.identificador !== quem.identificador) {
      // Convidar OUTRA pessoa: só a proprietária, só na própria empresa, só usuário já cadastrado e ativo.
      if (quem.perfil !== 'proprietaria') return c.json({ erro: 'SEM_PERMISSAO' }, 403);
      const o = await c.env.DB.prepare(
        `SELECT id, perfil, identificador FROM usuarios WHERE identificador = ? AND empresa_id = ? AND ativo = 1`,
      )
        .bind(b.data.identificador, quem.empresaId)
        .first<{
          id: string;
          perfil: 'proprietaria' | 'producao' | 'atendimento' | 'marketing';
          identificador: string;
        }>();
      if (!o) return naoEncontrado(c);
      alvo = o;
    }
    const r = await emitirConvite(c.env.DB, {
      usuarioId: alvo.id,
      perfil: alvo.perfil,
      criadoPor: quem.id,
      agora,
    });
    if (r === 'LIMITE_DE_CONVITES') return c.json({ erro: 'LIMITE_DE_CONVITES' }, 409);
    await auditar(c.env.DB, {
      atorTipo: 'usuario',
      atorId: quem.id,
      acao: 'acesso.convite.emitido',
      entidade: 'convite',
      entidadeId: r.id,
      agora,
    });
    c.header('cache-control', 'no-store');
    // O token só existe nesta resposta; o link usa o FRAGMENTO (#), que o navegador não envia ao servidor.
    return c.json({
      link: `${cfg.origem}/convite#${r.token}`,
      para: alvo.identificador,
      expira_em: r.expiraEm,
    });
  });

  app.post(
    '/api/acesso/usuarios/:identificador/revogar-tudo',
    autenticado,
    permissao('sessao:ler'),
    async (c) => {
      const bloqueio = exigirModo(c);
      if (bloqueio) return bloqueio;
      const quem = c.get('usuario');
      if (quem.perfil !== 'proprietaria') return c.json({ erro: 'SEM_PERMISSAO' }, 403);
      if (!confirmadaRecentemente(c)) return c.json({ erro: 'CONFIRMAR_DE_NOVO' }, 403);
      const agora = relogio();
      const alvo = await c.env.DB.prepare(
        `SELECT id FROM usuarios WHERE identificador = ? AND empresa_id = ?`,
      )
        .bind(c.req.param('identificador'), quem.empresaId)
        .first<{ id: string }>();
      if (!alvo) return naoEncontrado(c);
      if (alvo.id === quem.id) return c.json({ erro: 'USE_SAIR_TODOS' }, 400);
      await revogarSessoesDoUsuario(c.env.DB, {
        usuarioId: alvo.id,
        motivo: 'revogado_pela_proprietaria',
        agora,
      });
      await c.env.DB.prepare(
        `UPDATE credenciais_acesso SET revogada_em = ? WHERE usuario_id = ? AND revogada_em IS NULL`,
      )
        .bind(agora, alvo.id)
        .run();
      await revogarConvitesDoUsuario(c.env.DB, alvo.id, agora);
      await auditar(c.env.DB, {
        atorTipo: 'usuario',
        atorId: quem.id,
        acao: 'acesso.usuario.revogado',
        entidade: 'usuario',
        entidadeId: alvo.id,
        agora,
      });
      return c.json({ ok: true });
    },
  );
}
