/**
 * Cliente da Graph API (Instagram e Facebook) — ADAPTADO de nonomnonom/meta-tools (MIT,
 * © 2025 Oliver Ames, © 2026 Nonomxyz), commit c6ab539d9d5f192f36489af3261e2fc2a6169066:
 *   src/services/api.ts (appsecret_proof, espera do contêiner), src/tools/instagram/publishing.ts
 *   (imagem, reels, story, carrossel), src/tools/instagram/insights.ts, media.ts,
 *   direct-messaging.ts, src/tools/pages/{posts,publishing,insights,messaging}.ts.
 * Do original só foram aproveitados os CONTRATOS (caminhos, parâmetros, campos) e a ordem das
 * chamadas. Reescrito para `fetch` nativo, Zod e Web Crypto (sem axios, sem MCP, sem anúncios pagos).
 * Aviso de licença: docs/LICENCAS_TERCEIROS.md.
 *
 * SEGURANÇA: nada instancia este cliente em produção (SOCIAL_MODO só aceita desativado|simulado).
 * Contratos e versão (`VERSAO_GRAPH`) NÃO foram confirmados na documentação oficial da Meta nesta
 * etapa (o domínio developers.facebook.com é bloqueado neste ambiente): confirmar antes de ativar.
 */
import { z } from 'zod';

export const VERSAO_GRAPH = 'v26.0'; // a mesma usada pelo meta-tools; confirmar na documentação.

export type FormatoPublicacao =
  | 'imagem'
  | 'video'
  | 'reels'
  | 'story_imagem'
  | 'story_video'
  | 'carrossel';
export interface MidiaGraph {
  url: string;
  tipo: 'imagem' | 'video';
}

const Id = z.object({ id: z.string().min(1) });
const Status = z.object({ id: z.string().optional(), status_code: z.string().optional() });
const ErroGraph = z.object({
  error: z.object({
    message: z.string().optional(),
    code: z.number().optional(),
    error_subcode: z.number().optional(),
    is_transient: z.boolean().optional(),
  }),
});
const Lista = <T extends z.ZodTypeAny>(item: T) =>
  z.object({ data: z.array(item), paging: z.unknown().optional() });

export const MIDIA_IG_CAMPOS =
  'id,media_type,media_product_type,permalink,caption,like_count,comments_count,timestamp';
const Midia = z.object({
  id: z.string(),
  caption: z.string().optional(),
  permalink: z.string().optional(),
  timestamp: z.string().optional(),
  like_count: z.number().optional(),
  comments_count: z.number().optional(),
});
const Insights = z.object({
  data: z.array(
    z.object({
      name: z.string(),
      values: z.array(z.object({ value: z.unknown() })).optional(),
      total_value: z.object({ value: z.unknown() }).optional(),
    }),
  ),
});

/** Falha classificada: `definitiva` = a Meta recusou (nada foi criado); `transitoria` = pode ter sido executada. */
export class ErroMeta extends Error {
  constructor(
    readonly classe: 'definitiva' | 'transitoria',
    readonly status: number,
    readonly codigo: number | null,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export interface ConfigCliente {
  token: string;
  fetchImpl: typeof fetch;
  base?: string;
  /** Se informado, cada chamada leva `appsecret_proof` (HMAC-SHA256 do token). */
  appSecret?: string;
  esperar?: (ms: number) => Promise<void>;
}

const hex = (b: ArrayBuffer) =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function appsecretProof(token: string, segredo: string): Promise<string> {
  const k = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(segredo),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(token)));
}

