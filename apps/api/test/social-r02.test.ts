/** OAuth/expiração de tokens da Meta e envio simulado do WhatsApp (tarifas, janela, humano). FICTÍCIO. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { assinaturaEsperada } from '../src/social/whatsapp';
import {
  escoposFaltando,
  escoposProibidos,
  estadoDoToken,
  estenderToken,
  inspecionarToken,
  trocarCodigo,
  urlDeAutorizacao,
  ESCOPOS_ORGANICOS,
} from '../src/social/token-meta';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';

const DIA = 86_400_000;
const cfgBase = { appId: 'A1', appSecret: 'S1', redirectUri: 'https://app.exemplo/cb' };
const fakeFetch = (resp: Record<string, unknown>, vistas: string[] = []) =>
  (async (url: string) => {
    vistas.push(url);
    const chave = new URL(url).pathname.replace(/^\/v[\d.]+/, '');
    return new Response(JSON.stringify(resp[chave] ?? {}), { status: resp[chave] ? 200 : 400 });
  }) as unknown as typeof fetch;

describe('OAuth e expiração (token-meta)', () => {
  it('URL de autorização só com escopos orgânicos (sem anúncios) e state', () => {
    const u = new URL(urlDeAutorizacao(cfgBase, 'estado-1'));
    expect(u.searchParams.get('state')).toBe('estado-1');
    expect(u.searchParams.get('scope')!.split(',')).toEqual([...ESCOPOS_ORGANICOS]);
    expect(u.searchParams.get('scope')).not.toMatch(/ads_|business_management/);
  });
  it('troca de código, token longo e inspeção (fetch falso)', async () => {
    const vistas: string[] = [];
    const f = fakeFetch(
      {
        '/oauth/access_token': { access_token: 'tk', expires_in: 5000 },
        '/debug_token': {
          data: { is_valid: true, expires_at: 1_900_000_000, scopes: ['instagram_basic'] },
        },
      },
      vistas,
    );
    const c = { ...cfgBase, fetchImpl: f };
    expect((await trocarCodigo(c, 'cod')).access_token).toBe('tk');
    expect(vistas[0]).toContain('code=cod');
    await estenderToken(c, 'tk');
    expect(vistas[1]).toContain('grant_type=fb_exchange_token');
    expect(await inspecionarToken(c, 'tk', 'app|seg')).toEqual({
      valido: true,
      expiraEm: 1_900_000_000_000,
      escopos: ['instagram_basic'],
    });
    await expect(trocarCodigo({ ...cfgBase, fetchImpl: fakeFetch({}) }, 'x')).rejects.toThrow(
      'HTTP 400',
    );
  });
  it('estado do token e conferência de escopos', () => {
    const agora = 1_000_000_000_000;
    expect(estadoDoToken(null, agora, false)).toBe('desconhecido');
    expect(estadoDoToken(0, agora, true)).toBe('sem_expiracao');
    expect(estadoDoToken(agora - 1, agora, true)).toBe('expirado');
    expect(estadoDoToken(agora + 3 * DIA, agora, true)).toBe('expirando');
    expect(estadoDoToken(agora + 30 * DIA, agora, true)).toBe('valido');
    expect(escoposFaltando(['instagram_basic'], 'instagram')).toEqual([
      'instagram_content_publish',
    ]);
    expect(escoposProibidos(['ads_management', 'instagram_basic', 'business_management'])).toEqual([
      'ads_management',
      'business_management',
    ]);
  });
});

describe('integração: contas, tokens e WhatsApp simulado', () => {
  let m: Mundo;
  let conta: string;
  const SEG = 'segredo-ficticio';
  beforeEach(async () => {
    m = await criarMundo({ SOCIAL_MODO: 'simulado', WHATSAPP_APP_SECRET: SEG });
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
  const receber = async (texto: string, id: string) => {
    const corpo = {
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: 'N1' },
                messages: [
                  {
                    id,
                    from: '5511',
                    timestamp: String(Math.floor(m.relogio.agora / 1000)),
                    type: 'text',
                    text: { body: texto },
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    const sig = 'sha256=' + (await assinaturaEsperada(JSON.stringify(corpo), SEG));
    await m.req('POST', `/api/social/simulador/webhook-whatsapp?conta_id=${conta}`, 'dona', corpo, {
      'x-hub-signature-256': sig,
    });
  };
  const enviar = (tipo: string, usuario = 'dona') =>
    m.json<{ estado: string; explicacao: string | null }>(
      'POST',
      '/api/social/whatsapp/enviar',
      usuario,
      { conta_id: conta, contato: '5511', tipo, texto: 'Olá!' },
    );

  it('token: sem verificação = desconhecido; simulado de 3 dias = expirando e aparece em "a renovar"', async () => {
    const antes = await m.json<{ contas: { token: { estado: string } }[] }>(
      'GET',
      '/api/social/contas',
    );
    expect(antes.corpo.contas[0]!.token.estado).toBe('desconhecido');
    expect(
      (await m.json('POST', '/api/social/simulador/token', 'dona', { conta_id: conta, dias: 3 }))
        .status,
    ).toBe(201);
    const depois = await m.json<{ contas: { token: { estado: string } }[] }>(
      'GET',
      '/api/social/contas',
    );
    expect(depois.corpo.contas[0]!.token.estado).toBe('expirando');
    const painel = await m.json<{ tokens_a_renovar: { id: string }[] }>(
      'GET',
      '/api/social/painel',
    );
    expect(painel.corpo.tokens_a_renovar.map((t) => t.id)).toEqual([conta]);
  });
  it('texto livre só na janela; modelo tarifado bloqueado sem autorização; consentimento revogado bloqueia tudo', async () => {
    expect((await enviar('texto_livre')).corpo).toMatchObject({ estado: 'bloqueada' }); // nunca falou conosco
    await receber('Oi, quero um bolo', 'w1');
    expect((await enviar('texto_livre')).corpo.estado).toBe('simulada');
    const modelo = await enviar('modelo');
    expect(modelo.corpo.estado).toBe('bloqueada');
    expect(modelo.corpo.explicacao).toMatch(/tarifada|autorização/);
    await receber('PARAR', 'w2');
    expect((await enviar('texto_livre')).corpo.explicacao).toMatch(/parar de receber/);
  });
  it('modelo liberado só com WHATSAPP_TARIFADAS_AUTORIZADAS=1 (e ainda dentro das regras)', async () => {
    const x = await criarMundo({ SOCIAL_MODO: 'simulado', WHATSAPP_TARIFADAS_AUTORIZADAS: '1' });
    await aprovarGrupo(
      x,
      await enviarEProcessar(x, {
        tipo: 'social',
        acao: 'conta',
        plataforma: 'whatsapp',
        nome: 'Zap',
      }),
    );
    const c = (await x.json<{ contas: { id: string }[] }>('GET', '/api/social/contas')).corpo
      .contas[0]!.id;
    // sem consentimento nem janela: ainda bloqueado
    const r = await x.json<{ estado: string }>('POST', '/api/social/whatsapp/enviar', 'dona', {
      conta_id: c,
      contato: 'novo',
      tipo: 'modelo',
      texto: 'oi',
    });
    expect(r.corpo.estado).toBe('bloqueada');
    await x.fechar();
  });
  it('atendimento humano: assume, histórico mostra recebidas e enviadas; produção não acessa', async () => {
    await receber('quero falar com um atendente', 'w3');
    expect((await enviar('texto_livre')).corpo.estado).toBe('simulada'); // a pessoa responde
    expect(
      (
        await m.json('POST', '/api/social/whatsapp/atendimento', 'dona', {
          contato: '5511',
          atendimento: 'assistente',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await m.json('POST', '/api/social/whatsapp/atendimento', 'dona', {
          contato: 'inexistente',
          atendimento: 'humano',
        })
      ).status,
    ).toBe(404);
    const h = await m.json<{
      situacao: { atendimento: string; janela_aberta: boolean };
      mensagens: { sentido: string }[];
    }>('GET', '/api/social/whatsapp/conversa?contato=5511');
    expect(h.corpo.situacao).toMatchObject({ atendimento: 'assistente', janela_aberta: true });
    expect(h.corpo.mensagens.map((x) => x.sentido)).toEqual(['recebida', 'enviada']);
    expect((await enviar('texto_livre', 'dev-producao')).status).toBe(403);
  });
});
