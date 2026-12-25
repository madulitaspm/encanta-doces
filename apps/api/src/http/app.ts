import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import { validarConfiguracao, type Configuracao, type Env } from '../config';
import {
  carregarUsuario,
  carregarUsuarioPorId,
  ehHostLocal,
  resolverIdentidade,
} from '../auth/identidade';
import {
  COOKIE_TESTE,
  acessoDeTesteLiberado,
  entradaBloqueada,
  iguais,
  registrarFalhaDeCodigo,
  tokenDeAcesso,
  zerarFalhas,
} from '../auth/acesso-teste';
import { buscarChavesDoAccess, verificarJwtAccess } from '../auth/access';
import { registrarRotasAcesso } from '../acesso/rotas';
import { registrarRotasLinks } from '../acesso/rotas-links';
import {
  identidadeDoAccess,
  registrarRotasAccess,
  usuarioDaIdentidade,
} from '../acesso/rotas-access';
import { contextoDaSessao, registrarRotasFundadora } from '../acesso/fundadora';
import { cabecalhosDeSeguranca, origemPermitida } from '../acesso/protecao';
import { lerCookie, lerSessao, nomeDoCookie, tocarSessao, type SessaoWeb } from '../acesso/sessao';
import { tokenBemFormado } from '../acesso/nucleo';
import { pode, PERMISSOES_POR_PERFIL, type Permissao, type PrincipalUsuario } from '../auth/rbac';
import { enfileirar } from '../engine/tarefas';
import { TIPOS_TAREFA } from '../engine/manipuladores';
import { ErroCentral } from '../central/tipos';
import { normalizarNome } from './nome-exibicao';
import { filtroDeSaida } from '../protecao/filtro';
import { registrarRotas02A } from './rotas-02a';
import { registrarRotas02B } from './rotas-02b';
import { registrarRotas02C } from './rotas-02c';
import { registrarRotas02C2 } from './rotas-02c2';
import { registrarRotas02C3 } from './rotas-02c3';
import { registrarRotasCaderneta } from './rotas-caderneta';
import { registrarRotasConclusao } from './rotas-conclusao';
import { registrarRotasSocial } from './rotas-social';
import { registrarRotasAnexos } from './rotas-anexos';
import { registrarRotasTabula } from './rotas-tabula';
import { registrarRotasExecucao } from '../producao/execucao';
import { registrarRotasAdministracao } from '../administracao/rotas';
import { registrarRotasPerfil } from '../empresa/perfil';
import { situacaoComercial } from '../hotmart/webhook';
import { registrarRotas03E } from './rotas-03e';
import type { OpcoesApp } from '../conversas/servico';

type Variaveis = { config: Configuracao; usuario: PrincipalUsuario; sessaoWeb?: SessaoWeb };

