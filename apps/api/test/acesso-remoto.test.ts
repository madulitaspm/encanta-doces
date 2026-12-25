import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/http/app';
import { validarConfiguracao, type Env } from '../src/config';
import {
  buscarChavesDoAccess,
  lerMapaDeUsuarios,
  limparCacheDeChaves,
  verificarJwtAccess,
  type ConjuntoChaves,
} from '../src/auth/access';
import worker from '../src/worker';
import { criarBancoSemeado, type BancoTeste } from './d1';

/**
 * Ambiente REMOTO de testes (Cloudflare Access): a identidade vem do JWT verificado NO SERVIDOR.
 * Tudo local (chaves geradas no teste; nenhuma rede, nenhum recurso remoto).
 */
const TIME = 'encanta.cloudflareaccess.com';
const AUD = 'a'.repeat(64);
const AGORA = 1_800_000_000_000;
const b64 = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const txt = (o: unknown) => b64(new TextEncoder().encode(JSON.stringify(o)));

async function par() {
  const k = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', k.publicKey)) as { n: string; e: string };
  return { privada: k.privateKey, jwk };
}
let chaveA: Awaited<ReturnType<typeof par>>;
let chaveB: Awaited<ReturnType<typeof par>>;
const assinar = async (
  privada: CryptoKey,
  corpo: Record<string, unknown>,
  cab: Record<string, unknown> = {},
) => {
  const h = txt({ alg: 'RS256', kid: 'k1', typ: 'JWT', ...cab });
  const p = txt(corpo);
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privada,
    new TextEncoder().encode(`${h}.${p}`),
  );
  return `${h}.${p}.${b64(sig)}`;
};
const corpoOk = (extra: Record<string, unknown> = {}) => ({
  iss: `https://${TIME}`,
  aud: [AUD],
  email: 'dona@teste.example',
  iat: AGORA / 1000 - 10,
  nbf: AGORA / 1000 - 10,
  exp: AGORA / 1000 + 3600,
  ...extra,
});
const chaves = (): ConjuntoChaves => ({
  keys: [{ kid: 'k1', kty: 'RSA', alg: 'RS256', n: chaveA.jwk.n, e: chaveA.jwk.e }],
});

let banco: BancoTeste | undefined;
afterEach(async () => {
  await banco?.fechar();
  banco = undefined;
  limparCacheDeChaves();
});
const ENV_BASE = {
  APP_ENV: 'staging',
  AUTH_MODE: 'access',
  AMBIENTE_TESTE_REMOTO: '1',
  // Cloudflare Access está DESATIVADO (decisão D1); este arquivo testa o código DORMENTE com a habilitação explícita.
  ACCESS_LEGADO_HABILITADO: '1',
  ACCESS_TEAM_DOMAIN: TIME,
  ACCESS_AUD: AUD,
  ACESSO_USUARIOS:
    'dona@teste.example=dona;producao@teste.example=dev-producao;fora@teste.example=inativa',
  AI_PROVIDER: 'nenhum',
};
async function ambiente(extra: Partial<Env> = {}) {
  chaveA ??= await par();
  chaveB ??= await par();
  banco = await criarBancoSemeado();
  const env: Env = { DB: banco.db, ...ENV_BASE, ...extra };
  const app = criarApp(() => AGORA, { buscarChavesAccess: async () => chaves() });
  const pedir = (caminho: string, h: Record<string, string> = {}) =>
    Promise.resolve(app.request(caminho, { headers: h }, env));
  return { env, app, pedir };
}

