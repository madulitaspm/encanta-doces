import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/http/app';
import type { Env } from '../src/config';
import { criarBancoSemeado, type BancoTeste } from './d1';

const ORIGEM = 'https://encanta.exemplo.workers.dev';
const CODIGO = 'codigo-de-ativacao-com-mais-de-24-caracteres';
const T0 = 1_800_000_000_000;
const ATE = new Date(T0 + 86_400_000).toISOString();
const SENHA = 'abc123xyz';

let banco: BancoTeste | undefined;
afterEach(async () => {
  await banco?.fechar();
  banco = undefined;
});

async function montar() {
  banco = await criarBancoSemeado();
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
  const app = criarApp(() => T0);
  const post = (caminho: string, corpo: unknown, ip = '203.0.113.7', cookie?: string) =>
    Promise.resolve(
      app.request(
        caminho,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: ORIGEM,
            'cf-connecting-ip': ip,
            ...(cookie ? { cookie } : {}),
          },
          body: JSON.stringify(corpo),
        },
        env,
      ),
    );
  const ler = (caminho: string, cookie: string) =>
    Promise.resolve(app.request(caminho, { headers: { cookie } }, env));
  const cadastrar = (email: unknown, senha: unknown, ip?: string) =>
    post('/api/acesso/cadastro', { email, senha }, ip);
  const cookieDe = (r: Response) => (r.headers.get('set-cookie') ?? '').split(';')[0]!;
  return { env, app, post, ler, cadastrar, cookieDe, db: banco.db };
}

