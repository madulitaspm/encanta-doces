/** Login pela identidade individual do Cloudflare Access (aditivo; flag ACCESS_IDENTIDADE). Tudo local e FICTÍCIO. */
import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/http/app';
import { limparCacheDeChaves, type ConjuntoChaves } from '../src/auth/access';
import { validarConfiguracao, type Env } from '../src/config';
import { CAMINHO_WEBHOOK_HOTMART, tratarWebhookHotmart } from '../src/hotmart/webhook';
import { criarBancoSemeado, type BancoTeste } from './d1';

const TIME = 'encanta.cloudflareaccess.com';
const AUD = 'a'.repeat(64);
const ORIGEM = 'https://encanta.exemplo.workers.dev';
const T0 = 1_800_000_000_000;
const DIA = 86_400_000;
const HOTTOK = 'hottok-ficticio-de-teste-123';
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

let banco: BancoTeste | undefined;
afterEach(async () => {
  await banco?.fechar();
  banco = undefined;
  limparCacheDeChaves();
});

async function montar(extra: Partial<Env> = {}) {
  chaveA ??= await par();
  chaveB ??= await par();
  banco = await criarBancoSemeado();
  const db = banco.db;
  const env: Env = {
    DB: db,
    APP_ENV: 'test',
    AUTH_MODE: 'sessao',
    ACESSO_ORIGEM: ORIGEM,
    AI_PROVIDER: 'nenhum',
    ACCESS_IDENTIDADE: '1',
    ACCESS_TEAM_DOMAIN: TIME,
    ACCESS_AUD: AUD,
    HOTMART_WEBHOOK_ATIVO: '1',
    HOTMART_HOTTOK: HOTTOK,
    HOTMART_CADASTRO_OBRIGATORIO: '1',
    ...extra,
  };
  let agora = T0;
  const chaves: ConjuntoChaves = {
    keys: [{ kid: 'k1', kty: 'RSA', alg: 'RS256', n: chaveA.jwk.n, e: chaveA.jwk.e }],
  };
  const app = criarApp(() => agora, { buscarChavesAccess: async () => chaves });
  const corpo = (sub: string, email: string, extra: Record<string, unknown> = {}) => ({
    iss: `https://${TIME}`,
    aud: [AUD],
    sub,
    email,
    iat: agora / 1000 - 10,
    nbf: agora / 1000 - 10,
    exp: agora / 1000 + 3600,
    ...extra,
  });
  const jwt = (sub: string, email: string, extra: Record<string, unknown> = {}) =>
    assinar(chaveA.privada, corpo(sub, email, extra));
  const req = (
    caminho: string,
    o: { jwt?: string | undefined; corpo?: unknown; cookie?: string; ip?: string } = {},
  ) =>
    Promise.resolve(
      app.request(
        caminho,
        {
          method: o.corpo === undefined ? 'GET' : 'POST',
          headers: {
            origin: ORIGEM,
            'content-type': 'application/json',
            'cf-connecting-ip': o.ip ?? '203.0.113.7',
            ...(o.jwt ? { 'cf-access-jwt-assertion': o.jwt } : {}),
            ...(o.cookie ? { cookie: o.cookie } : {}),
          },
          ...(o.corpo === undefined ? {} : { body: JSON.stringify(o.corpo) }),
        },
        env,
      ),
    );
  const cookieDe = (r: Response) => (r.headers.get('set-cookie') ?? '').split(';')[0]!;
  const entrar = (j: string | undefined, ip?: string) =>
    req('/api/acesso/access/entrar', { jwt: j, corpo: {}, ...(ip ? { ip } : {}) });
  let seq = 0;
  const webhook = (nome: string, quando: number, transacao: string, email: string) =>
    tratarWebhookHotmart(
      new Request(`https://x.test${CAMINHO_WEBHOOK_HOTMART}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': '198.51.100.1',
          'x-hotmart-hottok': HOTTOK,
        },
        body: JSON.stringify({
          id: `ev-${++seq}`,
          creation_date: quando,
          event: nome,
          version: '2.0.0',
          data: {
            product: { id: 777, name: 'Grimorium' },
            buyer: { email, name: 'Ana Souza' },
            purchase: {
              transaction: transacao,
              price: { value: 49.9, currency_value: 'BRL' },
              recurrence_number: 1,
              date_next_charge: T0 + 30 * DIA,
            },
            subscription: { subscriber: { code: `SUB-${transacao}` }, status: 'ACTIVE' },
          },
        }),
      }),
      env as unknown as Parameters<typeof tratarWebhookHotmart>[1],
      agora,
    );
  const usuario = (id: string, empresa: string, email: string, perfil = 'proprietaria') =>
    db.batch([
      db
        .prepare(
          `INSERT OR IGNORE INTO empresas (id, nome, ficticia, criado_em) VALUES (?, ?, 1, ?)`,
        )
        .bind(empresa, `Empresa ${empresa}`, T0),
      db
        .prepare(
          `INSERT INTO usuarios (id, empresa_id, identificador, perfil, ativo, criado_em) VALUES (?, ?, ?, ?, 1, ?)`,
        )
        .bind(id, empresa, email, perfil, T0),
    ]);
  return {
    db,
    env,
    req,
    jwt,
    corpo,
    entrar,
    cookieDe,
    webhook,
    usuario,
    relogio: (t: number) => {
      agora = t;
    },
  };
}

describe('configuração', () => {
  it('ACCESS_IDENTIDADE exige time Access e AUD válidos; desligado = nada muda', () => {
    const base = {
      DB: {} as D1Database,
      APP_ENV: 'test',
      AUTH_MODE: 'sessao',
      ACESSO_ORIGEM: 'http://localhost:8787',
    };
    const ok = validarConfiguracao({
      ...base,
      ACCESS_IDENTIDADE: '1',
      ACCESS_TEAM_DOMAIN: TIME,
      ACCESS_AUD: AUD,
    });
    expect(ok.ok && ok.config.accessIdentidade).toEqual({
      teamDomain: TIME,
      aud: AUD,
      fallbackLegado: false,
    });
    expect(validarConfiguracao({ ...base, ACCESS_IDENTIDADE: '1', ACCESS_AUD: AUD }).ok).toBe(
      false,
    );
    expect(
      validarConfiguracao({
        ...base,
        ACCESS_IDENTIDADE: '1',
        ACCESS_TEAM_DOMAIN: TIME,
        ACCESS_AUD: 'curto',
      }).ok,
    ).toBe(false);
    const off = validarConfiguracao(base);
    expect(off.ok && off.config.accessIdentidade).toBeNull();
  });
});

describe('entrada pela identidade do Access', () => {
  it('JWT ausente, adulterado, expirado, de outro emissor/audiência/chave ou sem assunto: 401 e nada é criado', async () => {
    const m = await montar();
    await m.usuario('u-ana', 'emp-x', 'ana@exemplo.com');
    expect((await m.entrar(undefined)).status).toBe(401);
    const bom = await m.jwt('sub-ana-0001', 'ana@exemplo.com');
    const [h, , s] = bom.split('.');
    expect(
      (await m.entrar(`${h}.${txt(m.corpo('sub-ana-0001', 'outra@exemplo.com'))}.${s}`)).status,
    ).toBe(401);
    expect(
      (await m.entrar(await m.jwt('sub-ana-0001', 'ana@exemplo.com', { exp: T0 / 1000 - 3600 })))
        .status,
    ).toBe(401);
    expect(
      (
        await m.entrar(
          await m.jwt('sub-ana-0001', 'ana@exemplo.com', {
            iss: 'https://outro.cloudflareaccess.com',
          }),
        )
      ).status,
    ).toBe(401);
    expect(
      (await m.entrar(await m.jwt('sub-ana-0001', 'ana@exemplo.com', { aud: ['b'.repeat(64)] })))
        .status,
    ).toBe(401);
    expect(
      (await m.entrar(await assinar(chaveB.privada, m.corpo('sub-ana-0001', 'ana@exemplo.com'))))
        .status,
    ).toBe(401);
    expect((await m.entrar(await m.jwt('curto', 'ana@exemplo.com'))).status).toBe(401);
    expect(
      (
        await m.entrar(
          await assinar(chaveA.privada, m.corpo('sub-ana-0001', 'ana@exemplo.com'), {
            alg: 'none',
          }),
        )
      ).status,
    ).toBe(401);
    const n = await m.db
      .prepare(`SELECT COUNT(*) AS n FROM identidades_access`)
      .first<{ n: number }>();
    expect(n!.n).toBe(0);
  });

  it('conta existente: 1º acesso vincula (emissor, assunto); depois vale o assunto, mesmo com outro e-mail; outra identidade com o mesmo e-mail é recusada', async () => {
    const m = await montar();
    await m.usuario('u-ana', 'emp-x', 'ana@exemplo.com');
    const r = await m.entrar(await m.jwt('sub-ana-0001', 'ana@exemplo.com'));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, estado: 'entrou' });
    const cookie = m.cookieDe(r);
    const sessao = await m.req('/api/sessao', {
      cookie,
      jwt: await m.jwt('sub-ana-0001', 'ana@exemplo.com'),
    });
    expect(sessao.status).toBe(200);
    // e-mail mudou no IdP: continua a mesma conta pelo assunto
    expect((await m.entrar(await m.jwt('sub-ana-0001', 'ana.nova@exemplo.com'))).status).toBe(200);
    // outra pessoa tentando o mesmo e-mail: recusada
    const outra = await m.entrar(await m.jwt('sub-intrusa-1', 'ana@exemplo.com'), '203.0.113.9');
    expect(outra.status).toBe(403);
    expect(await outra.json()).toEqual({ erro: 'IDENTIDADE_DIVERGENTE' });
  });

  it('a sessão só vale com o JWT da MESMA identidade (a cada requisição); sem JWT, JWT de outra conta ou expirado: 401', async () => {
    const m = await montar();
    await m.usuario('u-ana', 'emp-x', 'ana@exemplo.com');
    await m.usuario('u-bia', 'emp-y', 'bia@exemplo.com');
    const cookie = m.cookieDe(await m.entrar(await m.jwt('sub-ana-0001', 'ana@exemplo.com')));
    await m.entrar(await m.jwt('sub-bia-0001', 'bia@exemplo.com'), '203.0.113.10');
    const j = await m.jwt('sub-ana-0001', 'ana@exemplo.com');
    expect((await m.req('/api/sessao', { cookie, jwt: j })).status).toBe(200);
    expect((await m.req('/api/sessao', { cookie })).status).toBe(401);
    expect(
      (await m.req('/api/sessao', { cookie, jwt: await m.jwt('sub-bia-0001', 'bia@exemplo.com') }))
        .status,
    ).toBe(401);
    m.relogio(T0 + 2 * 3_600_000);
    expect((await m.req('/api/sessao', { cookie, jwt: j })).status).toBe(401);
  });

  it('empresa A não enxerga a B: cada sessão exige o JWT da sua própria conta', async () => {
    const m = await montar();
    await m.usuario('u-ana', 'emp-x', 'ana@exemplo.com');
    await m.usuario('u-bia', 'emp-y', 'bia@exemplo.com');
    const ja = await m.jwt('sub-ana-0001', 'ana@exemplo.com');
    const jb = await m.jwt('sub-bia-0001', 'bia@exemplo.com');
    const ca = m.cookieDe(await m.entrar(ja));
    const cb = m.cookieDe(await m.entrar(jb, '203.0.113.11'));
    const a = (await (await m.req('/api/sessao', { cookie: ca, jwt: ja })).json()) as {
      empresa?: unknown;
    };
    const b = (await (await m.req('/api/sessao', { cookie: cb, jwt: jb })).json()) as {
      empresa?: unknown;
    };
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
    expect((await m.req('/api/sessao', { cookie: ca, jwt: jb })).status).toBe(401);
  });

  it('Fundadora: acesso pelo ID interno (não por e-mail); outro usuário com o e-mail de outra pessoa não herda privilégio', async () => {
    const m = await montar();
    await m.usuario('u-fund', 'emp-f', 'dona@exemplo.com');
    await m.db
      .prepare(`INSERT INTO fundadora (usuario_id, unica, designada_em) VALUES ('u-fund', 1, ?)`)
      .bind(T0)
      .run();
    await m.usuario('u-ana', 'emp-x', 'ana@exemplo.com');
    const jf = await m.jwt('sub-fund-0001', 'dona@exemplo.com');
    const cf = m.cookieDe(await m.entrar(jf));
    const ja = await m.jwt('sub-ana-0001', 'ana@exemplo.com');
    const ca = m.cookieDe(await m.entrar(ja, '203.0.113.12'));
    const sf = (await (await m.req('/api/sessao', { cookie: cf, jwt: jf })).json()) as Record<
      string,
      unknown
    >;
    const sa = (await (await m.req('/api/sessao', { cookie: ca, jwt: ja })).json()) as Record<
      string,
      unknown
    >;
    expect(sf['fundadora']).toBe(true);
    expect(sa['fundadora']).not.toBe(true);
  });

  it('não comprador sem conta: 403 SEM_LICENCA; nada é criado', async () => {
    const m = await montar();
    const r = await m.entrar(await m.jwt('sub-novo-0001', 'novo@exemplo.com'));
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ erro: 'SEM_LICENCA' });
    const c = await m.req('/api/acesso/access/concluir', {
      jwt: await m.jwt('sub-novo-0001', 'novo@exemplo.com'),
      corpo: { nome: 'Novo Cliente' },
    });
    expect(c.status).toBe(403);
    const n = await m.db
      .prepare(`SELECT COUNT(*) AS n FROM usuarios WHERE identificador = 'novo@exemplo.com'`)
      .first<{ n: number }>();
    expect(n!.n).toBe(0);
  });
});

describe('cliente novo: compra Hotmart + Access + onboarding', () => {
  it('compra aprovada → onboarding → conta sem senha nem código → empresa isolada; reembolso bloqueia mesmo autenticado', async () => {
    const m = await montar();
    expect((await m.webhook('PURCHASE_APPROVED', T0, 'HP-9', 'Cliente@Exemplo.com')).status).toBe(
      200,
    );
    const j = await m.jwt('sub-cli-0001', 'cliente@exemplo.com');
    const ent = await m.entrar(j);
    expect(ent.status).toBe(200);
    expect(await ent.json()).toEqual({
      ok: true,
      estado: 'onboarding',
      email: 'cliente@exemplo.com',
    });
    expect(ent.headers.get('set-cookie')).toBeNull();
    expect((await m.req('/api/sessao', { jwt: j })).status).toBe(401);

    const fim = await m.req('/api/acesso/access/concluir', {
      jwt: j,
      corpo: { nome: 'Cliente Teste', empresa: 'Doces da Cliente' },
    });
    expect(fim.status).toBe(201);
    const cookie = m.cookieDe(fim);
    expect((await m.req('/api/sessao', { cookie, jwt: j })).status).toBe(200);
    const cred = await m.db
      .prepare(
        `SELECT COUNT(*) AS n FROM credenciais_senha cs JOIN usuarios u ON u.id = cs.usuario_id WHERE u.identificador = 'cliente@exemplo.com'`,
      )
      .first<{ n: number }>();
    expect(cred!.n).toBe(0);
    const emp = await m.db
      .prepare(
        `SELECT e.nome, e.tema FROM empresas e JOIN usuarios u ON u.empresa_id = e.id WHERE u.identificador = 'cliente@exemplo.com'`,
      )
      .first<{ nome: string; tema: string }>();
    expect(emp).toEqual({ nome: 'Doces da Cliente', tema: 'grimorium' });
    // repetir o onboarding: conta já existe
    expect(
      (
        await m.req('/api/acesso/access/concluir', {
          jwt: j,
          corpo: { nome: 'Cliente Teste' },
          ip: '203.0.113.30',
        })
      ).status,
    ).toBe(409);

    // reembolso: autenticada e com JWT válido, mas a empresa fecha
    await m.webhook('PURCHASE_REFUNDED', T0 + 1000, 'HP-9', 'cliente@exemplo.com');
    const pedidos = await m.req('/api/pedidos', { cookie, jwt: j });
    expect(pedidos.status).toBe(403);
    expect(await pedidos.json()).toMatchObject({ erro: 'ASSINATURA_INATIVA' });
    expect((await m.req('/api/sessao', { cookie, jwt: j })).status).toBe(200); // a tela explica o motivo
  });

  it('compra cancelada/reembolsada ANTES do onboarding ou de outro ambiente (teste × real): sem conta', async () => {
    const m = await montar();
    await m.webhook('PURCHASE_APPROVED', T0, 'HP-1', 'a@exemplo.com');
    await m.webhook('PURCHASE_REFUNDED', T0 + 1, 'HP-1', 'a@exemplo.com');
    expect((await m.entrar(await m.jwt('sub-a-000001', 'a@exemplo.com'))).status).toBe(403);
    // compra de TESTE não abre conta num ambiente real
    await m.webhook('PURCHASE_APPROVED', T0, 'HP-2', 'b@exemplo.com');
    await m.db.prepare(`UPDATE hotmart_compras SET teste = 1 WHERE transacao = 'HP-2'`).run();
    expect((await m.entrar(await m.jwt('sub-b-000001', 'b@exemplo.com'))).status).toBe(403);
  });
});

describe('modo Access: rotas próprias de senha/código/passkey, rollback e webhook', () => {
  it('sem fallback as rotas próprias respondem 404; com ACESSO_FALLBACK_LEGADO=1 voltam (rollback) e a sessão antiga vale sem JWT', async () => {
    const m = await montar();
    for (const c of [
      '/api/acesso/senha/entrar',
      '/api/acesso/senha/esqueci',
      '/api/acesso/cadastro',
      '/api/acesso/cadastro/concluir',
      '/api/acesso/passkey/entrada/opcoes',
      '/api/acesso/primeiro-acesso',
      '/api/fundadora/recuperar',
    ]) {
      const r = await m.req(c, { corpo: {} });
      expect(r.status, c).toBe(404);
    }
    const rb = await montar({ ACESSO_FALLBACK_LEGADO: '1' });
    expect((await rb.req('/api/acesso/senha/entrar', { corpo: {} })).status).not.toBe(404);
    const op = (await (await rb.req('/api/acesso/opcoes')).json()) as Record<string, unknown>;
    expect(op).toMatchObject({ access: true, acessoLegado: true });
  });

  it('/api/acesso/opcoes informa o modo; webhook da Hotmart segue autenticado por Hottok, sem JWT', async () => {
    const m = await montar();
    const op = (await (await m.req('/api/acesso/opcoes')).json()) as Record<string, unknown>;
    expect(op).toMatchObject({ access: true, acessoLegado: false });
    expect((await m.webhook('PURCHASE_APPROVED', T0, 'HP-5', 'w@exemplo.com')).status).toBe(200);
    const sem = await tratarWebhookHotmart(
      new Request(`https://x.test${CAMINHO_WEBHOOK_HOTMART}`, { method: 'POST', body: '{}' }),
      m.env as unknown as Parameters<typeof tratarWebhookHotmart>[1],
      T0,
    );
    expect(sem.status).toBe(401);
  });

  it('CSRF: escrita de outra origem é recusada; rotas protegidas sem sessão: 401', async () => {
    const m = await montar();
    const r = await Promise.resolve(
      criarApp(() => T0, { buscarChavesAccess: async () => ({ keys: [] }) }).request(
        '/api/acesso/access/entrar',
        {
          method: 'POST',
          headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
          body: '{}',
        },
        m.env,
      ),
    );
    expect(r.status).toBe(403);
    expect((await m.req('/api/pedidos')).status).toBe(401);
  });

  it('sem ACCESS_IDENTIDADE as rotas de Access não existem (404) e o login por senha segue igual', async () => {
    const m = await montar({ ACCESS_IDENTIDADE: undefined });
    expect((await m.req('/api/acesso/access/entrar', { corpo: {} })).status).toBe(404);
    expect((await m.req('/api/acesso/senha/entrar', { corpo: {} })).status).not.toBe(404);
  });
});