describe('JWT do Cloudflare Access verificado no servidor', () => {
  it('token válido → usuário e perfil vêm do BANCO (não do token)', async () => {
    const { pedir } = await ambiente();
    const t = await assinar(chaveA.privada, corpoOk());
    const r = await pedir('/api/sessao', { 'cf-access-jwt-assertion': t });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ usuario: 'dona', perfil: 'proprietaria' });
    const t2 = await assinar(chaveA.privada, corpoOk({ email: 'producao@teste.example' }));
    const r2 = await pedir('/api/sessao', { 'cf-access-jwt-assertion': t2 });
    expect(await r2.json()).toMatchObject({ usuario: 'dev-producao', perfil: 'producao' });
  });

  it('sem token, com cabeçalho de perfil de desenvolvimento ou com token adulterado: 401', async () => {
    const { pedir } = await ambiente();
    expect((await pedir('/api/sessao')).status).toBe(401);
    expect((await pedir('/api/sessao', { 'x-dev-usuario': 'dona' })).status).toBe(401);
    expect(
      (await pedir('/api/sessao', { 'x-dev-usuario': 'dona', 'x-dev-perfil': 'proprietaria' }))
        .status,
    ).toBe(401);
    const t = await assinar(chaveA.privada, corpoOk());
    const [h, p, s] = t.split('.');
    const adulterado = `${h}.${txt(corpoOk({ email: 'producao@teste.example' }))}.${s}`;
    expect((await pedir('/api/sessao', { 'cf-access-jwt-assertion': adulterado })).status).toBe(
      401,
    );
    expect(p).toBeTruthy();
  });

  it.each([
    ['assinado por OUTRA chave', async () => assinar(chaveB.privada, corpoOk())],
    ['expirado', async () => assinar(chaveA.privada, corpoOk({ exp: AGORA / 1000 - 3600 }))],
    [
      'ainda não válido',
      async () => assinar(chaveA.privada, corpoOk({ nbf: AGORA / 1000 + 3600 })),
    ],
    ['audiência errada', async () => assinar(chaveA.privada, corpoOk({ aud: ['b'.repeat(64)] }))],
    [
      'emissor errado',
      async () => assinar(chaveA.privada, corpoOk({ iss: 'https://outro.cloudflareaccess.com' })),
    ],
    ['sem e-mail', async () => assinar(chaveA.privada, corpoOk({ email: undefined }))],
    [
      'e-mail fora da lista',
      async () => assinar(chaveA.privada, corpoOk({ email: 'intruso@teste.example' })),
    ],
    [
      'usuário mapeado mas INATIVO',
      async () => assinar(chaveA.privada, corpoOk({ email: 'fora@teste.example' })),
    ],
    ['algoritmo "none"', async () => `${txt({ alg: 'none', kid: 'k1' })}.${txt(corpoOk())}.`],
    ['HS256', async () => assinar(chaveA.privada, corpoOk(), { alg: 'HS256' })],
    ['kid desconhecido', async () => assinar(chaveA.privada, corpoOk(), { kid: 'zzz' })],
    ['lixo', async () => 'abc.def'],
  ])('recusa: %s', async (_nome, gerar) => {
    const { pedir } = await ambiente();
    const r = await pedir('/api/sessao', { 'cf-access-jwt-assertion': await gerar() });
    expect(r.status).toBe(401);
  });

  it('aud como texto simples também vale; a tolerância de relógio é de 60 s', async () => {
    const { pedir } = await ambiente();
    const t = await assinar(chaveA.privada, corpoOk({ aud: AUD, exp: AGORA / 1000 - 30 }));
    expect((await pedir('/api/sessao', { 'cf-access-jwt-assertion': t })).status).toBe(200);
    const t2 = await assinar(chaveA.privada, corpoOk({ exp: AGORA / 1000 - 61 }));
    expect((await pedir('/api/sessao', { 'cf-access-jwt-assertion': t2 })).status).toBe(401);
  });

  it('motivos de recusa do verificador (sem vazar detalhes na API)', async () => {
    chaveA ??= await par();
    const busca = async () => chaves();
    const p = { teamDomain: TIME, aud: AUD };
    expect(await verificarJwtAccess(undefined, p, busca, AGORA)).toEqual({
      ok: false,
      motivo: 'SEM_TOKEN',
    });
    expect(await verificarJwtAccess('x'.repeat(9000), p, busca, AGORA)).toMatchObject({
      motivo: 'SEM_TOKEN',
    });
    const t = await assinar(chaveA.privada, corpoOk({ exp: 1 }));
    expect(await verificarJwtAccess(t, p, busca, AGORA)).toEqual({ ok: false, motivo: 'EXPIRADO' });
    const ok = await assinar(chaveA.privada, corpoOk({ email: 'DONA@Teste.Example' }));
    expect(await verificarJwtAccess(ok, p, busca, AGORA)).toMatchObject({
      ok: true,
      email: 'dona@teste.example',
    });
    // modo de identidade: o assunto (sub) é obrigatório
    expect(await verificarJwtAccess(ok, p, busca, AGORA, true)).toEqual({
      ok: false,
      motivo: 'SEM_ASSUNTO',
    });
  });

  it('rotação de chaves: kid novo força uma recarga das chaves', async () => {
    chaveA ??= await par();
    chaveB ??= await par();
    let chamadas = 0;
    const busca = async (_t: string, forcar: boolean): Promise<ConjuntoChaves> => {
      chamadas += 1;
      return forcar
        ? { keys: [{ kid: 'k2', kty: 'RSA', n: chaveB.jwk.n, e: chaveB.jwk.e }] }
        : chaves();
    };
    const t = await assinar(chaveB.privada, corpoOk(), { kid: 'k2' });
    expect(await verificarJwtAccess(t, { teamDomain: TIME, aud: AUD }, busca, AGORA)).toMatchObject(
      { ok: true },
    );
    expect(chamadas).toBe(2);
  });
});

