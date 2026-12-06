import { describe, expect, it } from 'vitest';
import { adaptadorGraph } from '../src/social/adaptadores';
import { clienteGraph } from '../src/social/meta-graph';

type Chamada = {
  metodo: string;
  caminho: string;
  corpo: Record<string, unknown> | null;
  auth: string | null;
};
function falso(
  respostas: Record<string, unknown | ((n: number) => unknown)>,
  falhas: Record<string, number> = {},
) {
  const chamadas: Chamada[] = [];
  const contagem: Record<string, number> = {};
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    const metodo = init?.method ?? 'GET';
    const chave = `${metodo} ${u.pathname.replace(/^\/v[\d.]+/, '')}`;
    contagem[chave] = (contagem[chave] ?? 0) + 1;
    chamadas.push({
      metodo,
      caminho: chave.split(' ')[1]!,
      corpo: init?.body ? JSON.parse(String(init.body)) : Object.fromEntries(u.searchParams),
      auth: new Headers(init?.headers).get('authorization'),
    });
    if (falhas[chave])
      return new Response(JSON.stringify({ error: { code: 100, message: 'x' } }), {
        status: falhas[chave]!,
      });
    const r = respostas[chave];
    const v = typeof r === 'function' ? (r as (n: number) => unknown)(contagem[chave]!) : r;
    return new Response(JSON.stringify(v ?? {}), { status: 200 });
  }) as unknown as typeof fetch;
  return { fetchImpl, chamadas };
}
const base = { token: 'tok-ficticio', idConta: 'IG1', esperar: async () => {} };
const img = { url: 'https://midia.exemplo/a.jpg', tipo: 'imagem' as const };
const vid = { url: 'https://midia.exemplo/v.mp4', tipo: 'video' as const };
const pedido = (extra = {}) => ({
  chave: 'pub-1',
  plataforma: 'instagram' as const,
  legenda: 'Bolo de cenoura',
  midiaSha256: 'h',
  ...extra,
});