export function criarApp(relogio: () => number = Date.now, opcoes: OpcoesApp = {}) {
  const app = new Hono<{ Bindings: Env; Variables: Variaveis }>();
  // Segredo desta instância para as chamadas INTERNAS dos agentes (nunca sai do processo).
  // Gerado sob demanda: o Workers não permite números aleatórios no escopo global.
  let segredoDaInstancia: string | undefined;
  const segredoInterno = (): string => (segredoDaInstancia ??= crypto.randomUUID());
  const ehInterno = (c: { req: { header: (n: string) => string | undefined } }) =>
    c.req.header('x-agente-interno') === segredoInterno();

  // Condicionante 3: configuração validada em TODA requisição; inválida → 503, sem servir nada.
  app.use('/api/*', async (c, next) => {
    const r = validarConfiguracao(c.env ?? {});
    if (!r.ok) return c.json({ erro: 'CONFIGURACAO_INVALIDA', detalhes: r.erros }, 503);
    // Defesa adicional: autenticação DEV só atende host local, mesmo que APP_ENV seja forjado.
    if (r.config.autenticacao === 'dev' && !ehHostLocal(c.req.url, r.config.redeLocalDeTeste))
      return c.json(
        { erro: 'CONFIGURACAO_INVALIDA', detalhes: ['Autenticação DEV só é aceita em host local'] },
        503,
      );
    c.set('config', r.config);
    // Identidade Cloudflare Access ligada (sem fallback): as rotas próprias de senha, passkey, convite, códigos e
    // Google deixam de existir (404) — a conta é a identidade individual do Access. Rollback: ACESSO_FALLBACK_LEGADO=1.
    if (
      r.config.accessIdentidade &&
      !r.config.accessIdentidade.fallbackLegado &&
      /^\/api\/(acesso\/(passkey|senha|cadastro|primeiro-acesso|convites|google)(\/|$)|fundadora\/recuperar$)/.test(
        c.req.path,
      )
    )
      return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
    // Modo `sessao`: CSRF — escritas só da própria origem (a chamada INTERNA dos agentes não passa pelo navegador).
    if (
      r.config.autenticacao === 'sessao' &&
      !ehInterno(c) &&
      !origemPermitida(c.req.raw, r.config.acessoWeb!)
    )
      return c.json({ erro: 'ORIGEM_INVALIDA' }, 403);
    // Ambiente de testes na rede local: sem o cookie do código, nada é servido (nem no próprio computador).
    if (
      r.config.redeLocalDeTeste &&
      c.req.path !== '/api/teste/entrar' &&
      !ehInterno(c) &&
      !(await acessoDeTesteLiberado(
        c.req.header('cookie') ?? null,
        c.env.CODIGO_ACESSO_TESTE ?? '',
      ))
    )
      return c.json({ erro: 'ACESSO_DE_TESTE_REQUERIDO' }, 401);
    await next();
    cabecalhosDeSeguranca(c.res.headers, r.config);
    c.header(
      'x-encanta-autenticacao',
      r.config.autenticacao === 'access'
        ? 'ACCESS; ambiente remoto de TESTES com dados ficticios'
        : r.config.autenticacao === 'sessao'
          ? 'SESSAO (passkey); ambiente de TESTES com dados ficticios'
          : 'DEV; nao utilizar com dados reais',
    );
    if (r.config.provedorIA === 'simulado') c.header('x-encanta-ia', 'SIMULADA');
    if (r.config.provedorIA === 'workers-ai')
      c.header('x-encanta-ia', 'REAL; Workers AI; plano gratuito');
  });

  // Entrada do ambiente de testes: troca o código por um cookie (HttpOnly) e volta para a tela inicial.
  // Fica ANTES do filtro de saída: não devolve dados, só redireciona ou recusa em texto simples.
  app.get('/api/teste/entrar', async (c) => {
    if (!c.get('config').redeLocalDeTeste) return c.text('Não encontrado', 404);
    if (entradaBloqueada(relogio())) return c.text('Muitas tentativas. Aguarde 1 minuto.', 429);
    const codigo = c.env.CODIGO_ACESSO_TESTE ?? '';
    const informado = c.req.query('codigo') ?? '';
    if (informado.length === 0 || !iguais(informado, codigo)) {
      registrarFalhaDeCodigo(relogio());
      return c.text('Código inválido.', 403);
    }
    zerarFalhas();
    c.header(
      'set-cookie',
      `${COOKIE_TESTE}=${await tokenDeAcesso(codigo)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800`,
    );
    c.header('cache-control', 'no-store');
    return c.redirect('/', 302);
  });

  // N4/N6 (C2/C3): filtro CENTRAL de saída por perfil, antes de qualquer rota (negação por padrão).
  app.use('/api/*', filtroDeSaida());

  app.get('/api/saude', (c) => {
    const cfg = c.get('config');
    return c.json({
      status: 'ok',
      ambiente: cfg.ambiente,
      autenticacao:
        cfg.autenticacao === 'access'
          ? 'ACCESS (TESTES)'
          : cfg.autenticacao === 'sessao'
            ? 'SESSAO (TESTES)'
            : 'DEV',
      ia:
        cfg.provedorIA === 'simulado'
          ? 'SIMULADA'
          : cfg.provedorIA === 'workers-ai'
            ? 'REAL (WORKERS AI, PLANO GRATUITO)'
            : 'DESATIVADA',
      // Versão publicada: só os 12 primeiros caracteres do SHA do commit (público); ausente se não definida.
      ...(c.env.APP_COMMIT && /^[0-9a-f]{40}$/.test(c.env.APP_COMMIT)
        ? { versao: c.env.APP_COMMIT.slice(0, 12) }
        : {}),
    });
  });

  type Ambiente = { Bindings: Env; Variables: Variaveis };

  /** Rotas que a identidade interna dos agentes pode chamar (além de qualquer GET). */
  const POST_INTERNO_PERMITIDO = new Set([
    '/api/calculos/ficha',
    '/api/simulacoes/promocao',
    '/api/entradas',
  ]);
  const autenticado = createMiddleware<Ambiente>(async (c, next) => {
    if (c.req.header('x-agente-interno') !== undefined) {
      // Identidade INTERNA dos agentes: só com o segredo da instância, só GET (ou os 3 POST
      // listados), e sempre COMO a pessoa (perfil e empresa vêm do banco, nunca do cabeçalho).
      const metodoOk =
        c.req.method === 'GET' ||
        (c.req.method === 'POST' && POST_INTERNO_PERMITIDO.has(c.req.path));
      const uid = c.req.header('x-agente-usuario');
      const emp = c.req.header('x-agente-empresa');
      const interno =
        ehInterno(c) && metodoOk && uid && emp
          ? await carregarUsuarioPorId(c.env.DB, emp, uid)
          : null;
      if (!interno) return c.json({ erro: 'NAO_AUTENTICADO' }, 401);
      c.set('usuario', interno);
      return next();
    }
    const cfg = c.get('config');
    if (cfg.autenticacao === 'sessao' && cfg.acessoWeb) {
      // Passkey + sessão própria: o cookie é só um segredo aleatório; usuário, perfil e empresa vêm do BANCO.
      const token = lerCookie(c.req.header('cookie'), nomeDoCookie(cfg.acessoWeb));
      if (!tokenBemFormado(token)) return c.json({ erro: 'NAO_AUTENTICADO' }, 401);
      const agora = relogio();
      const s = await lerSessao(c.env.DB, token, agora);
      if (!s) return c.json({ erro: 'NAO_AUTENTICADO' }, 401);
      await tocarSessao(c.env.DB, s.sessao.id, s.ultimoUsoEm, agora);
      // Identidade Access ligada: o JWT do Access também vale A CADA requisição e precisa ser da identidade vinculada
      // a esta conta (sessão do Access encerrada, política alterada ou outra pessoa = 401). Sem JWT só no rollback.
      const ai = cfg.accessIdentidade;
      if (ai) {
        const id = await identidadeDoAccess(
          c,
          cfg,
          opcoes.buscarChavesAccess ?? buscarChavesDoAccess,
          agora,
        );
        if (id) {
          const v = await usuarioDaIdentidade(c.env.DB, id);
          if (!v || v.usuarioId !== s.usuario.id) return c.json({ erro: 'NAO_AUTENTICADO' }, 401);
        } else if (!(ai.fallbackLegado && !c.req.header('cf-access-jwt-assertion')))
          return c.json({ erro: 'NAO_AUTENTICADO' }, 401);
      }
      c.set('usuario', s.usuario);
      c.set('sessaoWeb', s.sessao);
      // Assinatura da Hotmart: só afeta empresas COM compra vinculada (Encanta Doces e a Fundadora ficam de fora).
      // `/api/sessao` continua respondendo para a tela explicar o motivo; o resto fica fechado enquanto bloqueada.
      if (
        c.req.path !== '/api/sessao' &&
        (await situacaoComercial(c.env.DB, s.usuario.empresaId, agora)) === 'bloqueado'
      )
        return c.json({ erro: 'ASSINATURA_INATIVA' }, 403);
      return next();
    }
    if (cfg.autenticacao === 'access' && cfg.acesso) {
      // Ambiente remoto de TESTES: identidade vem do JWT do Cloudflare Access, verificado AQUI.
      const j = await verificarJwtAccess(
        c.req.header('cf-access-jwt-assertion'),
        cfg.acesso,
        opcoes.buscarChavesAccess ?? buscarChavesDoAccess,
        relogio(),
      );
      const ident = j.ok ? cfg.acesso.usuarios[j.email] : undefined;
      const u = ident
        ? await carregarUsuario(c.env.DB, { identificador: ident, perfil: null })
        : null;
      if (!u) return c.json({ erro: 'NAO_AUTENTICADO' }, 401);
      c.set('usuario', u);
      return next();
    }
    const reivindicacao = resolverIdentidade(c.get('config'), c.req.url, c.req.raw.headers);
    const usuario = reivindicacao ? await carregarUsuario(c.env.DB, reivindicacao) : null;
    if (!usuario) return c.json({ erro: 'NAO_AUTENTICADO' }, 401);
    c.set('usuario', usuario);
    await next();
  });

  const permissao = (p: Permissao) =>
    createMiddleware<Ambiente>(async (c, next) => {
      if (!pode(c.get('usuario'), p)) return c.json({ erro: 'SEM_PERMISSAO', permissao: p }, 403);
      await next();
    });

  app.get('/api/sessao', autenticado, permissao('sessao:ler'), async (c) => {
    const u = c.get('usuario');
    // Uma única consulta traz fuso, tema, nome de exibição e a situação da Fundadora (decidida só aqui, pelo id).
    const ctx = await contextoDaSessao(c.env.DB, c.env, u.id, u.empresaId);
    return c.json({
      usuario: u.identificador ?? u.id,
      perfil: u.perfil,
      empresa: u.empresaId,
      permissoes: PERMISSOES_POR_PERFIL[u.perfil],
      // Fuso cadastrado da empresa (D1): base das datas e períodos exibidos; campo aditivo.
      fuso: ctx.fuso,
      // Preferência da própria pessoa ("Como você gostaria de ser chamada?"); null se não definida.
      nomeExibicao: ctx.nomeExibicao,
      tema: ctx.tema,
      fundadora: ctx.fundadora,
      fundadoraAberta: ctx.fundadoraAberta,
      // Identificação da empresa (nome, logotipo, etapa 2 do cadastro concluída?); null = empresa anterior ao cadastro novo.
      empresaNome: ctx.empresaNome,
      empresaLogo: ctx.empresaLogo,
      perfilConcluido: ctx.perfilConcluido,
      // 'sem_compra' (não comercial), 'liberado' ou 'bloqueado' (assinatura inativa na Hotmart).
      assinatura: await situacaoComercial(c.env.DB, u.empresaId, relogio()),
    });
  });

  // Cada pessoa edita SÓ o próprio nome de exibição (não toca e-mail, perfil, permissões nem acesso).
  const CorpoNome = z.object({ nome: z.string().max(80) }).strict();
  app.post('/api/sessao/nome', autenticado, permissao('sessao:ler'), async (c) => {
    const corpo = CorpoNome.safeParse(await c.req.json().catch(() => null));
    if (!corpo.success) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const nome = normalizarNome(corpo.data.nome);
    if (nome === false) return c.json({ erro: 'NOME_INVALIDO' }, 422);
    const u = c.get('usuario');
    await c.env.DB.prepare(
      `INSERT INTO preferencias_usuario (usuario_id, nome_exibicao, atualizado_em) VALUES (?, ?, ?)
       ON CONFLICT (usuario_id) DO UPDATE SET nome_exibicao = excluded.nome_exibicao, atualizado_em = excluded.atualizado_em`,
    )
      .bind(u.id, nome, Date.now())
      .run();
    return c.json({ ok: true, nomeExibicao: nome });
  });

  app.get('/api/auditoria', autenticado, permissao('auditoria:ler'), async (c) => {
    // Isolamento: apenas registros da empresa do usuário autenticado.
    const r = await c.env.DB.prepare(
      `SELECT id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, fonte
         FROM auditoria WHERE empresa_id = ? ORDER BY ocorrido_em DESC LIMIT 50`,
    )
      .bind(c.get('usuario').empresaId)
      .all();
    return c.json({ registros: r.results });
  });

  const CorpoTarefa = z
    .object({ tipo: z.enum(TIPOS_TAREFA), chave_dedupe: z.string().min(1).max(200).optional() })
    .strict();

  // Condicionante 5: a requisição apenas ENFILEIRA; o processamento ocorre no Cron.
  app.post('/api/tarefas', autenticado, permissao('tarefas:enfileirar'), async (c) => {
    const corpo = CorpoTarefa.safeParse(await c.req.json().catch(() => null));
    if (!corpo.success)
      return c.json({ erro: 'ENTRADA_INVALIDA', detalhes: corpo.error.issues }, 400);
    const r = await enfileirar(
      c.env.DB,
      {
        id: crypto.randomUUID(),
        tipo: corpo.data.tipo,
        empresaId: c.get('usuario').empresaId,
        ...(corpo.data.chave_dedupe
          ? { chaveDedupe: `${c.get('usuario').empresaId}:${corpo.data.chave_dedupe}` }
          : {}),
      },
      relogio(),
    );
    return c.json({ tarefa_id: r.id, criada: r.criada, status: 'pendente' }, 202);
  });

  registrarRotas02A(app, autenticado, permissao, relogio, opcoes);
  registrarRotas02B(app, autenticado, permissao, relogio);
  registrarRotas02C(app, autenticado, permissao);
  registrarRotas02C2(app, autenticado, permissao);
  registrarRotas02C3(app, autenticado, permissao);
  registrarRotasConclusao(app, autenticado, permissao, relogio);
  registrarRotasCaderneta(app, autenticado, permissao, relogio);
  registrarRotasSocial(app, autenticado, permissao, relogio);
  registrarRotasTabula(app, autenticado, permissao, relogio, opcoes);
  registrarRotasAnexos(app, autenticado, permissao, relogio, opcoes);
  registrarRotasExecucao(app, autenticado, permissao, relogio);
  registrarRotas03E(app, autenticado, permissao, relogio, opcoes);
  registrarRotasAcesso(app, autenticado, permissao, relogio);
  registrarRotasLinks(app, relogio);
  registrarRotasAccess(app, relogio, opcoes.buscarChavesAccess ?? buscarChavesDoAccess);
  registrarRotasFundadora(app, autenticado, permissao, relogio);
  registrarRotasAdministracao(app, autenticado, permissao, relogio);
  registrarRotasPerfil(app, autenticado, permissao, relogio);

  app.notFound((c) => c.json({ erro: 'NAO_ENCONTRADO' }, 404));
  app.onError((e, c) => {
    if (e instanceof ErroCentral) return c.json({ erro: e.codigo, ...e.detalhes }, e.status);
    console.error('erro interno', e instanceof Error ? e.message : String(e));
    return c.json({ erro: 'ERRO_INTERNO' }, 500);
  });

  /**
   * Executa uma rota da própria API COMO a pessoa informada (ferramentas dos agentes). O perfil e a
   * empresa vêm do banco; RBAC, projeção de saída e demais controles valem como numa chamada da tela.
   */
  const interno = async (
    env: Env,
    usuario: PrincipalUsuario,
    metodo: 'GET' | 'POST',
    caminho: string,
    corpoJson?: unknown,
  ): Promise<{ status: number; json: unknown }> => {
    const r = await app.request(
      `http://localhost${caminho}`,
      {
        method: metodo,
        headers: {
          'x-agente-interno': segredoInterno(),
          'x-agente-usuario': usuario.id,
          'x-agente-empresa': usuario.empresaId,
          'content-type': 'application/json',
        },
        ...(corpoJson !== undefined ? { body: JSON.stringify(corpoJson) } : {}),
      },
      env,
    );
    const texto = await r.text();
    try {
      return { status: r.status, json: JSON.parse(texto) };
    } catch {
      return { status: r.status, json: null };
    }
  };
  /** Valores secretos desta instância (nunca podem aparecer numa resposta de agente). */
  const segredosConhecidos = (): string[] => [segredoInterno()];
  return Object.assign(app, { interno, segredosConhecidos });
}
