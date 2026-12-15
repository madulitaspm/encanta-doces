/**
 * Autorização e validações (etapa 6) — condicionantes 3 e 5 da Auditoria 002; T-13.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { executarComOrcamento, ProvedorSimulado } from '@encanta/ai';
import { IDS_GUARDIOES } from '@encanta/guardians';
import { ID_AGENTES } from '@encanta/schemas';
import { criarBancoSemeado, type BancoTeste } from './d1';
import { criarApp } from '../src/http/app';
import worker from '../src/worker';
import { validarConfiguracao, type Env } from '../src/config';
import {
  guardiaoPodeLer,
  guardiaoPodePropor,
  guardiaoPodeUsar,
  pode,
  PERMISSOES_POR_PERFIL,
  type Perfil,
} from '../src/auth/rbac';
import { RegistroConsumoD1 } from '../src/ai/registro-d1';

let banco: BancoTeste;
let env: Env;

beforeEach(async () => {
  banco = await criarBancoSemeado();
  env = { DB: banco.db, APP_ENV: 'test', AUTH_MODE: 'dev', AI_PROVIDER: 'simulado' };
});
afterEach(async () => banco.fechar());

const app = criarApp(() => 1_000);
// Fase 02A: usuários vêm do banco (seed/dev.sql); o identificador padrão segue o perfil.
const como = (perfil: Perfil | string, usuario = `dev-${perfil}`) => ({
  'x-dev-usuario': usuario,
  'x-dev-perfil': perfil,
});
const req = (caminho: string, init: RequestInit = {}, e: Partial<Env> = env) =>
  app.request(caminho, init, e);

describe('validação de ambiente (condicionante 3)', () => {
  const casos: [string, Partial<Env>, RegExp][] = [
    ['produção com autenticação DEV', { APP_ENV: 'production' }, /AUTH_MODE=dev é proibido/],
    ['produção com IA simulada', { APP_ENV: 'production' }, /AI_PROVIDER=simulado é proibido/],
    ['staging com autenticação DEV', { APP_ENV: 'staging' }, /AUTH_MODE=dev é proibido/],
    ['APP_ENV ausente (tratado como produção)', { APP_ENV: undefined }, /APP_ENV ausente/],
    ['APP_ENV desconhecido', { APP_ENV: 'prod' }, /tratado como production/],
    ['autenticação de produção não implementada', { AUTH_MODE: 'oidc' }, /não implementada/],
    ['provedor de IA real', { AI_PROVIDER: 'fornecedor-real' }, /não autorizado nesta fase/],
    ['orçamento inválido', { AI_ORCAMENTO_DIARIO_MICRO_USD: '-1' }, /inteiro não negativo/],
    ['sem banco', { DB: undefined as unknown as D1Database }, /Binding DB ausente/],
  ];
  it.each(casos)(
    '%s → 503 em todas as rotas, mesmo com cabeçalhos DEV',
    async (_n, ajuste, motivo) => {
      const e = { ...env, ...ajuste };
      for (const rota of ['/api/saude', '/api/sessao', '/api/auditoria']) {
        const r = await req(rota, { headers: como('proprietaria') }, e);
        expect(r.status).toBe(503);
        const corpo = (await r.json()) as { detalhes: string[] };
        expect(corpo.detalhes.join(' | ')).toMatch(motivo);
      }
    },
  );

  it('configuração local válida, com IA desativada e orçamentos', () => {
    const r = validarConfiguracao({
      ...env,
      AI_PROVIDER: undefined,
      AI_ORCAMENTO_DIARIO_MICRO_USD: '500',
      AI_ORCAMENTO_MENSAL_MICRO_USD: '9000',
      FUSO: 'UTC',
    });
    expect(r).toMatchObject({
      ok: true,
      config: {
        provedorIA: 'nenhum',
        orcamentoIA: { diarioMicroUsd: 500, mensalMicroUsd: 9000 },
        fuso: 'UTC',
      },
    });
  });

  it('respostas sinalizam autenticação DEV e IA SIMULADA', async () => {
    const r = await req('/api/saude');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      status: 'ok',
      ambiente: 'test',
      autenticacao: 'DEV',
      ia: 'SIMULADA',
    });
    expect(r.headers.get('x-encanta-ia')).toBe('SIMULADA');
    expect(r.headers.get('x-encanta-autenticacao')).toMatch(/DEV/);
  });

  it('autenticação DEV é recusada em host não local, mesmo com APP_ENV=development', async () => {
    for (const host of [
      'https://encanta-doces.exemplo.workers.dev',
      'https://10.0.0.1',
      'https://localhost.exemplo.com',
    ]) {
      const r = await req(
        `${host}/api/sessao`,
        { headers: como('proprietaria') },
        { ...env, APP_ENV: 'development' },
      );
      expect(r.status).toBe(503);
    }
    expect((await req('http://127.0.0.1/api/saude')).status).toBe(200);
  });

  it('wrangler.toml: ambiente padrão sem APP_ENV (fail-closed); variáveis DEV só em [env.local]', () => {
    const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
      .split('\n')
      .filter((l) => !l.trim().startsWith('#'))
      .join('\n');
    const padrao = toml.split('[env.local]')[0]!;
    expect(padrao).not.toMatch(/APP_ENV|AUTH_MODE|AI_PROVIDER/);
    expect(toml.split('[env.local]')[1]).toMatch(/APP_ENV = "development"/);
    expect(validarConfiguracao({ DB: banco.db }).ok).toBe(false);
  });

  it('IA simulada recusa instanciação em produção mesmo se chamada diretamente', () => {
    expect(() => new ProvedorSimulado('production', [])).toThrow(/não pode ser usada/);
  });
});

describe('autenticação DEV e autorização no servidor (T-13)', () => {
  it('sem identidade ou com perfil inválido → 401', async () => {
    expect((await req('/api/sessao')).status).toBe(401);
    expect((await req('/api/sessao', { headers: como('administrador') })).status).toBe(401);
    expect((await req('/api/sessao', { headers: como('proprietaria', 'x y; drop') })).status).toBe(
      401,
    );
  });

  it('sessão da proprietária', async () => {
    const r = await req('/api/sessao', { headers: como('proprietaria', 'dona') });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ usuario: 'dona', perfil: 'proprietaria' });
  });

  it('perfis sem permissão são bloqueados no servidor', async () => {
    for (const perfil of ['atendimento', 'marketing', 'producao']) {
      expect((await req('/api/auditoria', { headers: como(perfil) })).status).toBe(403);
      const r = await req('/api/tarefas', {
        method: 'POST',
        headers: { ...como(perfil), 'content-type': 'application/json' },
        body: JSON.stringify({ tipo: 'sistema.diagnostico' }),
      });
      expect(r.status).toBe(403);
    }
    expect(await banco.db.prepare('SELECT COUNT(*) AS n FROM tarefas').first()).toEqual({ n: 0 });
  });

  it('apenas a proprietária decide aprovações; perfis seguem p.29', () => {
    const decide = (Object.keys(PERMISSOES_POR_PERFIL) as Perfil[]).filter((p) =>
      pode({ tipo: 'usuario', id: 'x', perfil: p }, 'aprovacoes:decidir'),
    );
    expect(decide).toEqual(['proprietaria']);
    expect(pode({ tipo: 'usuario', id: 'x', perfil: 'producao' }, 'receitas:ler')).toBe(true);
    expect(pode({ tipo: 'usuario', id: 'x', perfil: 'atendimento' }, 'financeiro:ler')).toBe(false);
  });

  it('guardiões: acesso mínimo, ferramentas da allowlist e apenas propostas', () => {
    expect(guardiaoPodeUsar('precificacao', 'avaliar_preco')).toBe(true);
    expect(guardiaoPodeUsar('atendimento', 'avaliar_preco')).toBe(false);
    expect(guardiaoPodeUsar('planner', 'ferramenta_inexistente')).toBe(false);
    expect(guardiaoPodeLer('conteudo', 'financeiro')).toBe(false);
    expect(guardiaoPodeLer('financeiro', 'financeiro')).toBe(true);
    expect(guardiaoPodePropor('vendas', 'preco.alterar')).toBe(false);
    expect(guardiaoPodePropor('precificacao', 'preco.alterar')).toBe(true);
  });

  it('contrato de saída aceita exatamente os sete guardiões', () => {
    expect([...ID_AGENTES]).toEqual([...IDS_GUARDIOES]);
  });
});

describe('enfileiramento HTTP e processamento no Cron (condicionante 5)', () => {
  const postar = (corpo: unknown) =>
    req('/api/tarefas', {
      method: 'POST',
      headers: { ...como('proprietaria'), 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
    });

  it('valida a entrada', async () => {
    expect((await postar({ tipo: 'apagar_tudo' })).status).toBe(400);
    expect((await postar({ tipo: 'sistema.diagnostico', extra: 1 })).status).toBe(400);
    const r = await req('/api/tarefas', {
      method: 'POST',
      headers: como('proprietaria'),
      body: 'não json',
    });
    expect(r.status).toBe(400);
  });

  it('HTTP só enfileira (202); o Cron processa uma única vez, com dedupe', async () => {
    const r1 = await postar({ tipo: 'sistema.diagnostico', chave_dedupe: 'diag-1' });
    expect(r1.status).toBe(202);
    const t1 = (await r1.json()) as { tarefa_id: string; criada: boolean };
    expect(t1.criada).toBe(true);
    const r2 = await postar({ tipo: 'sistema.diagnostico', chave_dedupe: 'diag-1' });
    expect(await r2.json()).toMatchObject({ tarefa_id: t1.tarefa_id, criada: false });

    const auditoria = () =>
      banco.db
        .prepare(`SELECT COUNT(*) AS n FROM auditoria WHERE acao = 'diagnostico.executado'`)
        .first();
    expect(await auditoria()).toEqual({ n: 0 }); // nada processado na requisição

    const pendentes: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: (p: Promise<unknown>) => pendentes.push(p),
      passThroughOnException() {},
    } as unknown as ExecutionContext;
    const controle = {
      cron: '*/10 * * * *',
      scheduledTime: Date.now(),
      noRetry() {},
    } as ScheduledController;
    await worker.scheduled(controle, env, ctx);
    await Promise.all(pendentes);
    await worker.scheduled(controle, env, ctx);
    await Promise.all(pendentes);
    expect(await auditoria()).toEqual({ n: 1 });

    const lista = await req('/api/auditoria', { headers: como('proprietaria') });
    expect(((await lista.json()) as { registros: unknown[] }).registros).toHaveLength(1);
  });

  it('Cron conclui o trabalho DENTRO da invocação (sem depender de waitUntil, que é cortado em 30 s)', async () => {
    await postar({ tipo: 'sistema.diagnostico', chave_dedupe: 'diag-aguardado' });
    const registradas: Promise<unknown>[] = [];
    const ctx = {
      // Se o Cron dependesse do waitUntil, nada teria terminado quando o handler retorna.
      waitUntil: (p: Promise<unknown>) => registradas.push(p),
      passThroughOnException() {},
    } as unknown as ExecutionContext;
    await worker.scheduled(
      { cron: '*/2 * * * *', scheduledTime: Date.now(), noRetry() {} } as ScheduledController,
      env,
      ctx,
    );
    expect(
      await banco.db
        .prepare(`SELECT COUNT(*) AS n FROM auditoria WHERE acao = 'diagnostico.executado'`)
        .first(),
    ).toEqual({ n: 1 });
    expect(registradas).toHaveLength(0);
  });

  it('Cron com configuração inválida não processa nada', async () => {
    await postar({ tipo: 'sistema.diagnostico' });
    const pendentes: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: (p: Promise<unknown>) => pendentes.push(p),
    } as unknown as ExecutionContext;
    await worker.scheduled({} as ScheduledController, { ...env, APP_ENV: 'production' }, ctx);
    expect(pendentes).toHaveLength(0);
    expect(await banco.db.prepare(`SELECT status FROM tarefas`).first()).toEqual({
      status: 'pendente',
    });
  });

  it('rota inexistente → 404', async () => {
    expect((await req('/api/nada')).status).toBe(404);
  });
});

