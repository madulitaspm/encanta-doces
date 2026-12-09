import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/http/app';
import type { Env } from '../src/config';
import { criarBancoSemeado, type BancoTeste } from './d1';
import { normalizarNome } from '../src/http/nome-exibicao';

const ORIGEM = 'https://encanta.exemplo.workers.dev';
const CODIGO = 'codigo-de-ativacao-com-mais-de-24-caracteres';
const T0 = 1_800_000_000_000;
const EMAIL = 'dona@exemplo.com';
const SENHA = 'Minha-senha-forte-2026';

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
    CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE: new Date(T0 + 86_400_000).toISOString(),
  };
  const app = criarApp(() => T0);
  const post = (caminho: string, corpo: unknown, cookie?: string, origem = ORIGEM) =>
    Promise.resolve(
      app.request(
        caminho,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: origem,
            'cf-connecting-ip': '203.0.113.7',
            ...(cookie ? { cookie } : {}),
          },
          body: JSON.stringify(corpo),
        },
        env,
      ),
    );
  const r = await post('/api/acesso/senha/definir', { codigo: CODIGO, email: EMAIL, senha: SENHA });
  const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0]!;
  const sessao = async () =>
    (await app.request('/api/sessao', { headers: { cookie } }, env)).json() as Promise<
      Record<string, unknown>
    >;
  return { app, env, post, cookie, sessao, db: banco.db };
}

describe('nome de exibição', () => {
  it('normaliza e valida o nome', () => {
    expect(normalizarNome('  Maduh  ')).toBe('Maduh');
    expect(normalizarNome('   ')).toBeNull();
    expect(normalizarNome('Ana-Júlia D’Ávila')).toBe('Ana-Júlia D’Ávila');
    expect(normalizarNome('<b>x</b>')).toBe(false);
    expect(normalizarNome('a'.repeat(41))).toBe(false);
  });

  it('salva, lê na sessão e limpa; não altera e-mail, perfil nem permissões', async () => {
    const m = await montar();
    const antes = await m.sessao();
    expect(antes.nomeExibicao).toBeNull();
    const r = await m.post('/api/sessao/nome', { nome: ' Maduh ' }, m.cookie);
    expect(r.status).toBe(200);
    const depois = await m.sessao();
    expect(depois.nomeExibicao).toBe('Maduh');
    expect({ ...depois, nomeExibicao: null }).toEqual({ ...antes, nomeExibicao: null });
    const u = await m.db
      .prepare(`SELECT identificador, perfil FROM usuarios WHERE id = 'usr-dona'`)
      .first<{ identificador: string; perfil: string }>();
    expect(u).toEqual({ identificador: EMAIL, perfil: 'proprietaria' });
    expect((await m.post('/api/sessao/nome', { nome: '' }, m.cookie)).status).toBe(200);
    expect((await m.sessao()).nomeExibicao).toBeNull();
  });

  it('recusa nome inválido, campos extras, origem alheia e falta de sessão', async () => {
    const m = await montar();
    expect((await m.post('/api/sessao/nome', { nome: '<script>' }, m.cookie)).status).toBe(422);
    expect((await m.post('/api/sessao/nome', { nome: 'Ok', perfil: 'x' }, m.cookie)).status).toBe(
      400,
    );
    expect(
      (await m.post('/api/sessao/nome', { nome: 'Ok' }, m.cookie, 'https://outro.exemplo')).status,
    ).toBeGreaterThanOrEqual(400);
    expect((await m.post('/api/sessao/nome', { nome: 'Ok' })).status).toBe(401);
    expect((await m.sessao()).nomeExibicao).toBeNull();
  });
});