describe('configuração do ambiente remoto (fail-closed)', () => {
  const ok = (extra: Partial<Env> = {}) =>
    validarConfiguracao({ DB: {} as D1Database, ...ENV_BASE, ...extra });
  it('completa em staging: aceita; sem IA simulada e sem rede local', () => {
    const r = ok();
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.config.autenticacao).toBe('access');
      expect(r.config.acesso?.usuarios['dona@teste.example']).toBe('dona');
      expect(r.config.processarNaRequisicao).toBe(false);
    }
  });
  it('PROCESSAR_NA_REQUISICAO só vale no ambiente remoto de testes', () => {
    const r = ok({ PROCESSAR_NA_REQUISICAO: '1' });
    expect(r.ok && r.config.processarNaRequisicao).toBe(true);
    const local = validarConfiguracao({
      DB: {} as D1Database,
      APP_ENV: 'development',
      AUTH_MODE: 'dev',
      AI_PROVIDER: 'nenhum',
      PROCESSAR_NA_REQUISICAO: '1',
    });
    expect(local.ok && local.config.processarNaRequisicao).toBe(false);
  });
  it.each([
    ['produção + access', { APP_ENV: 'production' }, /APP_ENV=staging/],
    ['development + access', { APP_ENV: 'development' }, /APP_ENV=staging/],
    [
      'sem declarar ambiente de testes',
      { AMBIENTE_TESTE_REMOTO: undefined },
      /AMBIENTE_TESTE_REMOTO=1/,
    ],
    ['domínio do time inválido', { ACCESS_TEAM_DOMAIN: 'evil.example.com' }, /ACCESS_TEAM_DOMAIN/],
    ['AUD inválido', { ACCESS_AUD: 'abc' }, /ACCESS_AUD/],
    ['sem usuários', { ACESSO_USUARIOS: undefined }, /ACESSO_USUARIOS/],
    ['usuário mal formado', { ACESSO_USUARIOS: 'sem-arroba=dona' }, /ACESSO_USUARIOS/],
    ['IA simulada', { AI_PROVIDER: 'simulado' }, /simulado/],
    [
      'rede local de testes',
      { TESTE_REDE_LOCAL: '1', CODIGO_ACESSO_TESTE: '12345678' },
      /TESTE_REDE_LOCAL/,
    ],
  ])('recusa: %s', (_n, extra, re) => {
    const r = ok(extra as Partial<Env>);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erros.join('\n')).toMatch(re);
  });
  it('produção continua bloqueada com qualquer modo e Workers AI não vale fora dos ambientes de testes', () => {
    for (const AUTH_MODE of ['access', 'dev', 'x'])
      expect(
        validarConfiguracao({
          DB: {} as D1Database,
          APP_ENV: 'production',
          AUTH_MODE,
          AI_PROVIDER: 'workers-ai',
        }).ok,
      ).toBe(false);
    expect(
      validarConfiguracao({
        DB: {} as D1Database,
        APP_ENV: 'staging',
        AUTH_MODE: 'dev',
        AI_PROVIDER: 'nenhum',
      }).ok,
    ).toBe(false);
  });
  it('API recusa tudo (503) se a configuração remota estiver incompleta, mesmo com token válido', async () => {
    const { pedir } = await ambiente({ ACCESS_AUD: undefined });
    const t = await assinar(chaveA.privada, corpoOk());
    expect((await pedir('/api/sessao', { 'cf-access-jwt-assertion': t })).status).toBe(503);
  });
  it('/api/saude é pública e diz a verdade; resposta marca o ambiente como de TESTES', async () => {
    const { pedir } = await ambiente();
    const r = await pedir('/api/saude');
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ autenticacao: 'ACCESS (TESTES)', ambiente: 'staging' });
    expect(r.headers.get('x-encanta-autenticacao')).toMatch(/TESTES com dados ficticios/);
  });
  it('o código de acesso de teste local NÃO existe no remoto (404 em /api/teste/entrar)', async () => {
    const { pedir } = await ambiente();
    expect((await pedir('/api/teste/entrar?codigo=12345678')).status).toBe(404);
  });
});