describe('Graph API (contratos do meta-tools, fetch falso)', () => {
  it('Instagram imagem: contêiner e media_publish, com Bearer e sem anúncios', async () => {
    const f = falso({ 'POST /IG1/media': { id: 'C1' }, 'POST /IG1/media_publish': { id: 'M1' } });
    const a = adaptadorGraph('instagram', { ...base, fetchImpl: f.fetchImpl });
    expect(await a.publicar(pedido({ midias: [img] }))).toEqual({
      status: 'publicada',
      idExterno: 'M1',
    });
    expect(f.chamadas.map((c) => c.caminho)).toEqual(['/IG1/media', '/IG1/media_publish']);
    expect(f.chamadas[0]!.corpo).toMatchObject({ image_url: img.url, caption: 'Bolo de cenoura' });
    expect(f.chamadas[1]!.corpo).toEqual({ creation_id: 'C1' });
    expect(f.chamadas.every((c) => c.auth === 'Bearer tok-ficticio')).toBe(true);
  });
  it('Reels e story em vídeo esperam o contêiner FINISHED antes de publicar', async () => {
    const f = falso({
      'POST /IG1/media': { id: 'C2' },
      'GET /C2': (n: number) => ({ status_code: n < 3 ? 'IN_PROGRESS' : 'FINISHED' }),
      'POST /IG1/media_publish': { id: 'R1' },
    });
    const a = adaptadorGraph('instagram', { ...base, fetchImpl: f.fetchImpl });
    expect((await a.publicar(pedido({ formato: 'reels', midias: [vid] }))).status).toBe(
      'publicada',
    );
    expect(f.chamadas[0]!.corpo).toMatchObject({
      media_type: 'REELS',
      video_url: vid.url,
      share_to_feed: true,
    });
    expect(f.chamadas.filter((c) => c.caminho === '/C2')).toHaveLength(3);
    const f2 = falso({ 'POST /IG1/media': { id: 'S1' }, 'POST /IG1/media_publish': { id: 'S9' } });
    const a2 = adaptadorGraph('instagram', { ...base, fetchImpl: f2.fetchImpl });
    expect((await a2.publicar(pedido({ formato: 'story_imagem', midias: [img] }))).status).toBe(
      'publicada',
    );
    expect(f2.chamadas[0]!.corpo).toEqual({ media_type: 'STORIES', image_url: img.url });
  });
  it('vídeo que termina em ERROR não chega a publicar (rejeitada)', async () => {
    const f = falso({ 'POST /IG1/media': { id: 'C3' }, 'GET /C3': { status_code: 'ERROR' } });
    const a = adaptadorGraph('instagram', { ...base, fetchImpl: f.fetchImpl });
    const r = await a.publicar(pedido({ formato: 'reels', midias: [vid] }));
    expect(r.status).toBe('rejeitada');
    expect(f.chamadas.some((c) => c.caminho.endsWith('media_publish'))).toBe(false);
  });
  it('carrossel: filhos, contêiner CAROUSEL e publicação; exige 2 a 10 mídias', async () => {
    const f = falso({
      'POST /IG1/media': (n: number) => ({ id: n <= 2 ? `F${n}` : 'CAR' }),
      'POST /IG1/media_publish': { id: 'M2' },
    });
    const a = adaptadorGraph('instagram', { ...base, fetchImpl: f.fetchImpl });
    expect((await a.publicar(pedido({ formato: 'carrossel', midias: [img, img] }))).status).toBe(
      'publicada',
    );
    expect(f.chamadas[0]!.corpo).toMatchObject({ is_carousel_item: 'true' });
    expect(f.chamadas[2]!.corpo).toMatchObject({ media_type: 'CAROUSEL', children: 'F1,F2' });
    expect((await a.publicar(pedido({ formato: 'carrossel', midias: [img] }))).status).toBe(
      'rejeitada',
    );
  });
  it('Facebook: texto no feed, foto, Reels e story', async () => {
    const f = falso({
      'POST /PG/feed': { id: 'P1' },
      'POST /PG/photos': { id: 'P2' },
      'POST /PG/video_reels': { id: 'P3' },
      'POST /PG/stories': { id: 'P4' },
    });
    const a = adaptadorGraph('facebook', { ...base, idConta: 'PG', fetchImpl: f.fetchImpl });
    const p = { chave: 'k', plataforma: 'facebook' as const, legenda: 'Olá', midiaSha256: null };
    expect(await a.publicar(p)).toEqual({ status: 'publicada', idExterno: 'P1' });
    expect((await a.publicar({ ...p, midias: [img] })).status).toBe('publicada');
    expect((await a.publicar({ ...p, formato: 'reels', midias: [vid] })).status).toBe('publicada');
    expect((await a.publicar({ ...p, formato: 'story_imagem', midias: [img] })).status).toBe(
      'publicada',
    );
    expect(f.chamadas.map((c) => c.caminho)).toEqual([
      '/PG/feed',
      '/PG/photos',
      '/PG/video_reels',
      '/PG/stories',
    ]);
  });
  it('falhas: 4xx = rejeitada; 5xx, rede ou resposta ilegível na publicação = incerta (nunca repete)', async () => {
    const f = falso({ 'POST /IG1/media': { id: 'C1' } }, { 'POST /IG1/media_publish': 500 });
    const a = adaptadorGraph('instagram', { ...base, fetchImpl: f.fetchImpl });
    expect((await a.publicar(pedido({ midias: [img] }))).status).toBe('incerta');
    expect(f.chamadas.filter((c) => c.caminho.endsWith('media_publish'))).toHaveLength(1);
    const f2 = falso({}, { 'POST /IG1/media': 400 });
    expect(
      (
        await adaptadorGraph('instagram', { ...base, fetchImpl: f2.fetchImpl }).publicar(
          pedido({ midias: [img] }),
        )
      ).status,
    ).toBe('rejeitada');
    const rede = (async () => {
      throw new Error('queda');
    }) as unknown as typeof fetch;
    expect(
      (
        await adaptadorGraph('instagram', { ...base, fetchImpl: rede }).publicar(
          pedido({ midias: [img] }),
        )
      ).status,
    ).toBe('incerta');
    const lixo = falso({ 'POST /IG1/media': { id: 'C1' }, 'POST /IG1/media_publish': { foo: 1 } });
    expect(
      (
        await adaptadorGraph('instagram', { ...base, fetchImpl: lixo.fetchImpl }).publicar(
          pedido({ midias: [img] }),
        )
      ).status,
    ).toBe('incerta');
  });
  it('mídia aprovada vem do resolvedor (URL temporária); sem ela o Instagram recusa; WhatsApp nunca publica', async () => {
    const f = falso({ 'POST /IG1/media': { id: 'C1' }, 'POST /IG1/media_publish': { id: 'M1' } });
    const a = adaptadorGraph('instagram', {
      ...base,
      fetchImpl: f.fetchImpl,
      resolverMidia: async (h) => (h === 'h' ? img : null),
    });
    expect((await a.publicar(pedido())).status).toBe('publicada');
    expect((await a.publicar(pedido({ midiaSha256: 'outro' }))).status).toBe('rejeitada');
    expect(
      (await adaptadorGraph('whatsapp', { ...base, fetchImpl: f.fetchImpl }).publicar(pedido()))
        .status,
    ).toBe('rejeitada');
  });
  it('reconciliação pela legenda aprovada e métricas sem inventar valores', async () => {
    const f = falso({
      'GET /IG1/media': {
        data: [
          { id: 'X1', caption: 'outra' },
          { id: 'X2', caption: 'Bolo de cenoura' },
        ],
      },
      'GET /X2/insights': {
        data: [
          { name: 'reach', values: [{ value: 120 }] },
          { name: 'likes', values: [{ value: 9 }] },
        ],
      },
    });
    const a = adaptadorGraph('instagram', { ...base, fetchImpl: f.fetchImpl });
    expect(
      await a.consultar('pub-1', { legenda: 'Bolo de cenoura', plataforma: 'instagram' }),
    ).toEqual({ encontrada: true, idExterno: 'X2' });
    expect(
      await a.consultar('pub-1', { legenda: 'inexistente', plataforma: 'instagram' }),
    ).toBeNull();
    expect(await a.coletarMetricas('X2')).toEqual({
      alcance: 120,
      curtidas: 9,
      comentarios: null,
      compartilhamentos: null,
    });
  });
  it('appsecret_proof, contas, comentários e mensagem direta', async () => {
    const f = falso({
      'GET /me/accounts': {
        data: [{ id: 'PG', name: 'Pág', instagram_business_account: { id: 'IG1' } }],
      },
      'GET /X2/comments': { data: [{ id: 'c1', text: 'lindo' }] },
      'POST /IG1/messages': { recipient_id: 'u', message_id: 'm1' },
    });
    const c = clienteGraph({ token: 't', fetchImpl: f.fetchImpl, appSecret: 'segredo' });
    expect((await c.contas()).data[0]!.instagram_business_account?.id).toBe('IG1');
    expect(f.chamadas[0]!.corpo?.appsecret_proof).toMatch(/^[0-9a-f]{64}$/);
    expect((await c.comentarios('X2', 'instagram'))[0]!.id).toBe('c1');
    expect((await c.enviarMensagem('IG1', 'u', 'oi', 'instagram')).message_id).toBe('m1');
    expect(f.chamadas.at(-1)!.corpo).toEqual({ recipient: { id: 'u' }, message: { text: 'oi' } });
  });
});
