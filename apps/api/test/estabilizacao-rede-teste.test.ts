import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ehHostDeRedePrivada, ehHostLocal } from '../src/auth/identidade';
import { zerarFalhas } from '../src/auth/acesso-teste';
import { validarConfiguracao, type Env } from '../src/config';
import { criarApp } from '../src/http/app';
import { criarBancoSemeado } from './d1';

/**
 * Ambiente de TESTES da proprietária na rede local (celular/tablet), dados FICTÍCIOS: só em
 * development, só com código de acesso, só hosts de rede privada. Não é autenticação de produção.
 */
const CODIGO = 'codigo-de-teste-123';
let banco: Awaited<ReturnType<typeof criarBancoSemeado>>;
beforeAll(async () => {
  banco = await criarBancoSemeado();
});
afterAll(async () => banco?.fechar());
const env = (extra: Partial<Env> = {}): Env => ({
  DB: banco.db,
  APP_ENV: 'development',
  AUTH_MODE: 'dev',
  AI_PROVIDER: 'simulado',
  TESTE_REDE_LOCAL: '1',
  CODIGO_ACESSO_TESTE: CODIGO,
  ...extra,
});
const app = criarApp();
const chamar = (url: string, e: Env, cabecalhos: Record<string, string> = {}) =>
  Promise.resolve(app.request(url, { headers: { 'x-dev-usuario': 'dona', ...cabecalhos } }, e));

describe('configuração do modo de rede local de teste', () => {
  it('só com development, código de 8+ caracteres e valor "1"', () => {
    expect(validarConfiguracao(env())).toMatchObject({
      ok: true,
      config: { redeLocalDeTeste: true },
    });
    expect(validarConfiguracao(env({ TESTE_REDE_LOCAL: undefined }))).toMatchObject({
      ok: true,
      config: { redeLocalDeTeste: false },
    });
    for (const ruim of [
      env({ APP_ENV: 'test' }),
      env({ APP_ENV: 'production' }),
      env({ APP_ENV: 'staging' }),
      env({ CODIGO_ACESSO_TESTE: undefined }),
      env({ CODIGO_ACESSO_TESTE: 'curto' }),
      env({ TESTE_REDE_LOCAL: 'true' }),
    ])
      expect(validarConfiguracao(ruim).ok).toBe(false);
  });

  it('hosts: rede privada e .local sim; endereço público, domínio e mascarado não', () => {
    for (const h of ['192.168.0.20', '10.1.2.3', '172.16.0.1', '172.31.255.254', 'tablet.local'])
      expect(ehHostDeRedePrivada(h), h).toBe(true);
    for (const h of [
      '8.8.8.8',
      '172.32.0.1',
      '172.15.0.1',
      '192.169.0.1',
      '11.0.0.1',
      '300.1.1.1',
      'exemplo.com',
      'x.workers.dev',
      '192.168.0.20.evil.com',
      'evil.local.com',
    ])
      expect(ehHostDeRedePrivada(h), h).toBe(false);
    // sem o modo de teste, a rede privada NÃO é host local
    expect(ehHostLocal('http://192.168.0.20:8787/', false)).toBe(false);
    expect(ehHostLocal('http://192.168.0.20:8787/', true)).toBe(true);
    expect(ehHostLocal('https://x.workers.dev/', true)).toBe(false);
  });
});

describe('portão de acesso (cookie) para toda requisição', () => {
  it('sem modo de teste: rede privada continua recusada (503), inclusive na rota de entrada; em loopback a rota de entrada não existe (404)', async () => {
    const e = env({ TESTE_REDE_LOCAL: undefined, CODIGO_ACESSO_TESTE: undefined });
    expect((await chamar('http://192.168.0.20:8787/api/sessao', e)).status).toBe(503);
    expect((await chamar('http://192.168.0.20:8787/api/teste/entrar?codigo=x', e)).status).toBe(
      503,
    );
    expect((await chamar('http://127.0.0.1:8787/api/teste/entrar?codigo=x', e)).status).toBe(404);
  });

  it('sem cookie: 401 sem dados, em rede privada E em loopback (o Host não isenta ninguém)', async () => {
    expect((await chamar('http://127.0.0.1:8787/api/sessao', env())).status).toBe(401);
    expect((await chamar('http://localhost:8787/api/pedidos', env())).status).toBe(401);
    const r = await chamar('http://192.168.0.20:8787/api/sessao', env());
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ erro: 'ACESSO_DE_TESTE_REQUERIDO' });
    expect((await chamar('http://192.168.0.20:8787/api/pedidos', env())).status).toBe(401);
  });

  it('código errado não dá cookie; o certo dá cookie HttpOnly e libera só aquele aparelho', async () => {
    zerarFalhas();
    const ruim = await chamar('http://192.168.0.20:8787/api/teste/entrar?codigo=errado', env());
    expect(ruim.status).toBe(403);
    expect(ruim.headers.get('set-cookie')).toBeNull();
    const bom = await chamar(`http://192.168.0.20:8787/api/teste/entrar?codigo=${CODIGO}`, env());
    expect(bom.status).toBe(302);
    expect(bom.headers.get('location')).toBe('/');
    const cookie = bom.headers.get('set-cookie')!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).not.toContain(CODIGO); // guarda um derivado, nunca o código
    const par = cookie.split(';')[0]!;
    const ok = await chamar('http://192.168.0.20:8787/api/sessao', env(), { cookie: par });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ perfil: 'proprietaria' });
    // cookie adulterado ou de outro valor: recusado
    expect(
      (await chamar('http://192.168.0.20:8787/api/sessao', env(), { cookie: `${par}0` })).status,
    ).toBe(401);
    expect(
      (await chamar('http://192.168.0.20:8787/api/sessao', env(), { cookie: 'encanta_teste=abc' }))
        .status,
    ).toBe(401);
  });

  it('com o cookie, as proteções por perfil continuam valendo (Produção não vê financeiro)', async () => {
    const bom = await chamar(`http://192.168.0.20:8787/api/teste/entrar?codigo=${CODIGO}`, env());
    const par = bom.headers.get('set-cookie')!.split(';')[0]!;
    const prod = await chamar('http://192.168.0.20:8787/api/financeiro/contas', env(), {
      cookie: par,
      'x-dev-usuario': 'dev-producao',
    });
    expect(prod.status).toBe(403);
  });

  it('10 códigos errados bloqueiam novas tentativas (429), mesmo com o código certo', async () => {
    zerarFalhas();
    for (let i = 0; i < 10; i++)
      expect(
        (await chamar('http://192.168.0.20:8787/api/teste/entrar?codigo=x' + i, env())).status,
      ).toBe(403);
    expect(
      (await chamar(`http://192.168.0.20:8787/api/teste/entrar?codigo=${CODIGO}`, env())).status,
    ).toBe(429);
    zerarFalhas();
  });

  it('endereço público com o modo de teste ligado segue recusado (503), com ou sem cookie', async () => {
    const bom = await chamar(`http://192.168.0.20:8787/api/teste/entrar?codigo=${CODIGO}`, env());
    const par = bom.headers.get('set-cookie')!.split(';')[0]!;
    expect((await chamar('https://x.workers.dev/api/sessao', env(), { cookie: par })).status).toBe(
      503,
    );
  });
});
