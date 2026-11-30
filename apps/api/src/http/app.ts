import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import { validarConfiguracao, type Configuracao, type Env } from '../config';
import { carregarUsuario, ehHostLocal, resolverIdentidade } from '../auth/identidade';
import { pode, PERMISSOES_POR_PERFIL, type Permissao, type PrincipalUsuario } from '../auth/rbac';
import { enfileirar } from '../engine/tarefas';
import { TIPOS_TAREFA } from '../engine/manipuladores';
import { ErroCentral } from '../central/tipos';
import { fusoDaEmpresa } from '../central/consultas';
import { filtroDeSaida } from '../protecao/filtro';
import { registrarRotas02A } from './rotas-02a';
import { registrarRotas02B } from './rotas-02b';
import { registrarRotas02C } from './rotas-02c';
import { registrarRotas02C2 } from './rotas-02c2';
import { registrarRotas02C3 } from './rotas-02c3';
import { registrarRotas03E } from './rotas-03e';
import type { OpcoesApp } from '../conversas/servico';

type Variaveis = { config: Configuracao; usuario: PrincipalUsuario };

export function criarApp(relogio: () => number = Date.now, opcoes: OpcoesApp = {}) {
  const app = new Hono<{ Bindings: Env; Variables: Variaveis }>();

  // Condicionante 3: configuração validada em TODA requisição; inválida → 503, sem servir nada.
  app.use('/api/*', async (c, next) => {
    const r = validarConfiguracao(c.env ?? {});
    if (!r.ok) return c.json({ erro: 'CONFIGURACAO_INVALIDA', detalhes: r.erros }, 503);
    // Defesa adicional: autenticação DEV só atende host local, mesmo que APP_ENV seja forjado.
    if (r.config.autenticacao === 'dev' && !ehHostLocal(c.req.url))
      return c.json(
        { erro: 'CONFIGURACAO_INVALIDA', detalhes: ['Autenticação DEV só é aceita em host local'] },
        503,
      );
    c.set('config', r.config);
    await next();
    c.header('x-encanta-autenticacao', 'DEV; nao utilizar com dados reais');
    if (r.config.provedorIA === 'simulado') c.header('x-encanta-ia', 'SIMULADA');
  });

  // N4/N6 (C2/C3): filtro CENTRAL de saída por perfil, antes de qualquer rota (negação por padrão).
  app.use('/api/*', filtroDeSaida());

  app.get('/api/saude', (c) => {
    const cfg = c.get('config');
    return c.json({
      status: 'ok',
      ambiente: cfg.ambiente,
      autenticacao: 'DEV',
      ia: cfg.provedorIA === 'simulado' ? 'SIMULADA' : 'DESATIVADA',
    });
  });

  type Ambiente = { Bindings: Env; Variables: Variaveis };

  const autenticado = createMiddleware<Ambiente>(async (c, next) => {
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
    return c.json({
      usuario: u.identificador ?? u.id,
      perfil: u.perfil,
      empresa: u.empresaId,
      permissoes: PERMISSOES_POR_PERFIL[u.perfil],
      // Fuso cadastrado da empresa (D1): base das datas e períodos exibidos; campo aditivo.
      fuso: await fusoDaEmpresa(c.env.DB, u.empresaId),
    });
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
  registrarRotas03E(app, autenticado, permissao, relogio, opcoes);

  app.notFound((c) => c.json({ erro: 'NAO_ENCONTRADO' }, 404));
  app.onError((e, c) => {
    if (e instanceof ErroCentral) return c.json({ erro: e.codigo, ...e.detalhes }, e.status);
    console.error('erro interno', e instanceof Error ? e.message : String(e));
    return c.json({ erro: 'ERRO_INTERNO' }, 500);
  });
  return app;
}
