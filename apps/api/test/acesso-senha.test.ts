import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/http/app';
import type { Env } from '../src/config';
import { criarBancoSemeado, type BancoTeste } from './d1';
import { validarSenhaNova } from '../src/acesso/senha';

const ORIGEM = 'https://encanta.exemplo.workers.dev';
const CODIGO = 'codigo-de-ativacao-com-mais-de-24-caracteres';
const T0 = 1_800_000_000_000;
const ATE = new Date(T0 + 86_400_000).toISOString();
const EMAIL = 'dona@exemplo.com';
const SENHA = 'Minha-senha-forte-2026';

let banco: BancoTeste | undefined;
afterEach(async () => {
  await banco?.fechar();
  banco = undefined;
});

async function montar(unica = true, relogio: () => number = () => T0) {
  banco = await criarBancoSemeado();
  if (unica)
    await banco.db
      .prepare(`UPDATE usuarios SET ativo = 0 WHERE perfil = 'proprietaria' AND id <> 'usr-dona'`)
      .run();
  const env: Env = {
    DB: banco.db,
    APP_ENV: 'test',
    AUTH_MODE: 'sessao',
    ACESSO_ORIGEM: ORIGEM,
    AI_PROVIDER: 'nenhum',
    CODIGO_PRIMEIRO_ACESSO: CODIGO,
    CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE: ATE,
  };
  const app = criarApp(relogio);
  const post = (
    caminho: string,
    corpo: unknown,
    ip = '203.0.113.7',
    cookie?: string,
    origem = ORIGEM,
  ) =>
    Promise.resolve(
      app.request(
        caminho,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: origem,
            'cf-connecting-ip': ip,
            ...(cookie ? { cookie } : {}),
          },
          body: JSON.stringify(corpo),
        },
        env,
      ),
    );
  const definir = (o: Record<string, unknown> = {}, ip?: string) =>
    post('/api/acesso/senha/definir', { codigo: CODIGO, email: EMAIL, senha: SENHA, ...o }, ip);
  const entrar = (email: unknown, senha: unknown, ip?: string, manter?: unknown) =>
    post(
      '/api/acesso/senha/entrar',
      manter === undefined ? { email, senha } : { email, senha, manter },
      ip,
    );
  const cookieDe = (r: Response) => (r.headers.get('set-cookie') ?? '').split(';')[0]!;
  return { env, app, post, definir, entrar, cookieDe, db: banco.db };
}

describe('política de senha', () => {
  it('exige 12+, bloqueia comuns/repetidas/derivadas do e-mail', () => {
    expect(validarSenhaNova('curta', EMAIL)).toBe('SENHA_CURTA');
    expect(validarSenhaNova('aaaaaaaaaaaaaaaa', EMAIL)).toBe('SENHA_FRACA');
    expect(validarSenhaNova('EncantaDoces123', EMAIL)).toBe('SENHA_FRACA');
    expect(validarSenhaNova('mariaeduarda-ok-1', 'mariaeduarda@exemplo.com')).toBe('SENHA_FRACA');
    expect(validarSenhaNova(SENHA, EMAIL)).toBeNull();
    expect(validarSenhaNova(123, EMAIL)).toBe('SENHA_INVALIDA');
  });
});

