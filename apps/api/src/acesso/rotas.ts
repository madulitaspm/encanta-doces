import { compraParaCadastro, desvincularCompra, vincularCompra } from '../hotmart/webhook';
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
import { conferirSenha, gerarCredencialDeSenha, validarSenhaNova } from './senha';
import { normalizarNome } from '../http/nome-exibicao';
import { LIMITES, novoId, PRAZOS, aleatorio, hashDe } from './nucleo';
import {
  desafioDaResposta,
  opcoesDeEntrada,
  opcoesDeRegistro,
  verificarEntrada,
  verificarRegistro,
} from './passkey';
import {
  cookieDeSessao,
  lerCookie,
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
const Email = z.string().trim().toLowerCase().email().max(254);
const CorpoSenhaEntrar = z
  .object({ email: Email, senha: z.string().min(1).max(128), manter: z.boolean().optional() })
  .strict();
const CorpoSenhaDefinir = z
  .object({ codigo: z.string().min(1).max(200), email: Email, senha: z.string().max(300) })
  .strict();
const NomeCompleto = z
  .string()
  .transform((v) => v.normalize('NFC').replace(/\s+/g, ' ').trim())
  .pipe(
    z
      .string()
      .min(3)
      .max(120)
      .regex(/^[\p{L}][\p{L}\p{M} '’.-]*$/u),
  );
const CorpoCadastro = z
  .object({
    nome: NomeCompleto,
    email: Email,
    senha: z.string().max(300),
    // Código da transação que a Hotmart enviou à compradora (obrigatório quando o cadastro exige compra).
    compra: z.string().trim().min(3).max(80).optional(),
  })
  .strict();
const CorpoSenhaTrocar = z
  .object({ senhaAtual: z.string().min(1).max(128), senhaNova: z.string().max(300) })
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

  /**
   * Primeiro acesso da proprietária SEM instalar nada: o código de ativação é um segredo do Worker
   * (painel da Cloudflare) com PRAZO obrigatório (`CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE`, no máximo 7 dias à
   * frente). Só emite um CONVITE comum (hash no D1, 15 min, uso único); o perfil vem do D1, nunca do que a
   * pessoa digita. Encerra para sempre quando a proprietária já teve QUALQUER Passkey (mesmo revogada) ou
   * quando um convite de primeiro acesso já foi usado. Pedidos simultâneos: lote atômico que revoga o
   * convite anterior e grava o novo, então existe no máximo UM convite de primeiro acesso válido.
   */
  app.post('/api/acesso/primeiro-acesso', async (c) => {
    const cfg = acessoWeb(c);
    const segredo = (c.env.CODIGO_PRIMEIRO_ACESSO ?? '').trim();
    const agora = relogio();
    const ate = Date.parse(c.env.CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE ?? '');
    const prazoValido = Number.isFinite(ate) && ate > agora && ate <= agora + 7 * 86_400_000;
    // Sem configuração segura (tamanho, variedade e prazo) a rota não existe para o público.
    if (!cfg || segredo.length < 24 || new Set(segredo).size < 12 || !prazoValido)
      return naoEncontrado(c);
    const db = c.env.DB;
    for (const [acao, origem, limite] of [
      ['primeiro-acesso', ipDe(c), 5],
      ['primeiro-acesso-global', 'global', 30],
    ] as const)
      if (!(await permitirTentativa(db, { acao, origem, limite, janelaMs: 3_600_000, agora })))
        return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const corpo = (await c.req.json().catch(() => ({}))) as { codigo?: unknown };
    const informado = typeof corpo.codigo === 'string' ? corpo.codigo.trim() : '';
    // Comparação em tempo constante entre os hashes (sem vazar o tamanho nem o prefixo do código).
    const [a, b] = await Promise.all([hashDe(informado), hashDe(segredo)]);
    let dif = a.length ^ b.length;
    for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0);
    if (dif !== 0) return c.json({ erro: 'CODIGO_INVALIDO' }, 403);
    const token = aleatorio(32);
    const id = novoId();
    // Lote atômico (uma transação no D1): revoga o convite anterior e grava o novo SÓ se a única proprietária
    // ativa nunca teve Passkey e nenhum convite de primeiro acesso foi usado.
    const [, ins] = await db.batch([
      db
        .prepare(
          `UPDATE convites_acesso SET revogado_em = ?
            WHERE criado_por = 'primeiro-acesso' AND usado_em IS NULL AND revogado_em IS NULL`,
        )
        .bind(agora),
      db
        .prepare(
          `INSERT INTO convites_acesso (id, usuario_id, perfil_na_emissao, token_hash, criado_por, criado_em, expira_em)
           SELECT ?, u.id, u.perfil, ?, 'primeiro-acesso', ?, ?
             FROM usuarios u
            WHERE u.perfil = 'proprietaria' AND u.ativo = 1 AND u.autocadastro = 0
              AND (SELECT COUNT(*) FROM usuarios x WHERE x.perfil = 'proprietaria' AND x.ativo = 1 AND x.autocadastro = 0) = 1
              AND NOT EXISTS (SELECT 1 FROM credenciais_acesso k WHERE k.usuario_id = u.id)
              AND NOT EXISTS (SELECT 1 FROM credenciais_senha cs WHERE cs.usuario_id = u.id)
              AND NOT EXISTS (SELECT 1 FROM convites_acesso c2
                               WHERE c2.criado_por = 'primeiro-acesso' AND c2.usado_em IS NOT NULL)`,
        )
        .bind(id, await hashDe(token), agora, agora + PRAZOS.conviteMs),
    ]);
    if ((ins?.meta?.changes ?? 0) !== 1) return c.json({ erro: 'PRIMEIRO_ACESSO_ENCERRADO' }, 409);
    await auditar(db, {
      atorTipo: 'sistema',
      atorId: 'primeiro-acesso',
      acao: 'acesso.primeiro_acesso.convite',
      entidade: 'convite',
      entidadeId: id,
      agora,
    });
    c.header('cache-control', 'no-store');
    return c.json({ convite: token, expira_em: agora + PRAZOS.conviteMs });
  });

  // ---------------------------------------------------------------- e-mail e senha
  /** Primeiro acesso por senha: o mesmo código de ativação da Cloudflare; cria a senha UMA vez. */
  app.post('/api/acesso/senha/definir', async (c) => {
    const cfg = acessoWeb(c);
    const segredo = (c.env.CODIGO_PRIMEIRO_ACESSO ?? '').trim();
    const agora = relogio();
    const ate = Date.parse(c.env.CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE ?? '');
    const prazoValido = Number.isFinite(ate) && ate > agora && ate <= agora + 7 * 86_400_000;
    if (!cfg || segredo.length < 24 || new Set(segredo).size < 12 || !prazoValido)
      return naoEncontrado(c);
    const db = c.env.DB;
    for (const [acao, origem, limite] of [
      ['primeiro-acesso', ipDe(c), 5],
      ['primeiro-acesso-global', 'global', 30],
    ] as const)
      if (!(await permitirTentativa(db, { acao, origem, limite, janelaMs: 3_600_000, agora })))
        return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const b = CorpoSenhaDefinir.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const [a, h] = await Promise.all([hashDe(b.data.codigo.trim()), hashDe(segredo)]);
    let dif = a.length ^ h.length;
    for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ (h.charCodeAt(i) || 0);
    if (dif !== 0) return c.json({ erro: 'CODIGO_INVALIDO' }, 403);
    const motivo = validarSenhaNova(b.data.senha, b.data.email);
    if (motivo) return c.json({ erro: motivo }, 422);
    const alvo = await db
      .prepare(
        `SELECT id, identificador FROM usuarios WHERE perfil = 'proprietaria' AND ativo = 1 AND autocadastro = 0`,
      )
      .all<{ id: string; identificador: string }>();
    if (alvo.results.length !== 1) return c.json({ erro: 'PRIMEIRO_ACESSO_ENCERRADO' }, 409);
    const dono = alvo.results[0]!;
    // Se o identificador já é um e-mail, o digitado precisa coincidir; senão ele passa a ser o e-mail.
    if (dono.identificador.includes('@') && dono.identificador.toLowerCase() !== b.data.email)
      return c.json({ erro: 'EMAIL_DIFERENTE' }, 409);
    const cred = await gerarCredencialDeSenha(b.data.senha);
    // Atômico: a PK (usuario_id) e as condições garantem NO MÁXIMO uma senha, e só se nunca houve Passkey
    // nem convite de primeiro acesso usado. Pedidos simultâneos: um vence, o outro cai no catch (409).
    let ins;
    try {
      [ins] = await db.batch([
        db
          .prepare(
            `INSERT INTO credenciais_senha (usuario_id, salt, hash, iteracoes, definida_em)
             SELECT u.id, ?, ?, ?, ? FROM usuarios u
              WHERE u.id = ? AND u.perfil = 'proprietaria' AND u.ativo = 1 AND u.autocadastro = 0
                AND NOT EXISTS (SELECT 1 FROM credenciais_senha cs WHERE cs.usuario_id = u.id)
                AND NOT EXISTS (SELECT 1 FROM credenciais_acesso k WHERE k.usuario_id = u.id)
                AND NOT EXISTS (SELECT 1 FROM convites_acesso c2
                                 WHERE c2.criado_por = 'primeiro-acesso' AND c2.usado_em IS NOT NULL)`,
          )
          .bind(cred.salt, cred.hash, cred.iteracoes, agora, dono.id),
        db
          .prepare(
            `UPDATE usuarios SET identificador = ?
              WHERE id = ? AND instr(identificador, '@') = 0
                AND EXISTS (SELECT 1 FROM credenciais_senha WHERE usuario_id = ?)`,
          )
          .bind(b.data.email, dono.id, dono.id),
        db
          .prepare(
            `UPDATE convites_acesso SET revogado_em = ?
              WHERE usuario_id = ? AND usado_em IS NULL AND revogado_em IS NULL`,
          )
          .bind(agora, dono.id),
      ]);
    } catch {
      return c.json({ erro: 'PRIMEIRO_ACESSO_ENCERRADO' }, 409);
    }
    if ((ins?.meta?.changes ?? 0) !== 1) return c.json({ erro: 'PRIMEIRO_ACESSO_ENCERRADO' }, 409);
    const sessao = await criarSessao(db, {
      usuarioId: dono.id,
      credencialId: null,
      aparelho: 'Navegador',
      agora,
    });
    await auditar(db, {
      atorTipo: 'sistema',
      atorId: 'primeiro-acesso',
      acao: 'acesso.senha.definida',
      entidade: 'usuario',
      entidadeId: dono.id,
      agora,
    });
    c.header('set-cookie', cookieDeSessao(cfg, sessao.token));
    c.header('cache-control', 'no-store');
    return c.json({ ok: true, perfil: 'proprietaria' });
  });

  // "Esqueci minha senha" (V1, sem e-mail): vale o mesmo código temporário do painel da Cloudflare.
  // Quem tem esse código controla a conta Cloudflare do ambiente. Só a ÚNICA proprietária ativa, só
  // com o e-mail dela e só se ela já tem senha; as sessões antigas são encerradas.
  app.post('/api/acesso/senha/recuperar', async (c) => {
    const cfg = acessoWeb(c);
    const segredo = (c.env.CODIGO_PRIMEIRO_ACESSO ?? '').trim();
    const agora = relogio();
    const ate = Date.parse(c.env.CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE ?? '');
    const prazoValido = Number.isFinite(ate) && ate > agora && ate <= agora + 7 * 86_400_000;
    if (!cfg || segredo.length < 24 || new Set(segredo).size < 12 || !prazoValido)
      return naoEncontrado(c);
    const db = c.env.DB;
    for (const [acao, origem, limite] of [
      ['recuperar-senha', ipDe(c), 5],
      ['recuperar-senha-global', 'global', 30],
    ] as const)
      if (!(await permitirTentativa(db, { acao, origem, limite, janelaMs: 3_600_000, agora })))
        return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const b = CorpoSenhaDefinir.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const [a, h] = await Promise.all([hashDe(b.data.codigo.trim()), hashDe(segredo)]);
    let dif = a.length ^ h.length;
    for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ (h.charCodeAt(i) || 0);
    if (dif !== 0) return c.json({ erro: 'CODIGO_INVALIDO' }, 403);
    const motivo = validarSenhaNova(b.data.senha, b.data.email);
    if (motivo) return c.json({ erro: motivo }, 422);
    const alvo = await db
      .prepare(
        `SELECT u.id, u.identificador FROM usuarios u
           JOIN credenciais_senha s ON s.usuario_id = u.id
          WHERE u.perfil = 'proprietaria' AND u.ativo = 1 AND u.autocadastro = 0`,
      )
      .all<{ id: string; identificador: string }>();
    if (alvo.results.length !== 1) return c.json({ erro: 'RECUPERACAO_INDISPONIVEL' }, 409);
    const dono = alvo.results[0]!;
    if (dono.identificador.toLowerCase() !== b.data.email)
      return c.json({ erro: 'EMAIL_DIFERENTE' }, 409);
    const cred = await gerarCredencialDeSenha(b.data.senha);
    const [upd] = await db.batch([
      db
        .prepare(
          `UPDATE credenciais_senha SET salt = ?, hash = ?, iteracoes = ?, trocada_em = ?
            WHERE usuario_id = ?`,
        )
        .bind(cred.salt, cred.hash, cred.iteracoes, agora, dono.id),
    ]);
    if ((upd?.meta?.changes ?? 0) !== 1) return c.json({ erro: 'RECUPERACAO_INDISPONIVEL' }, 409);
    await revogarSessoesDoUsuario(db, { usuarioId: dono.id, motivo: 'senha-recuperada', agora });
    const sessao = await criarSessao(db, {
      usuarioId: dono.id,
      credencialId: null,
      aparelho: 'Navegador',
      agora,
    });
    await auditar(db, {
      atorTipo: 'sistema',
      atorId: 'recuperar-senha',
      acao: 'acesso.senha.recuperada',
      entidade: 'usuario',
      entidadeId: dono.id,
      agora,
    });
    c.header('set-cookie', cookieDeSessao(cfg, sessao.token));
    c.header('cache-control', 'no-store');
    return c.json({ ok: true, perfil: 'proprietaria' });
  });

  // Redefinição ASSISTIDA (sem e-mail): a Fundadora emite um código de uso único (30 min) e o entrega
  // fora do sistema. Aqui o código + e-mail + senha nova trocam a senha. Respostas uniformes (sem
  // enumeração de contas), tentativas limitadas, código consumido de forma atômica, sessões antigas encerradas.
  app.post('/api/acesso/senha/redefinir', async (c) => {
    const cfg = acessoWeb(c);
    if (!cfg) return naoEncontrado(c);
    const agora = relogio();
    const db = c.env.DB;
    for (const [acao, origem, limite] of [
      ['redefinir-ip', ipDe(c), 10],
      ['redefinir-global', 'global', 60],
    ] as const)
      if (!(await permitirTentativa(db, { acao, origem, limite, janelaMs: 3_600_000, agora })))
        return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const b = CorpoSenhaDefinir.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    if (
      !(await permitirTentativa(db, {
        acao: 'redefinir-email',
        origem: b.data.email,
        limite: 6,
        janelaMs: 3_600_000,
        agora,
      }))
    )
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const motivo = validarSenhaNova(b.data.senha, b.data.email);
    if (motivo) return c.json({ erro: motivo }, 422);
    const codigo = b.data.codigo.trim().toUpperCase().replace(/[\s-]/g, '');
    const alvo = await db
      .prepare(
        `SELECT r.id AS rid, u.id AS uid FROM redefinicoes_senha r
           JOIN usuarios u ON u.id = r.usuario_id
          WHERE r.token_hash = ? AND r.usado_em IS NULL AND r.expira_em > ? AND u.ativo = 1
            AND lower(u.identificador) = ?`,
      )
      .bind(await hashDe(codigo), agora, b.data.email)
      .first<{ rid: string; uid: string }>();
    if (!alvo) return c.json({ erro: 'CODIGO_INVALIDO' }, 403);
    const uso = await db
      .prepare(`UPDATE redefinicoes_senha SET usado_em = ? WHERE id = ? AND usado_em IS NULL`)
      .bind(agora, alvo.rid)
      .run();
    if ((uso.meta?.changes ?? 0) !== 1) return c.json({ erro: 'CODIGO_INVALIDO' }, 403);
    const cred = await gerarCredencialDeSenha(b.data.senha);
    await db
      .prepare(
        `INSERT INTO credenciais_senha (usuario_id, salt, hash, iteracoes, definida_em)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT (usuario_id) DO UPDATE SET salt = ?2, hash = ?3, iteracoes = ?4, trocada_em = ?5`,
      )
      .bind(alvo.uid, cred.salt, cred.hash, cred.iteracoes, agora)
      .run();
    await revogarSessoesDoUsuario(db, { usuarioId: alvo.uid, motivo: 'senha-redefinida', agora });
    const sessao = await criarSessao(db, {
      usuarioId: alvo.uid,
      credencialId: null,
      aparelho: 'Navegador',
      agora,
    });
    await auditar(db, {
      atorTipo: 'sistema',
      atorId: 'redefinir-senha',
      acao: 'acesso.senha.redefinida',
      entidade: 'usuario',
      entidadeId: alvo.uid,
      agora,
    });
    c.header('set-cookie', cookieDeSessao(cfg, sessao.token));
    c.header('cache-control', 'no-store');
    return c.json({ ok: true });
  });

  app.post('/api/acesso/senha/entrar', async (c) => {
    const cfg = acessoWeb(c);
    if (!cfg) return naoEncontrado(c);
    const agora = relogio();
    const db = c.env.DB;
    const b = CorpoSenhaEntrar.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'CREDENCIAIS_INVALIDAS' }, 401);
    for (const [acao, origem, limite] of [
      ['senha-ip', ipDe(c), 20],
      ['senha-email', b.data.email, 8],
      ['senha-global', 'global', 300],
    ] as const)
      if (!(await permitirTentativa(db, { acao, origem, limite, janelaMs: 900_000, agora })))
        return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const u = await db
      .prepare(
        `SELECT u.id, u.perfil, s.salt, s.hash, s.iteracoes FROM usuarios u
           JOIN credenciais_senha s ON s.usuario_id = u.id
          WHERE lower(u.identificador) = ? AND u.ativo = 1`,
      )
      .bind(b.data.email)
      .first<{ id: string; perfil: string; salt: string; hash: string; iteracoes: number }>();
    // Mesmo custo e mesma resposta para e-mail inexistente, sem senha ou senha errada (sem enumeração).
    const ok = await conferirSenha(b.data.senha, u ?? null);
    if (!u || !ok) {
      await auditar(db, {
        atorTipo: 'sistema',
        atorId: 'senha',
        acao: 'acesso.senha.recusada',
        entidade: 'usuario',
        entidadeId: u?.id ?? 'desconhecido',
        agora,
      });
      return c.json({ erro: 'CREDENCIAIS_INVALIDAS' }, 401);
    }
    const sessao = await criarSessao(db, {
      usuarioId: u.id,
      credencialId: null,
      aparelho: 'Navegador',
      agora,
      lembrar: b.data.manter === true,
    });
    await auditar(db, {
      atorTipo: 'usuario',
      atorId: u.id,
      acao: 'acesso.entrada_senha',
      entidade: 'sessao',
      entidadeId: sessao.id,
      agora,
    });
    c.header('set-cookie', cookieDeSessao(cfg, sessao.token, b.data.manter === true));
    c.header('cache-control', 'no-store');
    return c.json({ ok: true, perfil: u.perfil });
  });

  // ---- Login com Google (opcional): só existe com GOOGLE_ID e GOOGLE_SECRET; nunca cria conta nem perfil.
  const googleLigado = (c: C) => !!(c.env.GOOGLE_ID && c.env.GOOGLE_SECRET && acessoWeb(c));
  app.get('/api/acesso/opcoes', (c) => {
    c.header('cache-control', 'no-store');
    return c.json({
      google: googleLigado(c),
      exigeCompra: c.env.HOTMART_CADASTRO_OBRIGATORIO === '1',
    });
  });
  const nomeEstadoGoogle = (cfg: { cookieSeguro: boolean }) =>
    `${cfg.cookieSeguro ? '__Host-' : ''}encanta_google_estado`;
  const atributosCurtos = (cfg: { cookieSeguro: boolean }, vida: number) =>
    `Path=/; Max-Age=${vida}; HttpOnly; SameSite=Lax${cfg.cookieSeguro ? '; Secure' : ''}`;
  app.get('/api/acesso/google', async (c) => {
    if (!googleLigado(c)) return naoEncontrado(c);
    const cfg = acessoWeb(c)!;
    const agora = relogio();
    const db = c.env.DB;
    c.header('cache-control', 'no-store');
    if (
      !(await permitirTentativa(db, {
        acao: 'google-ip',
        origem: ipDe(c),
        limite: 30,
        janelaMs: 900_000,
        agora,
      }))
    )
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const retorno = `${cfg.origem}/api/acesso/google`;
    const limpar = () => {
      c.header('set-cookie', `${nomeEstadoGoogle(cfg)}=; ${atributosCurtos(cfg, 0)}`, {
        append: true,
      });
      c.header('set-cookie', `encanta_manter=; ${atributosCurtos(cfg, 0)}`, { append: true });
    };
    const negar = () => {
      limpar();
      return c.redirect('/?google=negado', 302);
    };
    const codigo = c.req.query('code');
    // 1) Início: guarda um estado aleatório (e a opção de manter conectada) e vai ao Google.
    if (!codigo) {
      const estado = aleatorio(32);
      const manter = c.req.query('manter') === '1' ? '1' : '0';
      c.header('set-cookie', `${nomeEstadoGoogle(cfg)}=${estado}; ${atributosCurtos(cfg, 600)}`, {
        append: true,
      });
      c.header('set-cookie', `encanta_manter=${manter}; ${atributosCurtos(cfg, 600)}`, {
        append: true,
      });
      const q = new URLSearchParams({
        client_id: c.env.GOOGLE_ID!,
        redirect_uri: retorno,
        response_type: 'code',
        scope: 'openid email',
        state: estado,
        prompt: 'select_account',
      });
      return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q.toString()}`, 302);
    }
    // 2) Volta: o estado precisa ser o mesmo do cookie (proteção contra CSRF).
    const cookies = c.req.header('cookie') ?? '';
    const guardado = lerCookie(cookies, nomeEstadoGoogle(cfg));
    const recebido = c.req.query('state') ?? '';
    if (!guardado || guardado.length !== recebido.length) return negar();
    let dif = 0;
    for (let i = 0; i < guardado.length; i++)
      dif |= guardado.charCodeAt(i) ^ recebido.charCodeAt(i);
    if (dif !== 0) return negar();
    const manter = lerCookie(cookies, 'encanta_manter') === '1';
    let email = '';
    let verificado = false;
    try {
      const t = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
        },
        body: new URLSearchParams({
          code: codigo,
          client_id: c.env.GOOGLE_ID!,
          client_secret: c.env.GOOGLE_SECRET!,
          redirect_uri: retorno,
          grant_type: 'authorization_code',
        }).toString(),
      });
      const tj = (await t.json()) as { access_token?: unknown };
      if (!t.ok || typeof tj.access_token !== 'string') return negar();
      const u = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { authorization: `Bearer ${tj.access_token}` },
      });
      const uj = (await u.json()) as { email?: unknown; email_verified?: unknown };
      if (!u.ok) return negar();
      email = typeof uj.email === 'string' ? uj.email.trim().toLowerCase() : '';
      verificado = uj.email_verified === true;
    } catch {
      return negar();
    }
    // Só e-mail VERIFICADO pelo Google e que seja de EXATAMENTE um usuário ativo já cadastrado.
    if (!email || !verificado) return negar();
    const achados = await db
      .prepare(
        `SELECT id, perfil FROM usuarios WHERE lower(identificador) = ? AND ativo = 1 LIMIT 2`,
      )
      .bind(email)
      .all<{ id: string; perfil: string }>();
    if (achados.results.length !== 1) {
      await auditar(db, {
        atorTipo: 'sistema',
        atorId: 'google',
        acao: 'acesso.google.recusado',
        entidade: 'usuario',
        entidadeId: 'desconhecido',
        agora,
      });
      return negar();
    }
    const u = achados.results[0]!;
    const sessao = await criarSessao(db, {
      usuarioId: u.id,
      credencialId: null,
      aparelho: 'Navegador (Google)',
      agora,
      lembrar: manter,
    });
    await auditar(db, {
      atorTipo: 'usuario',
      atorId: u.id,
      acao: 'acesso.entrada_google',
      entidade: 'sessao',
      entidadeId: sessao.id,
      agora,
    });
    c.header('set-cookie', cookieDeSessao(cfg, sessao.token, manter), { append: true });
    limpar();
    return c.redirect('/', 302);
  });

  /**
   * Cadastro aberto (V1): e-mail + senha, sem código, Passkey ou verificação de e-mail. Cada conta nova
   * ganha a SUA empresa, vazia, e vira proprietária só dela. Nunca toca na empresa nem nas contas
   * existentes, e nunca reutiliza um e-mail já cadastrado. Marca `autocadastro = 1`, o que a exclui dos
   * fluxos de primeiro acesso e de "esqueci minha senha" da proprietária original.
   */
  app.post('/api/acesso/cadastro', async (c) => {
    const cfg = acessoWeb(c);
    if (!cfg) return naoEncontrado(c);
    const agora = relogio();
    const db = c.env.DB;
    for (const [acao, origem, limite, janelaMs] of [
      ['cadastro-ip', ipDe(c), 5, 3_600_000],
      ['cadastro-ip-dia', ipDe(c), 15, 86_400_000],
      ['cadastro-global', 'global', 200, 86_400_000],
    ] as const)
      if (!(await permitirTentativa(db, { acao, origem, limite, janelaMs, agora })))
        return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const b = CorpoCadastro.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const motivo = validarSenhaNova(b.data.senha, b.data.email);
    if (motivo) return c.json({ erro: motivo }, 422);
    const existe = await db
      .prepare(`SELECT 1 AS x FROM usuarios WHERE lower(identificador) = ?`)
      .bind(b.data.email)
      .first();
    if (existe) return c.json({ erro: 'EMAIL_JA_CADASTRADO' }, 409);
    // Cadastro comercial: só com uma compra APROVADA na Hotmart, do MESMO e-mail e ainda não usada.
    // Informar apenas o e-mail de uma compradora não basta. Resposta única para "não existe/outro e-mail/já usada".
    let compraId: string | null = null;
    if (c.env.HOTMART_CADASTRO_OBRIGATORIO === '1') {
      const compra = b.data.compra
        ? await compraParaCadastro(db, b.data.email, b.data.compra, agora)
        : null;
      if (!compra) return c.json({ erro: 'COMPRA_NAO_VALIDADA' }, 404);
      compraId = compra.id;
    }
    const cred = await gerarCredencialDeSenha(b.data.senha);
    const empresaId = novoId();
    const usuarioId = novoId();
    if (compraId && !(await vincularCompra(db, { compraId, empresaId, usuarioId, agora })))
      return c.json({ erro: 'COMPRA_NAO_VALIDADA' }, 404);
    const primeiro = normalizarNome(b.data.nome.split(/\s+/)[0] ?? '');
    const primeiroNome = typeof primeiro === 'string' ? primeiro : null;
    try {
      await db.batch([
        db
          .prepare(
            `INSERT INTO empresas (id, nome, ficticia, criado_em) VALUES (?, 'Minha empresa', 0, ?)`,
          )
          .bind(empresaId, agora),
        db
          .prepare(
            `INSERT INTO usuarios (id, empresa_id, identificador, perfil, ativo, criado_em, autocadastro)
             VALUES (?, ?, ?, 'proprietaria', 1, ?, 1)`,
          )
          .bind(usuarioId, empresaId, b.data.email, agora),
        db
          .prepare(
            `INSERT INTO credenciais_senha (usuario_id, salt, hash, iteracoes, definida_em) VALUES (?, ?, ?, ?, ?)`,
          )
          .bind(usuarioId, cred.salt, cred.hash, cred.iteracoes, agora),
        db
          .prepare(
            `INSERT INTO perfil_pessoa (usuario_id, nome_completo, atualizado_em) VALUES (?, ?, ?)`,
          )
          .bind(usuarioId, b.data.nome.replace(/\s+/g, ' '), agora),
        // Saudação: o primeiro nome, que a pessoa pode trocar depois em Minha conta.
        ...(primeiroNome
          ? [
              db
                .prepare(
                  `INSERT INTO preferencias_usuario (usuario_id, nome_exibicao, atualizado_em) VALUES (?, ?, ?)`,
                )
                .bind(usuarioId, primeiroNome, agora),
            ]
          : []),
      ]);
    } catch {
      // Corrida de dois cadastros com o mesmo e-mail: a restrição UNIQUE desfaz o lote inteiro.
      if (compraId) await desvincularCompra(db, compraId);
      return c.json({ erro: 'EMAIL_JA_CADASTRADO' }, 409);
    }
    const sessao = await criarSessao(db, {
      usuarioId,
      credencialId: null,
      aparelho: 'Navegador',
      agora,
    });
    await auditar(db, {
      atorTipo: 'sistema',
      atorId: 'cadastro',
      acao: 'acesso.cadastro',
      entidade: 'usuario',
      entidadeId: usuarioId,
      agora,
    });
    c.header('set-cookie', cookieDeSessao(cfg, sessao.token));
    c.header('cache-control', 'no-store');
    return c.json({ ok: true, perfil: 'proprietaria' }, 201);
  });

  app.post('/api/acesso/senha/trocar', autenticado, permissao('sessao:ler'), async (c) => {
    const cfg = acessoWeb(c);
    if (!cfg) return naoEncontrado(c);
    const u = c.get('usuario');
    const agora = relogio();
    const db = c.env.DB;
    if (
      !(await permitirTentativa(db, {
        acao: 'senha-trocar',
        origem: u.id,
        limite: 5,
        janelaMs: 900_000,
        agora,
      }))
    )
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const b = CorpoSenhaTrocar.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const atual = await db
      .prepare(`SELECT salt, hash, iteracoes FROM credenciais_senha WHERE usuario_id = ?`)
      .bind(u.id)
      .first<{ salt: string; hash: string; iteracoes: number }>();
    if (!atual) return naoEncontrado(c);
    if (!(await conferirSenha(b.data.senhaAtual, atual)))
      return c.json({ erro: 'SENHA_ATUAL_INCORRETA' }, 403);
    const motivo = validarSenhaNova(b.data.senhaNova, u.identificador);
    if (motivo) return c.json({ erro: motivo }, 422);
    const nova = await gerarCredencialDeSenha(b.data.senhaNova);
    await db
      .prepare(
        `UPDATE credenciais_senha SET salt = ?, hash = ?, iteracoes = ?, trocada_em = ? WHERE usuario_id = ?`,
      )
      .bind(nova.salt, nova.hash, nova.iteracoes, agora, u.id)
      .run();
    // Troca de senha encerra as OUTRAS sessões; a atual continua.
    const n = await revogarSessoesDoUsuario(db, {
      usuarioId: u.id,
      motivo: 'senha_trocada',
      agora,
      ...(c.get('sessaoWeb')?.id ? { exceto: c.get('sessaoWeb')!.id } : {}),
    });
    await auditar(db, {
      atorTipo: 'usuario',
      atorId: u.id,
      acao: 'acesso.senha.trocada',
      entidade: 'usuario',
      entidadeId: u.id,
      agora,
    });
    c.header('cache-control', 'no-store');
    return c.json({ ok: true, outras_sessoes_encerradas: n });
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
      `SELECT id, credencial_id, aparelho, criada_em, ultimo_uso_em, expira_em FROM sessoes_todas
        WHERE usuario_id = ? AND revogada_em IS NULL AND expira_em > ? ORDER BY criada_em DESC`,
    )
      .bind(u.id, agora)
      .all<{
        id: string;
        credencial_id: string | null;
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