describe('mapa de usuários e chaves do Access', () => {
  it('lê o mapa, normaliza e-mails e recusa entradas ruins', () => {
    expect(lerMapaDeUsuarios('A@x.com=dona; b@x.com = prod ')).toEqual({
      'a@x.com': 'dona',
      'b@x.com': 'prod',
    });
    for (const ruim of [
      undefined,
      '',
      ';',
      'a@x.com',
      'a@x.com=',
      '=dona',
      'a@x.com=d;a@x.com=e',
      'a@x.com=d=e',
      'a@x.com=nome inválido!',
    ])
      expect(lerMapaDeUsuarios(ruim)).toBeNull();
    const muitos = Array.from({ length: 11 }, (_, i) => `u${i}@x.com=d${i}`).join(';');
    expect(lerMapaDeUsuarios(muitos)).toBeNull();
  });
  it('busca as chaves em https://<time>/cdn-cgi/access/certs, guarda em memória e não explode se a rede cair', async () => {
    const original = globalThis.fetch;
    const urls: string[] = [];
    let falhar = false;
    globalThis.fetch = (async (u: RequestInfo | URL) => {
      urls.push(String(u));
      if (falhar) throw new Error('sem rede');
      return new Response(
        JSON.stringify({ keys: [{ kid: 'k1', kty: 'RSA', n: 'x', e: 'AQAB' }] }),
        { status: 200 },
      );
    }) as typeof fetch;
    try {
      const a = await buscarChavesDoAccess(TIME, false);
      const b = await buscarChavesDoAccess(TIME, false);
      expect(a?.keys[0]?.kid).toBe('k1');
      expect(b).toBe(a);
      expect(urls).toEqual([`https://${TIME}/cdn-cgi/access/certs`]);
      falhar = true;
      expect(await buscarChavesDoAccess(TIME, true)).toBe(a); // recarga forçada recente é ignorada
      limparCacheDeChaves();
      expect(await buscarChavesDoAccess(TIME, false)).toBeNull(); // sem cache e sem rede: nada
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('fluxo completo no ambiente remoto (Worker real em memória): Guardião responde sem esperar o Cron', () => {
  const resposta = (texto: string) => ({
    choices: [
      {
        message: {
          content: JSON.stringify({ acao: 'responder', texto, fontes: [], numeros: [] }),
        },
      },
    ],
    usage: { prompt_tokens: 1200, completion_tokens: 80 },
  });
  const IA_ENV = {
    AI_PROVIDER: 'workers-ai',
    IA_MODELO: '@cf/openai/gpt-oss-120b',
    IA_CONFIRMA_PLANO_GRATUITO: '1',
    IA_LIMITE_NEURONS_DIA: '8000',
    IA_LIMITE_CHAMADAS_DIA: '60',
    IA_NEURONS_ENTRADA_POR_MILHAO: '31818',
    IA_NEURONS_SAIDA_POR_MILHAO: '68182',
    PROCESSAR_NA_REQUISICAO: '1',
  };
  it('com JWT válido: conversa → mensagem → resposta do modelo (waitUntil) → leitura; sem JWT nada chega ao modelo', async () => {
    chaveA ??= await par();
    banco = await criarBancoSemeado();
    const chamadas: unknown[] = [];
    const env = {
      DB: banco.db,
      ...ENV_BASE,
      ...IA_ENV,
      AI: {
        async run(_m: string, entrada: unknown) {
          chamadas.push(entrada);
          return resposta('Bom dia! Estoque sob controle.');
        },
      },
    } as unknown as Env;
    const pendentes: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: (p: Promise<unknown>) => void pendentes.push(p),
      passThroughOnException() {},
    } as unknown as ExecutionContext;
    // o relógio real é usado pelo Worker: o token precisa valer agora
    const agora = Math.floor(Date.now() / 1000);
    const jwt = await assinar(
      chaveA.privada,
      corpoOk({ iat: agora - 10, nbf: agora - 10, exp: agora + 3600 }),
    );
    const antes = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(chaves()), { status: 200 })) as typeof fetch;
    try {
      const chamar = (metodo: string, caminho: string, corpo?: unknown, autenticado = true) =>
        worker.fetch(
          new Request(`https://teste.exemplo${caminho}`, {
            method: metodo,
            headers: {
              'content-type': 'application/json',
              ...(autenticado ? { 'cf-access-jwt-assertion': jwt } : {}),
            },
            ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
          }),
          env,
          ctx,
        );
      expect((await chamar('POST', '/api/conversas', { sala: 'producao' }, false)).status).toBe(
        401,
      );
      const c = (await (await chamar('POST', '/api/conversas', { sala: 'producao' })).json()) as {
        id: string;
      };
      const m = await chamar('POST', `/api/conversas/${c.id}/mensagens`, {
        texto: 'Como está o estoque?',
        chave_idempotencia: 'remoto-0000000001',
      });
      expect(m.status).toBe(202);
      await Promise.all(pendentes);
      const d = (await (await chamar('GET', `/api/conversas/${c.id}`)).json()) as {
        mensagens: { resposta: { estado: string; texto: string; modelo: string } | null }[];
      };
      expect(d.mensagens.at(-1)!.resposta).toMatchObject({
        estado: 'respondida',
        texto: 'Bom dia! Estoque sob controle.',
        modelo: '@cf/openai/gpt-oss-120b',
      });
      expect(chamadas).toHaveLength(1);
      // consumo contado no banco (global e da empresa)
      const g = await banco.db
        .prepare('SELECT chamadas, neurons_estimados FROM agente_consumo_global')
        .first<{ chamadas: number; neurons_estimados: number }>();
      expect(g).toMatchObject({ chamadas: 1 });
      expect(g!.neurons_estimados).toBeGreaterThan(0);
    } finally {
      globalThis.fetch = antes;
    }
  });

  it('sem PROCESSAR_NA_REQUISICAO a fila espera o Cron (nada é processado na requisição)', async () => {
    chaveA ??= await par();
    banco = await criarBancoSemeado();
    let chamadas = 0;
    const env = {
      DB: banco.db,
      ...ENV_BASE,
      ...IA_ENV,
      PROCESSAR_NA_REQUISICAO: undefined,
      AI: {
        async run() {
          chamadas += 1;
          return resposta('x');
        },
      },
    } as unknown as Env;
    const pendentes: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: (p: Promise<unknown>) => void pendentes.push(p),
      passThroughOnException() {},
    } as unknown as ExecutionContext;
    const agora = Math.floor(Date.now() / 1000);
    const jwt = await assinar(
      chaveA.privada,
      corpoOk({ iat: agora - 10, nbf: agora - 10, exp: agora + 3600 }),
    );
    const antes = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(chaves()), { status: 200 })) as typeof fetch;
    try {
      const chamar = (metodo: string, caminho: string, corpo?: unknown) =>
        worker.fetch(
          new Request(`https://teste.exemplo${caminho}`, {
            method: metodo,
            headers: { 'content-type': 'application/json', 'cf-access-jwt-assertion': jwt },
            ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
          }),
          env,
          ctx,
        );
      const c = (await (await chamar('POST', '/api/conversas', { sala: 'producao' })).json()) as {
        id: string;
      };
      await chamar('POST', `/api/conversas/${c.id}/mensagens`, {
        texto: 'oi',
        chave_idempotencia: 'remoto-0000000002',
      });
      await Promise.all(pendentes);
      expect(chamadas).toBe(0);
    } finally {
      globalThis.fetch = antes;
    }
  });
});