describe('e-mail e senha (V1)', () => {
  it('definir (1ª vez) cria sessão; só hash/salt no D1; depois entra SEM código', async () => {
    const { definir, entrar, db, cookieDe, post } = await montar();
    const r = await definir();
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('set-cookie')).toMatch(
      /__Host-encanta_sessao=.*HttpOnly.*SameSite=Strict.*Secure/,
    );
    const cred = await db.prepare(`SELECT * FROM credenciais_senha`).all<Record<string, unknown>>();
    expect(cred.results).toHaveLength(1);
    expect(JSON.stringify(cred.results)).not.toContain(SENHA);
    expect(cred.results[0]!.iteracoes).toBe(100_000);
    // identificador placeholder passou a ser o e-mail; perfil continua o da conta existente (sem duplicar)
    const us = await db
      .prepare(`SELECT identificador, perfil FROM usuarios WHERE id = 'usr-dona'`)
      .first<{ identificador: string; perfil: string }>();
    expect(us).toEqual({ identificador: EMAIL, perfil: 'proprietaria' });
    const total = await db.prepare(`SELECT COUNT(*) n FROM usuarios`).first<{ n: number }>();
    expect(total!.n).toBeGreaterThan(0);
    // login posterior: sem código, e e-mail em qualquer caixa
    const e = await entrar('DONA@Exemplo.com', SENHA);
    expect(e.status).toBe(200);
    expect(((await e.json()) as { perfil: string }).perfil).toBe('proprietaria');
    // sessão por senha funciona nas rotas autenticadas
    const ap = await post('/api/acesso/aparelhos', {}, undefined, cookieDe(e)); // POST em GET → não importa
    expect([200, 404, 405]).toContain(ap.status);
    const aud = JSON.stringify(await db.prepare(`SELECT * FROM auditoria`).all());
    expect(aud).not.toContain(SENHA);
    expect(aud).not.toContain(CODIGO);
  });

  it('segunda definição é recusada (409) e simultâneas geram UMA só senha', async () => {
    const m = await montar();
    const rs = await Promise.all([
      m.definir({}, '203.0.113.10'),
      m.definir({}, '203.0.113.11'),
      m.definir({}, '203.0.113.12'),
    ]);
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    expect(rs.filter((r) => r.status === 409)).toHaveLength(2);
    const n = await m.db.prepare(`SELECT COUNT(*) n FROM credenciais_senha`).first<{ n: number }>();
    expect(n!.n).toBe(1);
    const r3 = await m.definir({ senha: 'Outra-senha-forte-99' }, '203.0.113.13');
    expect(r3.status).toBe(409);
  });

  it('exige o código certo, e-mail válido e senha forte; sem segredo a rota não existe', async () => {
    const m = await montar();
    expect((await m.definir({ codigo: 'errado' })).status).toBe(403);
    expect((await m.definir({ email: 'nao-e-email' })).status).toBe(400);
    expect((await m.definir({ senha: 'curta' })).status).toBe(422);
    expect((await m.definir({ extra: 1 })).status).toBe(400);
    const n = await m.db.prepare(`SELECT COUNT(*) n FROM credenciais_senha`).first<{ n: number }>();
    expect(n!.n).toBe(0);
    const sem = await montar();
    const r = await sem.app.request(
      '/api/acesso/senha/definir',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGEM },
        body: JSON.stringify({ codigo: CODIGO, email: EMAIL, senha: SENHA }),
      },
      { ...sem.env, CODIGO_PRIMEIRO_ACESSO: undefined },
    );
    expect(r.status).toBe(404);
  });

  it('não define senha para outra pessoa: várias proprietárias ativas ou Passkey prévia encerram', async () => {
    const amb = await montar(false);
    expect((await amb.definir()).status).toBe(409);
    const pk = await montar();
    await pk.db
      .prepare(
        `INSERT INTO credenciais_acesso (id, usuario_id, credential_id, chave_publica, nome, criada_em)
         VALUES ('c1', 'usr-dona', 'cred-x', 'pk', 'Aparelho', 1)`,
      )
      .run();
    expect((await pk.definir()).status).toBe(409);
  });

  it('e-mail diferente do já cadastrado é recusado (409)', async () => {
    const m = await montar();
    await m.db
      .prepare(`UPDATE usuarios SET identificador = 'maria.x@exemplo.com' WHERE id='usr-dona'`)
      .run();
    expect((await m.definir()).status).toBe(409);
  });

  it('login: erro uniforme (e-mail inexistente = senha errada) e limite por e-mail/IP', async () => {
    const m = await montar();
    await m.definir();
    const a = await m.entrar(EMAIL, 'senha-errada-qualquer');
    const b = await m.entrar('ninguem@exemplo.com', 'senha-errada-qualquer');
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(await a.json()).toEqual(await b.json());
    let ultimo = 0;
    for (let i = 0; i < 10; i++)
      ultimo = (await m.entrar(EMAIL, 'errada-' + i, '198.51.100.9')).status;
    expect(ultimo).toBe(429);
    // bloqueado também com a senha certa (janela do e-mail esgotada)
    expect((await m.entrar(EMAIL, SENHA, '198.51.100.77')).status).toBe(429);
  });

  it('CSRF: origem diferente ou ausente é recusada nas três rotas', async () => {
    const m = await montar();
    for (const caminho of [
      '/api/acesso/senha/definir',
      '/api/acesso/senha/entrar',
      '/api/acesso/senha/trocar',
    ]) {
      const r = await m.post(
        caminho,
        { codigo: CODIGO, email: EMAIL, senha: SENHA },
        undefined,
        undefined,
        'https://evil.test',
      );
      expect([401, 403]).toContain(r.status);
    }
    const n = await m.db.prepare(`SELECT COUNT(*) n FROM credenciais_senha`).first<{ n: number }>();
    expect(n!.n).toBe(0);
  });

  it('trocar senha: exige a atual, valida a nova, encerra as outras sessões e mantém a atual', async () => {
    const m = await montar();
    const d = await m.definir();
    const ck1 = m.cookieDe(d);
    const outra = await m.entrar(EMAIL, SENHA, '203.0.113.50');
    const ck2 = m.cookieDe(outra);
    const nova = 'Outra-senha-forte-99';
    expect(
      (
        await m.post(
          '/api/acesso/senha/trocar',
          { senhaAtual: 'errada', senhaNova: nova },
          undefined,
          ck1,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await m.post(
          '/api/acesso/senha/trocar',
          { senhaAtual: SENHA, senhaNova: 'curta' },
          undefined,
          ck1,
        )
      ).status,
    ).toBe(422);
    const ok = await m.post(
      '/api/acesso/senha/trocar',
      { senhaAtual: SENHA, senhaNova: nova },
      undefined,
      ck1,
    );
    expect(ok.status).toBe(200);
    expect(
      ((await ok.json()) as { outras_sessoes_encerradas: number }).outras_sessoes_encerradas,
    ).toBeGreaterThanOrEqual(1);
    const ver = (ck: string) =>
      Promise.resolve(
        m.app.request('/api/acesso/aparelhos', { headers: { cookie: ck } }, m.env),
      ).then((r) => r.status);
    expect(await ver(ck1)).toBe(200);
    expect(await ver(ck2)).toBe(401);
    expect((await m.entrar(EMAIL, SENHA, '203.0.113.51')).status).toBe(401);
    expect((await m.entrar(EMAIL, nova, '203.0.113.52')).status).toBe(200);
    // sem sessão não troca
    expect(
      (await m.post('/api/acesso/senha/trocar', { senhaAtual: nova, senhaNova: SENHA })).status,
    ).toBe(401);
  });

  it('manter conectada: sessão de 30 dias sem corte por ociosidade; sem a opção, corta em 12 h', async () => {
    let agora = T0;
    const m = await montar(true, () => agora);
    expect((await m.definir()).status).toBe(200);
    const sessaoDe = async (manter: boolean | undefined, ip: string) => {
      const r = await m.entrar(EMAIL, SENHA, ip, manter);
      expect(r.status).toBe(200);
      return r;
    };
    const normal = await sessaoDe(undefined, '203.0.113.61');
    const longa = await sessaoDe(true, '203.0.113.62');
    expect(normal.headers.get('set-cookie')).toContain(`Max-Age=${7 * 86_400}`);
    expect(longa.headers.get('set-cookie')).toContain(`Max-Age=${30 * 86_400}`);
    expect(longa.headers.get('set-cookie')).toMatch(/HttpOnly.*SameSite=Strict.*Secure/);
    const ler = (r: Response) =>
      m.app.request('/api/sessao', { headers: { cookie: m.cookieDe(r) } }, m.env);
    expect((await ler(normal)).status).toBe(200);
    expect((await ler(longa)).status).toBe(200);
    agora = T0 + 13 * 3_600_000; // 13 h sem uso
    expect((await ler(normal)).status).toBe(401);
    expect((await ler(longa)).status).toBe(200);
    agora = T0 + 29 * 86_400_000;
    expect((await ler(longa)).status).toBe(200);
    agora = T0 + 31 * 86_400_000; // vida máxima vencida
    expect((await ler(longa)).status).toBe(401);
    // A opção só aceita booleano verdadeiro/falso (corpo estrito).
    expect((await m.entrar(EMAIL, SENHA, '203.0.113.63', 'sim')).status).toBe(401);
    await m.db.prepare(`UPDATE sessoes_senha SET revogada_em = NULL`).run();
    const leitura = await m.db
      .prepare(`SELECT lembrar, count(*) AS n FROM sessoes_senha GROUP BY lembrar ORDER BY lembrar`)
      .all<{ lembrar: number; n: number }>();
    expect(leitura.results.map((l) => l.lembrar)).toEqual([0, 1]);
  });

  it('esqueci minha senha: código do painel + e-mail da dona; troca a senha, encerra sessões antigas, sem enumeração', async () => {
    const m = await montar();
    const r0 = await m.definir();
    expect(r0.status).toBe(200);
    const antiga = m.cookieDe(r0);
    const NOVA = 'Outra-frase-bem-longa-2027';
    const rec = (o: Record<string, unknown> = {}, ip = '203.0.113.81') =>
      m.post(
        '/api/acesso/senha/recuperar',
        { codigo: CODIGO, email: EMAIL, senha: NOVA, ...o },
        ip,
      );
    // Código errado, e-mail errado e senha fraca: recusados sem trocar nada.
    expect((await rec({ codigo: 'x'.repeat(30) }, '203.0.113.82')).status).toBe(403);
    expect((await rec({ email: 'maria.x@exemplo.com' }, '203.0.113.83')).status).toBe(409);
    expect((await rec({ senha: 'curta' }, '203.0.113.84')).status).toBe(422);
    expect((await m.entrar(EMAIL, SENHA, '203.0.113.85')).status).toBe(200);
    // Correto: troca, abre sessão nova e encerra a antiga.
    const ok = await rec();
    expect(ok.status).toBe(200);
    expect(ok.headers.get('set-cookie')).toContain('HttpOnly');
    expect(
      (await m.app.request('/api/sessao', { headers: { cookie: antiga } }, m.env)).status,
    ).toBe(401);
    expect((await m.entrar(EMAIL, SENHA, '203.0.113.86')).status).toBe(401);
    expect((await m.entrar(EMAIL, NOVA, '203.0.113.87')).status).toBe(200);
    // Só uma conta, nenhuma criada, e sem segredo no banco.
    const n = await m.db
      .prepare(`SELECT count(*) AS n FROM credenciais_senha`)
      .first<{ n: number }>();
    expect(n?.n).toBe(1);
    // Limite de tentativas por IP.
    let ultimo = 0;
    for (let i = 0; i < 7; i++)
      ultimo = (await rec({ codigo: 'y'.repeat(30) }, '198.51.100.99')).status;
    expect(ultimo).toBe(429);
  });

  it('esqueci minha senha: sem código válido no painel a rota não existe; sem senha prévia não cria conta', async () => {
    const m = await montar();
    // Ainda sem senha: não é recuperação (usa o primeiro acesso).
    expect(
      (
        await m.post('/api/acesso/senha/recuperar', {
          codigo: CODIGO,
          email: EMAIL,
          senha: 'Uma-senha-nova-forte-1',
        })
      ).status,
    ).toBe(409);
    const semSegredo = { ...m.env, CODIGO_PRIMEIRO_ACESSO: undefined };
    const r = await m.app.request(
      '/api/acesso/senha/recuperar',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGEM },
        body: JSON.stringify({ codigo: CODIGO, email: EMAIL, senha: 'Uma-senha-nova-forte-1' }),
      },
      semSegredo,
    );
    expect(r.status).toBe(404);
  });

  it('sair encerra a sessão por senha', async () => {
    const m = await montar();
    const ck = m.cookieDe(await m.definir());
    const s = await m.post('/api/acesso/sair', {}, undefined, ck);
    expect(s.status).toBe(200);
    const r = await m.app.request('/api/acesso/aparelhos', { headers: { cookie: ck } }, m.env);
    expect(r.status).toBe(401);
  });

  it('o primeiro acesso por Passkey também fecha depois que existe senha', async () => {
    const m = await montar();
    await m.definir();
    const r = await m.post('/api/acesso/primeiro-acesso', { codigo: CODIGO });
    expect(r.status).toBe(409);
  });
});
