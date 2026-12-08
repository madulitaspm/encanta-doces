/** F04: webhook público isolado do WhatsApp. DADOS FICTÍCIOS; nada é exposto (desligado por padrão). */
import { afterEach, describe, expect, it } from 'vitest';
import { assinaturaEsperada } from '../src/social/whatsapp';
import { tratarWebhookWhatsapp } from '../src/social/webhook-publico';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';

let m: Mundo;
afterEach(async () => m.fechar());
const URL_ = 'https://exemplo.test/webhooks/whatsapp';
const corpo = JSON.stringify({
  object: 'whatsapp_business_account',
  entry: [
    {
      id: 'e',
      changes: [
        {
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            metadata: { phone_number_id: '1' },
            messages: [
              {
                from: '5511999990000',
                id: 'wamid.F04',
                timestamp: '1800000000',
                type: 'text',
                text: { body: 'Olá, quero um bolo' },
              },
            ],
          },
        },
      ],
    },
  ],
});

async function preparar() {
  m = await criarMundo({ SOCIAL_MODO: 'simulado' });
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'social',
      acao: 'conta',
      plataforma: 'whatsapp',
      nome: 'Zap fictício',
    }),
  );
  const conta = (await m.json<{ contas: { id: string }[] }>('GET', '/api/social/contas')).corpo
    .contas[0]!.id;
  const env = {
    DB: m.db,
    WHATSAPP_WEBHOOK_ATIVO: '1',
    WHATSAPP_APP_SECRET: 'segredo-ficticio',
    WHATSAPP_VERIFY_TOKEN: 'verifica-ficticio',
    WHATSAPP_EMPRESA_ID: 'emp-a',
    WHATSAPP_CONTA_ID: conta,
  };
  const assinar = async (c: string) => `sha256=${await assinaturaEsperada(c, 'segredo-ficticio')}`;
  return { env, assinar };
}
const post = (c: string, h: Record<string, string> = {}) =>
  new Request(URL_, { method: 'POST', body: c, headers: h });

describe('webhook público do WhatsApp', () => {
  it('desligado por padrão: 404 mesmo com assinatura correta', async () => {
    const { env, assinar } = await preparar();
    const r = await tratarWebhookWhatsapp(
      post(corpo, { 'x-hub-signature-256': await assinar(corpo) }),
      { ...env, WHATSAPP_WEBHOOK_ATIVO: undefined },
    );
    expect(r.status).toBe(404);
    expect(await m.contar('social_mensagens', `plataforma = 'whatsapp'`)).toBe(0);
  });

  it('verificação do registro: token certo devolve o desafio; errado, 403', async () => {
    const { env } = await preparar();
    const ok = await tratarWebhookWhatsapp(
      new Request(
        `${URL_}?hub.mode=subscribe&hub.challenge=123&hub.verify_token=verifica-ficticio`,
      ),
      env,
    );
    expect([ok.status, await ok.text()]).toEqual([200, '123']);
    const ruim = await tratarWebhookWhatsapp(
      new Request(`${URL_}?hub.mode=subscribe&hub.challenge=123&hub.verify_token=errado`),
      env,
    );
    expect(ruim.status).toBe(403);
  });

  it('assinatura sobre o corpo original: inválida ou ausente é 403 e nada é gravado; válida grava uma vez (reentrega não duplica)', async () => {
    const { env, assinar } = await preparar();
    expect((await tratarWebhookWhatsapp(post(corpo), env)).status).toBe(403);
    expect(
      (
        await tratarWebhookWhatsapp(
          post(corpo, { 'x-hub-signature-256': 'sha256=' + '0'.repeat(64) }),
          env,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await tratarWebhookWhatsapp(
          post(corpo + ' ', { 'x-hub-signature-256': await assinar(corpo) }),
          env,
        )
      ).status,
    ).toBe(403);
    expect(await m.contar('social_mensagens', `plataforma = 'whatsapp'`)).toBe(0);
    const h = { 'x-hub-signature-256': await assinar(corpo) };
    expect((await tratarWebhookWhatsapp(post(corpo, h), env)).status).toBe(200);
    expect((await tratarWebhookWhatsapp(post(corpo, h), env)).status).toBe(200);
    expect(await m.contar('social_mensagens', `plataforma = 'whatsapp'`)).toBe(1);
  });

  it('sem configuração completa (empresa/conta/segredo) responde 503; corpo grande, 413; método estranho, 405', async () => {
    const { env, assinar } = await preparar();
    const h = { 'x-hub-signature-256': await assinar(corpo) };
    expect(
      (await tratarWebhookWhatsapp(post(corpo, h), { ...env, WHATSAPP_EMPRESA_ID: undefined }))
        .status,
    ).toBe(503);
    expect(
      (await tratarWebhookWhatsapp(post(corpo, h), { ...env, WHATSAPP_CONTA_ID: 'inexistente' }))
        .status,
    ).toBe(503);
    const grande = 'x'.repeat(300 * 1024);
    expect((await tratarWebhookWhatsapp(post(grande, h), env)).status).toBe(413);
    expect((await tratarWebhookWhatsapp(new Request(URL_, { method: 'PUT' }), env)).status).toBe(
      405,
    );
  });

  it('a API comum continua exigindo autenticação em /api/* (nenhuma exceção foi aberta)', async () => {
    await preparar();
    const r = await m.app.request('/api/social/painel', {}, m.env);
    expect([401, 403]).toContain(r.status);
  });
});