describe('seed do ambiente remoto de testes (fictício, idempotente, sem e-mails)', () => {
  it('cria só a empresa de teste e 4 perfis; reaplicar não duplica; nenhum e-mail no arquivo', async () => {
    const { criarBancoTeste, aplicarMigracao } = await import('./d1');
    const b = await criarBancoTeste();
    try {
      await aplicarMigracao(b.db, 'seed/remoto-teste.sql');
      await aplicarMigracao(b.db, 'seed/remoto-teste.sql');
      const u = await b.db
        .prepare('SELECT identificador, perfil, empresa_id FROM usuarios ORDER BY identificador')
        .all<{ identificador: string; perfil: string; empresa_id: string }>();
      expect(u.results.map((x) => `${x.identificador}:${x.perfil}`)).toEqual([
        'teste-atendimento:atendimento',
        'teste-marketing:marketing',
        'teste-producao:producao',
        'teste-proprietaria:proprietaria',
      ]);
      expect(new Set(u.results.map((x) => x.empresa_id))).toEqual(new Set(['emp-teste']));
      const e = await b.db.prepare('SELECT ficticia FROM empresas').all<{ ficticia: number }>();
      expect(e.results).toEqual([{ ficticia: 1 }]);
      const { readFileSync } = await import('node:fs');
      expect(
        readFileSync(new URL('../seed/remoto-teste.sql', import.meta.url), 'utf8').replace(
          /^--.*$/gm,
          '',
        ),
      ).not.toMatch(/@/);
    } finally {
      await b.fechar();
    }
  });
});

