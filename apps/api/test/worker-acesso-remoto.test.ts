import { afterEach, describe, expect, it } from 'vitest';
import worker from '../src/worker';
import type { Env } from '../src/config';
import { criarBancoSemeado, type BancoTeste } from './d1';

/**
 * Paridade com o ambiente publicado: entrada REAL do Worker (`fetch`), configuração igual à da Cloudflare
 * (staging remoto, AUTH_MODE=sessao, origem https) e os dois segredos do código de ativação.
 */
const ORIGEM = 'https://encanta-doces-teste.exemplo.workers.dev';
const CODIGO = 'codigo-de-ativacao-com-mais-de-24-caracteres';
const ATE = new Date(Date.now() + 86_400_000).toISOString();
let banco: BancoTeste | undefined;
afterEach(async () => {
  await banco?.fechar();
  banco = undefined;
});

async function env(): Promise<Env> {
  banco = await criarBancoSemeado();
  await banco.db
    .prepare(`UPDATE usuarios SET ativo = 0 WHERE perfil = 'proprietaria' AND id <> 'usr-dona'`)
    .run();
  return {
    DB: banco.db,
    APP_ENV: 'staging',
    AMBIENTE_TESTE_REMOTO: '1',
    AUTH_MODE: 'sessao',
    ACESSO_ORIGEM: ORIGEM,
    AI_PROVIDER: 'nenhum',
    LIMITE_CONSULTAS_D1: '45',
    CODIGO_PRIMEIRO_ACESSO: CODIGO,
    CODIGO_PRIMEIRO_ACESSO_VALIDO_ATE: ATE,
  };
}
const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as never;
const post = (e: Env, caminho: string, corpo: unknown, url = ORIGEM) =>
  worker.fetch(
    new Request(url + caminho, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: ORIGEM,
        'cf-connecting-ip': '203.0.113.5',
      },
      body: JSON.stringify(corpo),
    }),
    e,
    ctx,
  );

describe('Worker publicado (configuração remota, HTTPS)', () => {
  it('rotas públicas de acesso existem (nenhuma responde 404) e o HSTS está presente', async () => {
    const e = await env();
    const op = await post(e, '/api/acesso/passkey/entrada/opcoes', {});
    expect(op.status).toBe(200);
    expect(op.headers.get('strict-transport-security')).toMatch(/max-age=/);
    const pa = await post(e, '/api/acesso/primeiro-acesso', { codigo: CODIGO });
    expect(pa.status).toBe(200);
  });

  it('senha: definir → entrar, tudo pelo Worker real em HTTPS', async () => {
    const e = await env();
    const d = await post(e, '/api/acesso/senha/definir', {
      codigo: CODIGO,
      email: 'dona@exemplo.com',
      senha: 'Minha-senha-forte-2026',
    });
    expect(d.status).toBe(200);
    expect(d.headers.get('set-cookie')).toMatch(/^__Host-encanta_sessao=/);
    const l = await post(e, '/api/acesso/senha/entrar', {
      email: 'dona@exemplo.com',
      senha: 'Minha-senha-forte-2026',
    });
    expect(l.status).toBe(200);
  });

  it('em HTTP nada é processado: POST recusado (403) sem criar senha nem convite', async () => {
    const e = await env();
    const r = await post(
      e,
      '/api/acesso/senha/definir',
      { codigo: CODIGO, email: 'dona@exemplo.com', senha: 'Minha-senha-forte-2026' },
      ORIGEM.replace('https', 'http'),
    );
    expect(r.status).toBe(403);
    const n = await banco!.db
      .prepare(`SELECT COUNT(*) n FROM credenciais_senha`)
      .first<{ n: number }>();
    expect(n!.n).toBe(0);
  });
});

describe('Worker publicado com a IA acordada (Workers AI gratuito): rotas de dados fechadas sem sessão', () => {
  const IA = {
    AI_PROVIDER: 'workers-ai',
    IA_MODELO: '@cf/openai/gpt-oss-120b',
    IA_CONFIRMA_PLANO_GRATUITO: '1',
    IA_LIMITE_NEURONS_DIA: '8000',
    IA_LIMITE_CHAMADAS_DIA: '150',
    IA_NEURONS_ENTRADA_POR_MILHAO: '31818',
    IA_NEURONS_SAIDA_POR_MILHAO: '68182',
    IA_FORMATO: 'chat',
  };
  it.each(['/api/pedidos', '/api/clientes', '/api/financeiro/contas', '/api/sessao'])(
    'anônimo em %s → 401 NAO_AUTENTICADO (nunca 404) com o binding AI',
    async (caminho) => {
      const e = { ...(await env()), ...IA, AI: { run: async () => ({}) } } as unknown as Env;
      const r = await worker.fetch(new Request(ORIGEM + caminho), e, ctx);
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ erro: 'NAO_AUTENTICADO' });
    },
  );
  it('sem o binding AI a configuração é recusada (503, falha fechada), nunca dados', async () => {
    const e = { ...(await env()), ...IA } as unknown as Env;
    const r = await worker.fetch(new Request(ORIGEM + '/api/pedidos'), e, ctx);
    expect(r.status).toBe(503);
  });
});

describe('marca da aplicação (distingue o Worker da borda da Cloudflare na verificação pública)', () => {
  it('toda resposta do Worker leva x-encanta-aplicacao: 401, rota inexistente, redirecionamento HTTPS, webhook e estáticos', async () => {
    const e = await env();
    const marca = (r: Response) => r.headers.get('x-encanta-aplicacao');
    const r401 = await worker.fetch(new Request(ORIGEM + '/api/pedidos'), e, ctx);
    expect([r401.status, marca(r401)]).toEqual([401, '1']);
    const r404 = await worker.fetch(new Request(ORIGEM + '/api/nao-existe'), e, ctx);
    expect(marca(r404)).toBe('1');
    const http = await worker.fetch(
      new Request(ORIGEM.replace('https:', 'http:') + '/api/saude'),
      e,
      ctx,
    );
    expect([http.status, marca(http)]).toEqual([308, '1']);
    const wh = await worker.fetch(new Request(ORIGEM + '/webhooks/whatsapp'), e, ctx);
    expect(marca(wh)).toBe('1');
    const { comEstaticos } = await import('../src/publicado/estatico');
    const publicado = comEstaticos(worker, {
      ativos: { '/index.html': { tipo: 'text/html', b64: btoa('<html></html>'), etag: '"x"' } },
      cabecalhos: {},
    });
    const front = await publicado.fetch!(new Request(ORIGEM + '/'), e, ctx);
    expect([front.status, marca(front)]).toEqual([200, '1']);
    const estatico404 = await publicado.fetch!(new Request(ORIGEM + '/falta.js'), e, ctx);
    expect([estatico404.status, marca(estatico404)]).toEqual([404, '1']);
  });
});