describe('cadastro aberto: e-mail e senha, empresa própria e vazia', () => {
  it('cria conta, abre a sessão e a coloca numa empresa nova (nunca na da proprietária)', async () => {
    const m = await montar();
    const r = await m.cadastrar('ana@exemplo.com', SENHA);
    expect(r.status).toBe(201);
    expect(r.headers.get('set-cookie')).toMatch(/HttpOnly.*SameSite=Strict.*Secure/);
    const sessao = await m.ler('/api/sessao', m.cookieDe(r));
    expect(sessao.status).toBe(200);
    const corpo = (await sessao.json()) as { empresa: string };
    expect(['emp-a', 'emp-b']).not.toContain(corpo.empresa);
    const u = await m.db
      .prepare(
        `SELECT empresa_id, perfil, autocadastro FROM usuarios WHERE identificador = 'ana@exemplo.com'`,
      )
      .first<{ empresa_id: string; perfil: string; autocadastro: number }>();
    expect(u).toMatchObject({ perfil: 'proprietaria', autocadastro: 1 });
    expect(u!.empresa_id).toBe(corpo.empresa);
    const dona = await m.db
      .prepare(`SELECT autocadastro FROM usuarios WHERE id = 'usr-dona'`)
      .first<{ autocadastro: number }>();
    expect(dona!.autocadastro).toBe(0);
  });

  it('guarda só o hash PBKDF2 e depois entra normalmente pelo login', async () => {
    const m = await montar();
    await m.cadastrar('bia@exemplo.com', SENHA);
    const cred = await m.db
      .prepare(
        `SELECT s.salt, s.hash, s.iteracoes FROM credenciais_senha s JOIN usuarios u ON u.id = s.usuario_id WHERE u.identificador = 'bia@exemplo.com'`,
      )
      .first<{ salt: string; hash: string; iteracoes: number }>();
    expect(cred!.hash).not.toContain(SENHA);
    expect(cred!.salt.length).toBeGreaterThan(10);
    expect(cred!.iteracoes).toBeGreaterThanOrEqual(100_000);
    const ok = await m.post('/api/acesso/senha/entrar', { email: 'bia@exemplo.com', senha: SENHA });
    expect(ok.status).toBe(200);
    const errada = await m.post('/api/acesso/senha/entrar', {
      email: 'bia@exemplo.com',
      senha: 'outra-senha',
    });
    expect(errada.status).toBe(401);
  });

  it('conta nova não vê dados nem usuários da proprietária e não alcança a empresa dela', async () => {
    const m = await montar();
    const r = await m.cadastrar('cris@exemplo.com', SENHA);
    const cookie = m.cookieDe(r);
    const usuarios = (await (await m.ler('/api/acesso/usuarios', cookie)).json()) as {
      usuarios: Array<{ identificador: string }>;
    };
    expect(usuarios.usuarios.map((x) => x.identificador)).toEqual(['cris@exemplo.com']);
    const pedidos = await m.ler('/api/pedidos', cookie);
    expect(pedidos.status).toBe(200);
    expect(JSON.stringify(await pedidos.json())).not.toContain('emp-a');
    // revogar a proprietária original: a empresa dela é invisível (404 uniforme), nada acontece.
    const revogar = await m.post(
      '/api/acesso/usuarios/dona/revogar-tudo',
      {},
      '203.0.113.9',
      cookie,
    );
    expect([403, 404]).toContain(revogar.status);
    // a nova conta não tem nenhuma linha em tabelas da empresa original
    const emp = await m.db
      .prepare(`SELECT empresa_id AS e FROM usuarios WHERE identificador = 'cris@exemplo.com'`)
      .first<{ e: string }>();
    for (const tabela of ['entradas', 'pedidos', 'clientes']) {
      const n = await m.db
        .prepare(`SELECT COUNT(*) AS n FROM ${tabela} WHERE empresa_id = ?`)
        .bind(emp!.e)
        .first<{ n: number }>();
      expect(n!.n).toBe(0);
    }
  });

  it('não reutiliza e-mail já cadastrado (sem diferenciar maiúsculas) nem o da proprietária', async () => {
    const m = await montar();
    expect((await m.cadastrar('dani@exemplo.com', SENHA)).status).toBe(201);
    const igual = await m.cadastrar('DANI@Exemplo.com', 'outra-senha-1', '203.0.113.20');
    expect(igual.status).toBe(409);
    expect(await igual.json()).toMatchObject({ erro: 'EMAIL_JA_CADASTRADO' });
    // a senha da conta original não mudou
    const entra = await m.post('/api/acesso/senha/entrar', {
      email: 'dani@exemplo.com',
      senha: SENHA,
    });
    expect(entra.status).toBe(200);
    await m.db
      .prepare(`UPDATE usuarios SET identificador = 'dona@exemplo.com' WHERE id = 'usr-dona'`)
      .run();
    expect((await m.cadastrar('dona@exemplo.com', SENHA, '203.0.113.21')).status).toBe(409);
  });

  it('exige senha de 6+ caracteres e recusa as óbvias; exige e-mail válido', async () => {
    const m = await montar();
    const curta = await m.cadastrar('eva@exemplo.com', 'abc12');
    expect(curta.status).toBe(422);
    expect(await curta.json()).toMatchObject({ erro: 'SENHA_CURTA' });
    expect((await m.cadastrar('eva@exemplo.com', '123456')).status).toBe(422);
    expect((await m.cadastrar('eva@exemplo.com', 'aaaaaa')).status).toBe(422);
    expect((await m.cadastrar('sem-arroba', SENHA)).status).toBe(400);
    expect((await m.cadastrar('eva@exemplo.com', SENHA)).status).toBe(201);
    const extra = await m.post(
      '/api/acesso/cadastro',
      { email: 'fe@exemplo.com', senha: SENHA, perfil: 'proprietaria', empresa: 'emp-a' },
      '203.0.113.99',
    );
    expect(extra.status).toBe(400); // campos extras (perfil/empresa) nunca são aceitos
  });

  it('limita cadastros por IP e não depende de código, Passkey ou e-mail', async () => {
    const m = await montar();
    for (let i = 0; i < 5; i++)
      expect((await m.cadastrar(`l${i}@exemplo.com`, SENHA, '198.51.100.5')).status).toBe(201);
    expect((await m.cadastrar('l9@exemplo.com', SENHA, '198.51.100.5')).status).toBe(429);
    expect((await m.cadastrar('l9@exemplo.com', SENHA, '198.51.100.6')).status).toBe(201);
  });

  it('não cria dois cadastros com o mesmo e-mail em pedidos simultâneos', async () => {
    const m = await montar();
    const rs = await Promise.all([
      m.cadastrar('gui@exemplo.com', SENHA, '203.0.113.31'),
      m.cadastrar('gui@exemplo.com', SENHA, '203.0.113.32'),
      m.cadastrar('gui@exemplo.com', SENHA, '203.0.113.33'),
    ]);
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    const n = await m.db
      .prepare(`SELECT COUNT(*) AS n FROM usuarios WHERE identificador = 'gui@exemplo.com'`)
      .first<{ n: number }>();
    expect(n!.n).toBe(1);
  });

  it('as contas novas não interferem no primeiro acesso nem na recuperação da proprietária original', async () => {
    const m = await montar();
    await m.cadastrar('hugo@exemplo.com', SENHA);
    await m.cadastrar('ines@exemplo.com', SENHA, '203.0.113.41');
    // proprietária original continua sendo a ÚNICA elegível: define a senha dela normalmente
    const def = await m.post('/api/acesso/senha/definir', {
      codigo: CODIGO,
      email: 'dona@exemplo.com',
      senha: 'Minha-senha-forte-2026',
    });
    expect(def.status).toBe(200);
    // o código temporário nunca redefine a senha de uma conta cadastrada
    const alvo = await m.post('/api/acesso/senha/recuperar', {
      codigo: CODIGO,
      email: 'hugo@exemplo.com',
      senha: 'senha-nova-do-invasor',
    });
    expect(alvo.status).toBe(409);
    const intacta = await m.post('/api/acesso/senha/entrar', {
      email: 'hugo@exemplo.com',
      senha: SENHA,
    });
    expect(intacta.status).toBe(200);
    // recuperar com o e-mail da proprietária original ainda funciona
    const dona = await m.post('/api/acesso/senha/recuperar', {
      codigo: CODIGO,
      email: 'dona@exemplo.com',
      senha: 'Outra-senha-forte-2026',
    });
    expect(dona.status).toBe(200);
  });
});
