import { expect, it } from 'vitest';
import { criarApp } from '../src/http/app';
import { caminhoDaApi } from '../src/publicado/estatico';
import { type Env } from '../src/config';
import { CAMINHO_WEBHOOK_WHATSAPP, tratarWebhookWhatsapp } from '../src/social/webhook-publico';

const origem = 'https://encanta-doces.exemplo.workers.dev';
const env = {
  // Este contrato é anterior a qualquer leitura do D1. Um acesso inesperado falha no teste.
  DB: {} as D1Database,
  APP_ENV: 'staging',
  AUTH_MODE: 'sessao',
  AMBIENTE_TESTE_REMOTO: '1',
  ACESSO_ORIGEM: origem,
  AI_PROVIDER: 'nenhum',
} satisfies Env;

it('validação Passkey: todo endpoint de negócio cadastrado recusa visitante sem sessão', async () => {
  const app = criarApp();
  const publicos = new Set([
    'GET /api/saude',
    'GET /api/teste/entrar',
    'POST /api/acesso/passkey/registro/opcoes',
    'POST /api/acesso/passkey/registro/verificar',
    'POST /api/acesso/passkey/entrada/opcoes',
    'POST /api/acesso/passkey/entrada/verificar',
    'POST /api/acesso/primeiro-acesso',
    'POST /api/acesso/senha/definir',
    'POST /api/acesso/senha/entrar',
    'POST /api/acesso/senha/recuperar',
    'POST /api/acesso/senha/solicitar',
    'POST /api/fundadora/situacao',
    'POST /api/fundadora/recuperar',
    'POST /api/acesso/senha/redefinir',
    'POST /api/acesso/cadastro',
    'POST /api/acesso/access/entrar',
    'POST /api/acesso/access/concluir',
    'POST /api/acesso/senha/esqueci',
    'POST /api/acesso/senha/nova',
    'POST /api/acesso/cadastro/verificar',
    'POST /api/acesso/cadastro/concluir',
    'POST /api/acesso/cadastro/reenviar',
    'GET /api/acesso/google',
    'GET /api/acesso/opcoes',
  ]);
  const rotas = new Map<string, { method: string; path: string }>();
  for (const { method, path } of app.routes) {
    const chave = `${method} ${path}`;
    if (method !== 'ALL' && path.startsWith('/api/') && !publicos.has(chave))
      rotas.set(chave, { method, path });
  }
  expect(rotas.size).toBeGreaterThan(50);
  for (const [chave, { method, path }] of rotas) {
    const alvo = path.replace(/:[\w]+(?:\{[^}]+\})?\??/g, 'verificacao-fixture');
    const r = await app.request(
      origem + alvo,
      {
        method,
        headers: { origin: origem },
      },
      env,
    );
    expect([401, 403], chave).toContain(r.status);
    expect(await r.json(), chave).toMatchObject({ erro: expect.any(String) });
  }
});

it('health não expõe registros e webhook permanece inacessível na validação', async () => {
  const r = await criarApp().request(`${origem}/api/saude`, {}, env);
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({
    status: 'ok',
    ambiente: 'staging',
    autenticacao: 'SESSAO (TESTES)',
    ia: 'DESATIVADA',
  });
  expect(caminhoDaApi(CAMINHO_WEBHOOK_WHATSAPP)).toBe(true);
  const w = await tratarWebhookWhatsapp(new Request(origem + CAMINHO_WEBHOOK_WHATSAPP), env);
  expect(w.status).toBe(404);
});