describe('orçamento de IA concorrente no D1 (condicionante 4; Auditoria 003, ponto 1)', () => {
  const precoFicticio = { microUsdPorTokenEntrada: 1, microUsdPorTokenSaida: 2 };
  const fixtures = [
    { proposito: 'extrair' as const, entrada: 'receita de teste', conteudo: { ok: true } },
  ];
  const requisicao = {
    proposito: 'extrair' as const,
    entrada: 'receita de teste',
    maxTokensSaida: 10,
  }; // limite 36
  const periodo = { dia: '2026-11-26', mes: '2026-11' };
  const reserva = (id: string, limite: number, extra: Partial<{ dia: string }> = {}) => ({
    id,
    provedor: 'SIMULADO',
    simulacao: true,
    proposito: 'extrair',
    estimadoMicroUsd: 1,
    limiteMicroUsd: limite,
    periodo: { ...periodo, ...(extra.dia ? { dia: extra.dia } : {}) },
    agora: 0,
  });

  it('20 reservas concorrentes de limite 26 com orçamento de 100: exatamente 3 aceitas (pelo limite, não pela estimativa)', async () => {
    const registro = new RegistroConsumoD1(banco.db);
    const r = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        registro.reservar(reserva(`r${i}`, 26), { diarioMicroUsd: 100, mensalMicroUsd: 10_000 }),
      ),
    );
    expect(r.filter((x) => x.ok)).toHaveLength(3);
    expect(await registro.totalPeriodo('periodo_dia', periodo.dia)).toBe(78);
  });

  it('20 chamadas concorrentes de ponta a ponta: o total registrado nunca excede o orçamento', async () => {
    const registro = new RegistroConsumoD1(banco.db);
    const provedor = new ProvedorSimulado('test', fixtures, precoFicticio);
    const r = await Promise.allSettled(
      Array.from({ length: 20 }, () =>
        executarComOrcamento(
          {
            provedor,
            registro,
            orcamento: { diarioMicroUsd: 100, mensalMicroUsd: 10_000 },
            periodo,
            agora: () => 0,
            novoId: () => crypto.randomUUID(),
          },
          requisicao,
        ),
      ),
    );
    const aceitas = r.filter((x) => x.status === 'fulfilled').length;
    expect(aceitas).toBeGreaterThanOrEqual(2);
    expect(
      r
        .filter((x) => x.status === 'rejected')
        .every((x) => (x as PromiseRejectedResult).reason.codigo === 'ORCAMENTO_EXCEDIDO'),
    ).toBe(true);
    expect(await registro.totalPeriodo('periodo_dia', periodo.dia)).toBeLessThanOrEqual(100);
    const linhas = await banco.db
      .prepare(
        `SELECT status, simulacao, provedor, limite_reservado_micro_usd AS lim, desfecho FROM ia_consumo`,
      )
      .all();
    expect(linhas.results).toHaveLength(aceitas);
    expect(
      linhas.results.every(
        (l) =>
          l.status === 'liquidado' &&
          l.simulacao === 1 &&
          l.provedor === 'SIMULADO' &&
          l.lim === 36 &&
          l.desfecho === 'sucesso',
      ),
    ).toBe(true);
  });

  it('limite mensal também é respeitado', async () => {
    const registro = new RegistroConsumoD1(banco.db);
    const o = { diarioMicroUsd: 100, mensalMicroUsd: 100 };
    expect(await registro.reservar(reserva('a', 60), o)).toEqual({ ok: true });
    expect(await registro.reservar(reserva('b', 60, { dia: '2026-11-27' }), o)).toEqual({
      ok: false,
      motivo: 'ORCAMENTO',
    });
  });

  it('liquidação idempotente: repetir devolve ja_liquidado; valores diferentes, conflito; id desconhecido, inexistente', async () => {
    const registro = new RegistroConsumoD1(banco.db);
    await registro.reservar(reserva('z', 10), { diarioMicroUsd: 100, mensalMicroUsd: 100 });
    const l = { custoMicroUsd: 5, tokensEntrada: 1, tokensSaida: 1, desfecho: 'sucesso' as const };
    expect(await registro.liquidar('z', l, 1)).toBe('liquidado');
    expect(await registro.liquidar('z', l, 2)).toBe('ja_liquidado');
    expect(await registro.liquidar('z', { ...l, custoMicroUsd: 6 }, 3)).toBe('conflito');
    expect(await registro.liquidar('nada', l, 4)).toBe('inexistente');
    expect(await registro.totalPeriodo('periodo_mes', '2026-11')).toBe(5);
    await expect(registro.liquidar('z', { ...l, custoMicroUsd: 2 ** 60 }, 5)).rejects.toThrow(
      RangeError,
    );
    await expect(
      registro.reservar(
        { ...reserva('w', 1), estimadoMicroUsd: 2 },
        { diarioMicroUsd: 1, mensalMicroUsd: 1 },
      ),
    ).rejects.toThrow(RangeError);
    await expect(
      registro.reservar(reserva('v', -1), { diarioMicroUsd: 1, mensalMicroUsd: 1 }),
    ).rejects.toThrow(RangeError);
  });

  it('liquidações concorrentes idênticas: uma liquida, as demais são ja_liquidado', async () => {
    const registro = new RegistroConsumoD1(banco.db);
    await registro.reservar(reserva('c', 10), { diarioMicroUsd: 100, mensalMicroUsd: 100 });
    const l = { custoMicroUsd: 7, tokensEntrada: 1, tokensSaida: 1, desfecho: 'sucesso' as const };
    const r = await Promise.all(Array.from({ length: 5 }, () => registro.liquidar('c', l, 1)));
    expect(r.filter((x) => x === 'liquidado')).toHaveLength(1);
    expect(r.filter((x) => x === 'ja_liquidado')).toHaveLength(4);
  });

  it('violação do limite registrada no D1 bloqueia novas reservas (IA_BLOQUEADA)', async () => {
    const registro = new RegistroConsumoD1(banco.db);
    const o = { diarioMicroUsd: 1_000, mensalMicroUsd: 1_000 };
    await registro.reservar(reserva('x', 10), o);
    await registro.liquidar(
      'x',
      { custoMicroUsd: 50, tokensEntrada: 1, tokensSaida: 1, desfecho: 'sucesso' },
      1,
    );
    expect(await registro.iaBloqueada()).toBe(true);
    expect(await registro.reservar(reserva('y', 1), o)).toEqual({
      ok: false,
      motivo: 'IA_BLOQUEADA',
    });
  });

  it('reserva aberta (processo interrompido) conta pelo limite e é reconciliada pelo limite após expirar', async () => {
    const registro = new RegistroConsumoD1(banco.db);
    await registro.reservar(reserva('p', 30), { diarioMicroUsd: 100, mensalMicroUsd: 100 });
    expect(await registro.totalPeriodo('periodo_dia', periodo.dia)).toBe(30);
    expect(await registro.reconciliarExpiradas(1_000, 60_000)).toBe(0); // ainda não expirou
    expect(await registro.reconciliarExpiradas(60_000, 60_000)).toBe(1);
    expect(await registro.reconciliarExpiradas(120_000, 60_000)).toBe(0); // idempotente
    const l = await banco.db
      .prepare(`SELECT status, custo_real_micro_usd AS c, desfecho FROM ia_consumo WHERE id='p'`)
      .first();
    expect(l).toEqual({ status: 'liquidado', c: 30, desfecho: 'expirada' });
  });

  it('migração 0002 rejeita limite negativo e desfecho inválido', async () => {
    const ins = (lim: number, desfecho: string | null) =>
      banco.db
        .prepare(
          `INSERT INTO ia_consumo (id, periodo_dia, periodo_mes, provedor, simulacao, proposito, status,
             custo_estimado_micro_usd, limite_reservado_micro_usd, desfecho, criado_em)
           VALUES (?, '2026-11-26', '2026-11', 'SIMULADO', 1, 'extrair', 'reservado', 0, ?, ?, 0)`,
        )
        .bind(crypto.randomUUID(), lim, desfecho)
        .run();
    await expect(ins(-1, null)).rejects.toThrow(/CHECK/);
    await expect(ins(1, 'qualquer')).rejects.toThrow(/CHECK/);
    await expect(ins(1, 'expirada')).resolves.toBeDefined();
  });
});
