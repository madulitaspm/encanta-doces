import { describe, expect, it } from 'vitest';
import { comHsts, exigirHttps } from '../src/http/https';

const env = { ACESSO_ORIGEM: 'https://app.exemplo.workers.dev' };

describe('HTTPS obrigatório', () => {
  it('GET em HTTP redireciona 308 para a ORIGEM CONFIGURADA (ignora Host)', () => {
    const r = exigirHttps(new Request('http://evil.test/api/x?a=1'), env);
    expect(r?.status).toBe(308);
    expect(r?.headers.get('location')).toBe('https://app.exemplo.workers.dev/api/x?a=1');
  });
  it('POST em HTTP é recusado (403) sem ler o corpo — código/convite nunca processados', async () => {
    const req = new Request('http://app.exemplo.workers.dev/api/acesso/primeiro-acesso', {
      method: 'POST',
      body: '{"codigo":"segredo"}',
    });
    const r = exigirHttps(req, env);
    expect(r?.status).toBe(403);
    expect(await r?.text()).not.toContain('segredo');
    expect(req.bodyUsed).toBe(false);
  });
  it('HTTPS passa; origem http (dev/teste) não é afetada', () => {
    expect(exigirHttps(new Request('https://app.exemplo.workers.dev/'), env)).toBeNull();
    expect(
      exigirHttps(new Request('http://localhost/'), { ACESSO_ORIGEM: 'http://localhost' }),
    ).toBeNull();
  });
  it('HSTS só em ambiente https', () => {
    expect(comHsts(new Response('x'), env).headers.get('strict-transport-security')).toMatch(
      /max-age=/,
    );
    expect(
      comHsts(new Response('x'), { ACESSO_ORIGEM: 'http://localhost' }).headers.get(
        'strict-transport-security',
      ),
    ).toBeNull();
  });
});
