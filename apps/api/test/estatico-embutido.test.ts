import { describe, expect, it } from 'vitest';
import { caminhoDaApi, comEstaticos, criarServidorEstatico } from '../src/publicado/estatico';

const b64 = (s: string) => Buffer.from(s).toString('base64');
const manifesto = {
  ativos: {
    '/index.html': { tipo: 'text/html; charset=utf-8', b64: b64('<html>app</html>'), etag: '"i"' },
    '/assets/app.js': {
      tipo: 'text/javascript; charset=utf-8',
      b64: b64('console.log(1)'),
      etag: '"j"',
    },
  },
  cabecalhos: { 'Content-Security-Policy': "default-src 'self'", 'X-Frame-Options': 'DENY' },
};
const pedir = (caminho: string, init?: RequestInit) =>
  criarServidorEstatico(manifesto)(new Request(`https://x.workers.dev${caminho}`, init));

describe('estáticos embutidos no Worker (publicação por REST)', () => {
  it('serve o index na raiz e como fallback de navegação (SPA), com os cabeçalhos de segurança', async () => {
    for (const c of ['/', '/pedidos/abc', '/convite']) {
      const r = await pedir(c);
      expect(r.status).toBe(200);
      expect(await r.text()).toBe('<html>app</html>');
      expect(r.headers.get('Content-Security-Policy')).toBe("default-src 'self'");
      expect(r.headers.get('Cache-Control')).toBe('no-cache');
    }
  });
  it('arquivo com extensão inexistente é 404 (não vira index) e ativos têm cache imutável', async () => {
    expect((await pedir('/assets/faltando.js')).status).toBe(404);
    const r = await pedir('/assets/app.js');
    expect(r.headers.get('Cache-Control')).toContain('immutable');
    expect(r.headers.get('Content-Type')).toContain('javascript');
  });
  it('ETag condicional, HEAD, método não permitido e caminhos hostis', async () => {
    expect((await pedir('/assets/app.js', { headers: { 'If-None-Match': '"j"' } })).status).toBe(
      304,
    );
    const h = await pedir('/', { method: 'HEAD' });
    expect(h.status).toBe(200);
    expect(await h.text()).toBe('');
    expect((await pedir('/', { method: 'POST' })).status).toBe(405);
    expect((await pedir('/%5Csegredo')).status).toBe(400);
    expect(await (await pedir('/%2e%2e/segredo')).text()).toBe('<html>app</html>'); // normalizado: nada fora do manifesto
    expect((await pedir('/%E0%A4%A')).status).toBe(400);
  });
  it('/api e o cron seguem para a API; o resto, para os estáticos', async () => {
    expect(caminhoDaApi('/api/saude')).toBe(true);
    expect(caminhoDaApi('/apiary')).toBe(false);
    const api = { fetch: async () => new Response('api') } as unknown as ExportedHandler<unknown>;
    const w = comEstaticos(api, manifesto);
    const ctx = {} as ExecutionContext;
    expect(await (await w.fetch!(new Request('https://x/api/saude'), {}, ctx)).text()).toBe('api');
    expect(await (await w.fetch!(new Request('https://x/'), {}, ctx)).text()).toBe(
      '<html>app</html>',
    );
  });
});
