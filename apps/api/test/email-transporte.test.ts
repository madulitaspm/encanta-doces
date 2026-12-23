import { describe, expect, it } from 'vitest';
import {
  caixaSimulada,
  emailDeCadastro,
  emailDeRecuperacao,
  enviarEmail,
  transporteConfigurado,
} from '../src/email/transporte';

const msg = emailDeCadastro('ana@exemplo.com', 'https://x.test/criar-conta#TOKEN', 72);
const RESEND = {
  EMAIL_TRANSPORTE: 'resend',
  RESEND_API_KEY: 'chave-ficticia-1234567890',
  EMAIL_REMETENTE: 'Grimorium <contato@exemplo.com>',
};

describe('transporte de e-mail transacional', () => {
  it('desligado por padrão e com configuração incompleta: nada é enviado, sem erro', async () => {
    const buscar = (async () => {
      throw new Error('não deveria chamar a rede');
    }) as unknown as typeof fetch;
    for (const env of [
      {},
      { EMAIL_TRANSPORTE: 'resend' },
      { ...RESEND, RESEND_API_KEY: 'curta' },
      { ...RESEND, EMAIL_REMETENTE: 'sem-arroba' },
      { EMAIL_TRANSPORTE: 'qualquer' },
    ]) {
      expect(transporteConfigurado(env)).toBe(false);
      expect(await enviarEmail(env, msg, buscar)).toEqual({ ok: false, motivo: 'desligado' });
    }
  });

  it('Resend: POST HTTPS com chave só no cabeçalho, remetente verificado e destinatário único', async () => {
    let visto: { url: string; init: RequestInit } | undefined;
    const buscar = (async (url: string, init: RequestInit) => {
      visto = { url, init };
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    expect(await enviarEmail(RESEND, msg, buscar)).toEqual({ ok: true });
    expect(visto!.url).toBe('https://api.resend.com/emails');
    const h = visto!.init.headers as Record<string, string>;
    expect(h.authorization).toBe(`Bearer ${RESEND.RESEND_API_KEY}`);
    const corpo = JSON.parse(String(visto!.init.body));
    expect(corpo).toMatchObject({ from: RESEND.EMAIL_REMETENTE, to: ['ana@exemplo.com'] });
    expect(String(visto!.init.body)).not.toContain(RESEND.RESEND_API_KEY);
  });

  it('falha do provedor ou da rede vira { ok:false }; quebra de linha no destinatário é recusada', async () => {
    expect(
      await enviarEmail(
        RESEND,
        msg,
        (async () => new Response('x', { status: 422 })) as unknown as typeof fetch,
      ),
    ).toEqual({ ok: false, motivo: 'falha' });
    expect(
      await enviarEmail(RESEND, msg, (async () => {
        throw new Error('rede');
      }) as unknown as typeof fetch),
    ).toEqual({ ok: false, motivo: 'falha' });
    expect(
      await enviarEmail(
        RESEND,
        { ...msg, para: 'a@b.com\r\nBcc: x@y.com' },
        (async () => new Response('{}')) as unknown as typeof fetch,
      ),
    ).toEqual({ ok: false, motivo: 'falha' });
  });

  it('simulado guarda em memória; o texto traz o link e o HTML escapa conteúdo', async () => {
    caixaSimulada.length = 0;
    const r = emailDeRecuperacao('a@b.com', 'https://x.test/nova-senha#T"><script>', 60);
    expect(await enviarEmail({ EMAIL_TRANSPORTE: 'simulado' }, r)).toEqual({ ok: true });
    expect(caixaSimulada).toHaveLength(1);
    expect(r.texto).toContain('https://x.test/nova-senha#T');
    expect(r.html).not.toContain('<script>');
  });
});