describe('plano gratuito: 50 consultas ao D1 por invocação (contador e fechamento do turno)', () => {
  it('contarD1 conta first/all/run/raw, cada instrução de um lote e exec; o banco funciona normalmente', async () => {
    const { contarD1 } = await import('../src/db/contador');
    banco = await criarBancoSemeado();
    const c = contarD1(banco.db);
    expect(c.total()).toBe(0);
    await c.db.prepare('SELECT 1 AS x').first();
    await c.db.prepare('SELECT id FROM empresas').all();
    await c.db.prepare('SELECT ?').bind(1).raw();
    expect(c.total()).toBe(3);
    const r = await c.db.batch([c.db.prepare('SELECT 1'), c.db.prepare('SELECT 2')]);
    expect(r).toHaveLength(2);
    expect(c.total()).toBe(5);
    await c.db.exec('SELECT 1');
    expect(c.total()).toBe(6);
  });

  it('LIMITE_CONSULTAS_D1: aceita 10–50 e recusa o resto', () => {
    const base = { DB: {} as D1Database, ...ENV_BASE };
    for (const v of ['10', '45', '50']) {
      const r = validarConfiguracao({ ...base, LIMITE_CONSULTAS_D1: v });
      expect(r.ok && r.config.limiteConsultasD1).toBe(Number(v));
    }
    for (const v of ['9', '51', 'abc', '-1', '1000'])
      expect(validarConfiguracao({ ...base, LIMITE_CONSULTAS_D1: v }).ok).toBe(false);
    const sem = validarConfiguracao(base);
    expect(sem.ok && sem.config.limiteConsultasD1).toBeNull();
  });

  async function turno(respostas: unknown[], limite: string) {
    chaveA ??= await par();
    banco = await criarBancoSemeado();
    const prompts: string[] = [];
    let i = 0;
    const env = {
      DB: banco.db,
      ...ENV_BASE,
      AI_PROVIDER: 'workers-ai',
      IA_MODELO: '@cf/openai/gpt-oss-120b',
      IA_CONFIRMA_PLANO_GRATUITO: '1',
      IA_LIMITE_NEURONS_DIA: '8000',
      IA_LIMITE_CHAMADAS_DIA: '60',
      IA_NEURONS_ENTRADA_POR_MILHAO: '31818',
      IA_NEURONS_SAIDA_POR_MILHAO: '68182',
      PROCESSAR_NA_REQUISICAO: '1',
      LIMITE_CONSULTAS_D1: limite,
      AI: {
        async run(_m: string, entrada: { messages: { content: string }[] }) {
          prompts.push(entrada.messages.map((x) => x.content).join('\n'));
          const t = respostas[Math.min(i++, respostas.length - 1)];
          return {
            choices: [{ message: { content: JSON.stringify(t) } }],
            usage: { prompt_tokens: 500, completion_tokens: 50 },
          };
        },
      },
    } as unknown as Env;
    const pendentes: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: (p: Promise<unknown>) => void pendentes.push(p),
      passThroughOnException() {},
    } as unknown as ExecutionContext;
    const agora = Math.floor(Date.now() / 1000);
    const jwt = await assinar(
      chaveA.privada,
      corpoOk({ iat: agora - 10, nbf: agora - 10, exp: agora + 3600 }),
    );
    const antes = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(chaves()), { status: 200 })) as typeof fetch;
    try {
      const chamar = (metodo: string, caminho: string, corpo?: unknown) =>
        worker.fetch(
          new Request(`https://teste.exemplo${caminho}`, {
            method: metodo,
            headers: { 'content-type': 'application/json', 'cf-access-jwt-assertion': jwt },
            ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
          }),
          env,
          ctx,
        );
      const c = (await (await chamar('POST', '/api/conversas', { sala: 'producao' })).json()) as {
        id: string;
      };
      await chamar('POST', `/api/conversas/${c.id}/mensagens`, {
        texto: 'Como está o estoque?',
        chave_idempotencia: `d1-${limite}-${respostas.length}`.padEnd(12, 'x'),
      });
      await Promise.all(pendentes);
      const d = (await (await chamar('GET', `/api/conversas/${c.id}`)).json()) as {
        mensagens: {
          resposta: { estado: string; erro: string | null; texto: string | null } | null;
        }[];
      };
      return { resposta: d.mensagens.at(-1)!.resposta!, prompts };
    } finally {
      globalThis.fetch = antes;
    }
  }

  it('perto do orçamento de consultas ao banco: o Guardião é avisado, fecha a resposta e nada estoura', async () => {
    const { resposta, prompts } = await turno(
      [{ acao: 'responder', texto: 'Resposta curta com o que já sei.', fontes: [], numeros: [] }],
      // O turno gasta 19 consultas antes do 1º passo; o aviso dispara com usadas ≥ limite − margem (14).
      '33',
    );
    expect(resposta).toMatchObject({
      estado: 'respondida',
      texto: 'Resposta curta com o que já sei.',
    });
    expect(prompts[0]).toContain('Orçamento de consultas ao banco quase esgotado');
  });

  it('se mesmo avisado ele pede ferramenta: a ferramenta NÃO é executada e o turno termina de forma explícita', async () => {
    const { resposta } = await turno(
      [{ acao: 'usar_ferramenta', ferramenta: 'ver_estoque', argumentos: {} }],
      '36',
    );
    expect(resposta.estado).toBe('falhou');
    expect(resposta.erro).toBe('LIMITE_DE_CHAMADAS');
  });

  it('com orçamento folgado (45) o mesmo turno com ferramenta funciona normalmente', async () => {
    const { resposta } = await turno(
      [
        { acao: 'usar_ferramenta', ferramenta: 'ver_estoque', argumentos: {} },
        {
          acao: 'responder',
          texto: 'Estoque conferido.',
          fontes: [{ tipo: 'banco', detalhe: 'ver_estoque' }],
          numeros: [],
        },
      ],
      '45',
    );
    expect(resposta).toMatchObject({ estado: 'respondida', texto: 'Estoque conferido.' });
  });
});
