/** WhatsApp Business (adaptado do great-detail/WhatsApp-JS-SDK, MIT): webhook, janela, consentimento, custos. FICTÍCIO. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  assinaturaEsperada,
  clienteWhatsapp,
  decidirEnvio,
  extrairEventos,
  janelaAberta,
  montar,
  verificarAssinatura,
  verificarRegistro,
} from '../src/social/whatsapp';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';

const SEGREDO = 'segredo-ficticio-do-app';
const HORA = 3_600_000;
const notificacao = (extra: Record<string, unknown> = {}) => ({
  object: 'whatsapp_business_account',
  entry: [
    {
      changes: [
        {
          field: 'messages',
          value: {
            metadata: { phone_number_id: 'N1', display_phone_number: '5500000000' },
            contacts: [{ wa_id: '5511999990000', profile: { name: 'Cliente Fictícia' } }],
            ...extra,
          },
        },
      ],
    },
  ],
});
const msg = (id: string, corpo: string, ts = 1_700_000_000) => ({
  id,
  from: '5511999990000',
  timestamp: String(ts),
  type: 'text',
  text: { body: corpo },
});

describe('webhook: registro e assinatura', () => {
  it('registro exige hub.mode, challenge e token igual', () => {
    expect(
      verificarRegistro(
        { 'hub.mode': 'subscribe', 'hub.challenge': 'abc', 'hub.verify_token': 't' },
        't',
      ),
    ).toEqual({ ok: true, desafio: 'abc' });
    for (const q of [
      { 'hub.mode': 'x', 'hub.challenge': 'abc', 'hub.verify_token': 't' },
      { 'hub.mode': 'subscribe', 'hub.verify_token': 't' },
      { 'hub.mode': 'subscribe', 'hub.challenge': 'abc', 'hub.verify_token': 'errado' },
      { 'hub.mode': 'subscribe', 'hub.challenge': 'abc' },
    ])
      expect(verificarRegistro(q, 't').ok).toBe(false);
  });
  it('assinatura HMAC-SHA256 sobre o corpo bruto; adulterado, ausente ou sem segredo é recusado', async () => {
    const corpo = JSON.stringify(notificacao({ messages: [msg('w1', 'oi')] }));
    const sig = 'sha256=' + (await assinaturaEsperada(corpo, SEGREDO));
    expect(await verificarAssinatura(corpo, sig, SEGREDO)).toBe(true);
    expect(await verificarAssinatura(corpo + ' ', sig, SEGREDO)).toBe(false);
    expect(await verificarAssinatura(corpo, sig, 'outro')).toBe(false);
    expect(await verificarAssinatura(corpo, undefined, SEGREDO)).toBe(false);
    expect(await verificarAssinatura(corpo, sig, undefined)).toBe(false);
    expect(await verificarAssinatura(undefined, sig, SEGREDO)).toBe(false);
  });
  it('extrai mensagens (texto, resposta interativa, mídia sem texto) e status com custo', () => {
    const ev = extrairEventos(
      notificacao({
        messages: [
          msg('w1', 'Quero um bolo'),
          {
            id: 'w2',
            from: '5511999990000',
            timestamp: '1700000100',
            type: 'interactive',
            interactive: { type: 'button_reply', button_reply: { id: 'b1', title: 'Sim' } },
          },
          { id: 'w3', from: '5511999990000', timestamp: '1700000200', type: 'sticker' },
        ],
        statuses: [
          {
            id: 'out1',
            status: 'sent',
            timestamp: 1700000300,
            pricing: { category: 'marketing', billable: true },
          },
        ],
      }),
    )!;
    expect(ev.idNumero).toBe('N1');
    expect(ev.mensagens.map((x) => x.texto)).toEqual(['Quero um bolo', 'Sim', null]);
    expect(ev.mensagens[0]).toMatchObject({
      nome: 'Cliente Fictícia',
      recebidaEm: 1_700_000_000_000,
    });
    expect(ev.statuses[0]).toMatchObject({
      status: 'sent',
      categoria: 'marketing',
      cobravel: true,
    });
    expect(extrairEventos({ entry: 'x' })).toBeNull();
  });
});

describe('janela de 24 h, consentimento e decisão de envio', () => {
  const agora = 1_700_100_000_000;
  const base = {
    ultimaDoClienteEm: agora - 2 * HORA,
    consentimento: 'desconhecido',
    atendimento: 'assistente',
  } as const;
  it('texto livre só dentro da janela; fora dela só modelo com consentimento', () => {
    expect(janelaAberta(agora - 23 * HORA, agora)).toBe(true);
    expect(janelaAberta(agora - 25 * HORA, agora)).toBe(false);
    expect(decidirEnvio(base, 'texto_livre', agora).permitido).toBe(true);
    const fora = { ...base, ultimaDoClienteEm: agora - 30 * HORA };
    expect(decidirEnvio(fora, 'texto_livre', agora).permitido).toBe(false);
    expect(decidirEnvio(fora, 'modelo', agora).permitido).toBe(false);
    expect(decidirEnvio({ ...fora, consentimento: 'concedido' }, 'modelo', agora).permitido).toBe(
      true,
    );
    expect(decidirEnvio({ ...base, ultimaDoClienteEm: null }, 'texto_livre', agora).permitido).toBe(
      false,
    );
  });
  it('revogado bloqueia tudo; atendimento humano silencia o assistente, mas não a pessoa', () => {
    expect(
      decidirEnvio({ ...base, consentimento: 'revogado' }, 'texto_livre', agora).permitido,
    ).toBe(false);
    const h = { ...base, atendimento: 'humano' } as const;
    expect(decidirEnvio(h, 'texto_livre', agora).permitido).toBe(false);
    expect(decidirEnvio(h, 'texto_livre', agora, 'humano').permitido).toBe(true);
  });
});

describe('montagem das mensagens e cliente (fetch falso)', () => {
  it('formatos do SDK: texto, imagem, documento, botões, lista, modelo e leitura', () => {
    expect(montar.texto('55', 'oi')).toMatchObject({
      messaging_product: 'whatsapp',
      type: 'text',
      to: '55',
    });
    expect(montar.midia('55', 'image', { link: 'https://x/a.jpg' }, 'foto')).toMatchObject({
      type: 'image',
      image: { link: 'https://x/a.jpg', caption: 'foto' },
    });
    expect(montar.midia('55', 'document', { id: 'M1' }, undefined, 'cardapio.pdf')).toMatchObject({
      document: { id: 'M1', filename: 'cardapio.pdf' },
    });
    expect(
      montar.botoes('55', 'Escolha', [{ id: 'a', titulo: 'Um título bem longo demais' }]),
    ).toMatchObject({ interactive: { type: 'button' } });
    expect(() => montar.botoes('55', 'x', [])).toThrow();
    expect(() =>
      montar.lista(
        '55',
        'x',
        'Ver',
        Array.from({ length: 11 }, (_, i) => ({ id: `${i}`, titulo: 't' })),
      ),
    ).toThrow();
    expect(montar.modelo('55', 'confirmacao_pedido', 'pt_BR', ['Maria'])).toMatchObject({
      template: {
        name: 'confirmacao_pedido',
        language: { code: 'pt_BR' },
        components: [{ type: 'body' }],
      },
    });
    expect(montar.lida('w1')).toEqual({
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: 'w1',
    });
  });
  it('cliente: POST em /{numero}/messages com Bearer e devolve o id; erro HTTP lança', async () => {
    const vistas: { url: string; auth: string | null; corpo: string }[] = [];
    const ok = (async (url: string, init: RequestInit) => {
      vistas.push({
        url,
        auth: new Headers(init.headers).get('authorization'),
        corpo: String(init.body),
      });
      return new Response(JSON.stringify({ messages: [{ id: 'out1' }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const c = clienteWhatsapp({ token: 't', idNumero: 'N1', fetchImpl: ok });
    expect(await c.enviar(montar.texto('55', 'oi'))).toBe('out1');
    expect(vistas[0]).toMatchObject({ auth: 'Bearer t' });
    expect(vistas[0]!.url).toContain('/N1/messages');
    const ruim = (async () => new Response('{}', { status: 400 })) as unknown as typeof fetch;
    await expect(
      clienteWhatsapp({ token: 't', idNumero: 'N1', fetchImpl: ruim }).enviar(
        montar.texto('55', 'oi'),
      ),
    ).rejects.toThrow('HTTP 400');
  });
});

describe('ingestão no sistema (rota simulada com assinatura)', () => {
  let m: Mundo;
  let conta: string;
  beforeEach(async () => {
    m = await criarMundo({ SOCIAL_MODO: 'simulado', WHATSAPP_APP_SECRET: SEGREDO });
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'social',
        acao: 'conta',
        plataforma: 'whatsapp',
        nome: 'Zap fictício',
      }),
    );
    conta = (await m.json<{ contas: { id: string }[] }>('GET', '/api/social/contas')).corpo
      .contas[0]!.id;
  });
  afterEach(async () => m.fechar());
  const enviar = async (corpo: unknown, assinar = true, usuario = 'dona') => {
    const bruto = JSON.stringify(corpo);
    const sig = assinar
      ? { 'x-hub-signature-256': 'sha256=' + (await assinaturaEsperada(bruto, SEGREDO)) }
      : {};
    const r = await m.req(
      'POST',
      `/api/social/simulador/webhook-whatsapp?conta_id=${conta}`,
      usuario,
      corpo,
      sig,
    );
    return { status: r.status, corpo: (await r.json()) as Record<string, number | boolean> };
  };
  it('assinatura inválida é recusada; válida grava na caixa, abre a janela e não duplica a reentrega', async () => {
    const evento = notificacao({
      messages: [msg('w1', 'Quero brigadeiros', Math.floor(m.relogio.agora / 1000))],
    });
    expect((await enviar(evento, false)).status).toBe(403);
    const a = await enviar(evento);
    expect(a.status).toBe(200);
    expect(a.corpo).toMatchObject({ mensagens: 1 });
    expect((await enviar(evento)).corpo).toMatchObject({ mensagens: 0 }); // reentrega
    const busca = await m.json<{ mensagens_rede: { texto: string }[] }>(
      'GET',
      '/api/atendimento/central?q=brigadeiro',
    );
    expect(busca.corpo.mensagens_rede.some((i) => i.texto.includes('brigadeiros'))).toBe(true);
    const r = await m.json<{ conversas: { total: number; janela_aberta: number } }>(
      'GET',
      '/api/social/whatsapp/resumo',
    );
    expect(r.corpo.conversas).toMatchObject({ total: 1, janela_aberta: 1 });
  });
  it('“parar” revoga o consentimento; pedido de atendente passa para atendimento humano; status e custos entram no resumo', async () => {
    const t = Math.floor(m.relogio.agora / 1000);
    await enviar(
      notificacao({
        messages: [msg('w2', 'quero falar com um atendente', t), msg('w3', 'PARAR', t + 1)],
      }),
    );
    await enviar(
      notificacao({
        statuses: [
          {
            id: 'out9',
            status: 'sent',
            timestamp: t,
            pricing: { category: 'marketing', billable: true },
          },
          { id: 'out9', status: 'read', timestamp: t + 5 },
        ],
      }),
    );
    const cons = await m.db
      .prepare(`SELECT estado FROM whatsapp_consentimentos`)
      .all<{ estado: string }>();
    expect(cons.results.map((x) => x.estado)).toEqual(['revogado']);
    const r = await m.json<{
      conversas: { atendimento_humano: number };
      entrega: Record<string, number>;
      mensagens_cobraveis_30_dias: { categoria: string; quantidade: number }[];
    }>('GET', '/api/social/whatsapp/resumo');
    expect(r.corpo.conversas.atendimento_humano).toBe(1);
    expect(r.corpo.entrega).toMatchObject({ sent: 1, read: 1 });
    expect(r.corpo.mensagens_cobraveis_30_dias).toEqual([
      { categoria: 'marketing', quantidade: 1 },
    ]);
  });
  it('produção não acessa; modo desativado devolve 404', async () => {
    expect(
      (await enviar(notificacao({ messages: [msg('w9', 'oi')] }), true, 'dev-producao')).status,
    ).toBe(403);
    const x = await criarMundo({ WHATSAPP_APP_SECRET: SEGREDO });
    expect(
      (await x.req('POST', '/api/social/simulador/webhook-whatsapp?conta_id=a', 'dona', {})).status,
    ).toBe(404);
    await x.fechar();
  });
});