export function clienteGraph(cfg: ConfigCliente) {
  const base = cfg.base ?? `https://graph.facebook.com/${VERSAO_GRAPH}`;
  const esperar = cfg.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const chamar = async <T extends z.ZodTypeAny>(
    metodo: 'GET' | 'POST',
    caminho: string,
    params: Record<string, unknown>,
    esquema: T,
  ): Promise<z.infer<T>> => {
    const q = new URLSearchParams();
    if (cfg.appSecret) q.set('appsecret_proof', await appsecretProof(cfg.token, cfg.appSecret));
    let init: RequestInit = { method: metodo, headers: { authorization: `Bearer ${cfg.token}` } };
    if (metodo === 'GET') for (const [k, v] of Object.entries(params)) q.set(k, String(v));
    else
      init = {
        ...init,
        headers: { authorization: `Bearer ${cfg.token}`, 'content-type': 'application/json' },
        body: JSON.stringify(params),
      };
    let r: Response;
    try {
      r = await cfg.fetchImpl(`${base}${caminho}${q.size ? `?${q}` : ''}`, init);
    } catch {
      throw new ErroMeta('transitoria', 0, null, 'Falha de rede.');
    }
    if (!r.ok) {
      const e = ErroGraph.safeParse(await r.json().catch(() => null));
      const d = e.success ? e.data.error : undefined;
      const transitoria = r.status >= 500 || d?.is_transient === true;
      throw new ErroMeta(
        transitoria ? 'transitoria' : 'definitiva',
        r.status,
        d?.code ?? null,
        `HTTP ${r.status}${d?.code ? ` (código ${d.code})` : ''}`,
      );
    }
    const p = esquema.safeParse(await r.json().catch(() => null));
    if (!p.success) throw new ErroMeta('transitoria', r.status, null, 'Resposta inesperada.');
    return p.data;
  };
  const get = <T extends z.ZodTypeAny>(c: string, p: Record<string, unknown>, e: T) =>
    chamar('GET', c, p, e);
  const post = <T extends z.ZodTypeAny>(c: string, p: Record<string, unknown>, e: T) =>
    chamar('POST', c, p, e);

  /** Contêiner de vídeo: espera FINISHED (verifica antes de dormir, como no original). */
  const aguardarContainer = async (
    id: string,
    tentativas = 12,
    intervaloMs = 5000,
  ): Promise<string> => {
    let s = 'IN_PROGRESS';
    for (let i = 0; i < tentativas; i++) {
      s = (await get(`/${id}`, { fields: 'status_code' }, Status)).status_code ?? 'IN_PROGRESS';
      if (s !== 'IN_PROGRESS') return s;
      await esperar(intervaloMs);
    }
    return s;
  };

  return {
    get,
    post,
    aguardarContainer,
    /** Gerenciamento de contas: páginas e conta profissional do Instagram vinculada. */
    contas: () =>
      get(
        '/me/accounts',
        { fields: 'id,name,instagram_business_account{id,username}' },
        Lista(
          z.object({
            id: z.string(),
            name: z.string().optional(),
            instagram_business_account: z
              .object({ id: z.string(), username: z.string().optional() })
              .optional(),
          }),
        ),
      ),
    /** Instagram em duas etapas: contêiner → (espera, se vídeo) → media_publish. */
    async publicarInstagram(
      idConta: string,
      formato: FormatoPublicacao,
      legenda: string,
      midias: MidiaGraph[],
    ): Promise<{ id: string }> {
      const m0 = midias[0];
      if (!m0) throw new ErroMeta('definitiva', 0, null, 'Mídia obrigatória no Instagram.');
      let criar: Record<string, unknown>;
      let precisaEspera = false;
      if (formato === 'carrossel') {
        if (midias.length < 2 || midias.length > 10)
          throw new ErroMeta('definitiva', 0, null, 'Carrossel exige de 2 a 10 mídias.');
        const filhos: string[] = [];
        for (const m of midias) {
          const f = await post(
            `/${idConta}/media`,
            {
              is_carousel_item: 'true',
              ...(m.tipo === 'imagem'
                ? { image_url: m.url }
                : { media_type: 'VIDEO', video_url: m.url }),
            },
            Id,
          );
          if (m.tipo === 'video' && (await aguardarContainer(f.id)) !== 'FINISHED')
            throw new ErroMeta('definitiva', 0, null, 'Vídeo do carrossel não ficou pronto.');
          filhos.push(f.id);
        }
        criar = { media_type: 'CAROUSEL', children: filhos.join(','), caption: legenda };
      } else if (formato === 'story_imagem' || formato === 'story_video') {
        criar = {
          media_type: 'STORIES',
          ...(formato === 'story_imagem' ? { image_url: m0.url } : { video_url: m0.url }),
        };
        precisaEspera = formato === 'story_video';
      } else if (formato === 'reels' || formato === 'video') {
        criar = { media_type: 'REELS', video_url: m0.url, caption: legenda, share_to_feed: true };
        precisaEspera = true;
      } else criar = { image_url: m0.url, caption: legenda };
      const c = await post(`/${idConta}/media`, criar, Id);
      if (precisaEspera) {
        const s = await aguardarContainer(c.id);
        if (s !== 'FINISHED')
          throw new ErroMeta('definitiva', 0, null, `Processamento da mídia: ${s}.`);
      }
      return post(`/${idConta}/media_publish`, { creation_id: c.id }, Id);
    },
    /** Facebook: texto (feed), foto, Reels e story. */
    publicarPagina(
      idPagina: string,
      formato: FormatoPublicacao,
      legenda: string,
      midias: MidiaGraph[],
    ): Promise<{ id: string }> {
      const m0 = midias[0];
      if (formato === 'imagem' && m0)
        return post(`/${idPagina}/photos`, { url: m0.url, message: legenda }, Id);
      if ((formato === 'reels' || formato === 'video') && m0)
        return post(
          `/${idPagina}/video_reels`,
          { source: m0.url, video_state: 'PUBLISHED', description: legenda },
          Id,
        );
      if ((formato === 'story_imagem' || formato === 'story_video') && m0)
        return post(
          `/${idPagina}/stories`,
          formato === 'story_imagem' ? { photo_url: m0.url } : { video_url: m0.url },
          Id,
        );
      if (!m0) return post(`/${idPagina}/feed`, { message: legenda }, Id);
      throw new ErroMeta('definitiva', 0, null, 'Formato não suportado no Facebook.');
    },
    /** Confirmação de publicação: lê o objeto criado (somente leitura). */
    confirmar: (id: string) =>
      get(
        `/${id}`,
        { fields: 'id,permalink,timestamp' },
        z
          .object({
            id: z.string(),
            permalink: z.string().optional(),
            timestamp: z.string().optional(),
          })
          .passthrough(),
      ),
    /** Reconciliação: últimas mídias da conta/página; a comparação é feita pela legenda aprovada. */
    recentes: async (idConta: string, plataforma: 'instagram' | 'facebook') =>
      plataforma === 'instagram'
        ? (
            await get(`/${idConta}/media`, { fields: MIDIA_IG_CAMPOS, limit: 25 }, Lista(Midia))
          ).data.map((m) => ({ id: m.id, texto: m.caption ?? '' }))
        : (
            await get(
              `/${idConta}/posts`,
              { fields: 'id,message,created_time', limit: 25 },
              Lista(z.object({ id: z.string(), message: z.string().optional() })),
            )
          ).data.map((m) => ({ id: m.id, texto: m.message ?? '' })),
    /** Métricas de uma mídia do Instagram (alcance, curtidas, comentários, compartilhamentos). */
    async insightsInstagram(idMidia: string) {
      const r = await get(
        `/${idMidia}/insights`,
        { metric: 'reach,likes,comments,shares' },
        Insights,
      );
      const v = (n: string): number | null => {
        const it = r.data.find((x) => x.name === n);
        const val = it?.values?.[0]?.value ?? it?.total_value?.value;
        return typeof val === 'number' ? val : null;
      };
      return {
        alcance: v('reach'),
        curtidas: v('likes'),
        comentarios: v('comments'),
        compartilhamentos: v('shares'),
      };
    },
    /** Métricas de um post do Facebook, pelos campos de contagem (sem inventar alcance). */
    async contagensFacebook(idPost: string) {
      const r = await get(
        `/${idPost}`,
        { fields: 'reactions.summary(true),comments.summary(true),shares' },
        z
          .object({
            reactions: z.object({ summary: z.object({ total_count: z.number() }) }).optional(),
            comments: z.object({ summary: z.object({ total_count: z.number() }) }).optional(),
            shares: z.object({ count: z.number() }).optional(),
          })
          .passthrough(),
      );
      return {
        alcance: null,
        curtidas: r.reactions?.summary.total_count ?? null,
        comentarios: r.comments?.summary.total_count ?? null,
        compartilhamentos: r.shares?.count ?? 0,
      };
    },
    /** Comentários de uma mídia/post (somente leitura; responder exige aprovação na Central). */
    async comentarios(idObjeto: string, plataforma: 'instagram' | 'facebook') {
      const campos =
        plataforma === 'instagram' ? 'id,text,username,timestamp' : 'id,message,from,created_time';
      const r = await get(
        `/${idObjeto}/comments`,
        { fields: campos, limit: 50 },
        Lista(z.object({ id: z.string() }).passthrough()),
      );
      return r.data;
    },
    /** Mensagem direta (Instagram `/{ig}/messages`) ou da Página (`/{page}/messages`, janela de 24 h). */
    enviarMensagem: (
      idConta: string,
      destinatario: string,
      texto: string,
      plataforma: 'instagram' | 'facebook',
    ) =>
      post(
        `/${idConta}/messages`,
        {
          recipient: { id: destinatario },
          message: { text: texto },
          ...(plataforma === 'facebook' ? { messaging_type: 'RESPONSE' } : {}),
        },
        z.object({ recipient_id: z.string().optional(), message_id: z.string() }),
      ),
  };
}
export type ClienteGraph = ReturnType<typeof clienteGraph>;
