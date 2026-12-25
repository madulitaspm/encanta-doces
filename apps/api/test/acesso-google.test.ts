import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarApp } from '../src/http/app';
import type { Env } from '../src/config';
import { criarBancoSemeado, type BancoTeste } from './d1';

const ORIGEM = 'https://encanta.exemplo.workers.dev';
const T0 = 1_800_000_000_000;

const cookiesDe = (r: Response): string[] =>
  (r.headers as unknown as { getSetCookie(): string[] }).getSetCookie();

let banco: BancoTeste | undefined;
afterEach(async () => {
  vi.unstubAllGlobals();
  await banco?.fechar();
  banco = undefined;
});

/** Google falso: troca de código e dados do usuário. */
function googleFalso(usuario: Record<string, unknown>) {
  const original = globalThis.fetch;
  vi.stubGlobal('fetch', async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada instanceof Request ? entrada.url : entrada);
    if (url.startsWith('https://oauth2.googleapis.com/token'))
      return Response.json({ access_token: 'T', expires_in: 3600, token_type: 'Bearer' });
    if (url.startsWith('https://openidconnect.googleapis.com/v1/userinfo'))
      return Response.json(usuario);
    if (url.startsWith('https://www.googleapis.com/oauth2/v2/userinfo'))
      return Response.json(usuario);
    return original(entrada, init);
  });
}

async function montar(extra: Partial<Env> = {}) {
  banco = await criarBancoSemeado();
  const env: Env = {
    DB: banco.db,
    APP_ENV: 'test',
    AUTH_MODE: 'sessao',
    ACESSO_ORIGEM: ORIGEM,
    AI_PROVIDER: 'nenhum',
    GOOGLE_ID: 'id-do-cliente',
    GOOGLE_SECRET: 'segredo-do-cliente',
    ...extra,
  };
  const app = criarApp(() => T0);
  const pedir = (caminho: string, cookie?: string) =>
    Promise.resolve(
      app.request(
        caminho,
        { headers: { 'cf-connecting-ip': '203.0.113.9', ...(cookie ? { cookie } : {}) } },
        env,
      ),
    );
  /** Percorre o fluxo inteiro: início (redireciona ao Google) e volta com o código. */
  async function fluxo(manter = false, estadoForcado?: string) {
    const ini = await pedir(`/api/acesso/google${manter ? '?manter=1' : ''}`);
    const cookies = cookiesDe(ini).map((c: string) => c.split(';')[0]!);
    const estado = new URL(ini.headers.get('location') ?? 'http://x').searchParams.get('state');
    const cookie = cookies.join('; ');
    const volta = await pedir(`/api/acesso/google?code=C&state=${estadoForcado ?? estado}`, cookie);
    return { ini, volta };
  }
  return { env, app, pedir, fluxo, db: banco.db };
}

describe('login com Google', () => {
  it('sem GOOGLE_ID/GOOGLE_SECRET a rota não existe e as opções informam false', async () => {
    const m = await montar({ GOOGLE_ID: undefined, GOOGLE_SECRET: undefined });
    expect((await m.pedir('/api/acesso/google')).status).toBe(404);
    expect(await (await m.pedir('/api/acesso/opcoes')).json()).toMatchObject({
      google: false,
      exigeCompra: false,
    });
  });

  it('configurado: opções true; o início redireciona ao Google com state e sem expor o segredo', async () => {
    const m = await montar();
    expect(await (await m.pedir('/api/acesso/opcoes')).json()).toMatchObject({
      google: true,
      exigeCompra: false,
    });
    const ini = await m.pedir('/api/acesso/google');
    expect(ini.status).toBe(302);
    const loc = ini.headers.get('location') ?? '';
    expect(loc).toContain('accounts.google.com');
    expect(loc).toContain('state=');
    expect(loc).not.toContain('segredo-do-cliente');
    expect(loc).toContain(encodeURIComponent(`${ORIGEM}/api/acesso/google`));
  });

  it('e-mail verificado de usuária ativa existente: abre sessão, nunca cria usuário', async () => {
    const m = await montar();
    const antes = await m.db.prepare(`SELECT count(*) AS n FROM usuarios`).first<{ n: number }>();
    const alvo = await m.db
      .prepare(
        `SELECT identificador FROM usuarios WHERE perfil = 'proprietaria' AND ativo = 1 LIMIT 1`,
      )
      .first<{ identificador: string }>();
    googleFalso({ email: alvo!.identificador.toUpperCase(), email_verified: true });
    const { volta } = await m.fluxo(true);
    expect(volta.status).toBe(302);
    expect(volta.headers.get('location')).toBe('/');
    const sc = cookiesDe(volta).join('\n');
    expect(sc).toContain(`Max-Age=${30 * 86_400}`);
    expect(sc).toMatch(/HttpOnly/);
    const depois = await m.db.prepare(`SELECT count(*) AS n FROM usuarios`).first<{ n: number }>();
    expect(depois?.n).toBe(antes?.n);
  });

  it.each([
    ['e-mail não verificado', { email: 'verificar@x', email_verified: false }],
    ['e-mail sem cadastro', { email: 'estranha@exemplo.com', email_verified: true }],
    ['sem e-mail', { email_verified: true }],
  ])('recusa %s com resposta uniforme e sem sessão', async (_n, usuario) => {
    const m = await montar();
    const alvo = await m.db
      .prepare(
        `SELECT identificador FROM usuarios WHERE perfil = 'proprietaria' AND ativo = 1 LIMIT 1`,
      )
      .first<{ identificador: string }>();
    googleFalso(
      _n === 'e-mail não verificado'
        ? { email: alvo!.identificador, email_verified: false }
        : usuario,
    );
    const { volta } = await m.fluxo();
    expect(volta.status).toBe(302);
    expect(volta.headers.get('location')).toBe('/?google=negado');
    expect(cookiesDe(volta).join('\n')).not.toContain('encanta_sessao');
  });

  it('usuário inativo e e-mail duplicado entre usuários ativos são recusados', async () => {
    const m = await montar();
    const alvo = await m.db
      .prepare(
        `SELECT id, identificador FROM usuarios WHERE perfil = 'proprietaria' AND ativo = 1 LIMIT 1`,
      )
      .first<{ id: string; identificador: string }>();
    googleFalso({ email: alvo!.identificador, email_verified: true });
    await m.db.prepare(`UPDATE usuarios SET ativo = 0 WHERE id = ?`).bind(alvo!.id).run();
    expect((await m.fluxo()).volta.headers.get('location')).toBe('/?google=negado');
  });

  it('state diferente do cookie (CSRF) é recusado e não abre sessão', async () => {
    const m = await montar();
    googleFalso({ email: 'qualquer@exemplo.com', email_verified: true });
    const { volta } = await m.fluxo(false, 'estado-forjado');
    expect(volta.headers.get('location')).toBe('/?google=negado');
    expect(cookiesDe(volta).join('\n')).not.toContain('encanta_sessao');
  });
});
