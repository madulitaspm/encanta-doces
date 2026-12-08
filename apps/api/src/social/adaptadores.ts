import { clienteGraph, ErroMeta, type FormatoPublicacao, type MidiaGraph } from './meta-graph';

/**
 * Conectores das redes (M01–M03). Por decisão da proprietária, TODAS as integrações externas ficam
 * desativadas até autorização específica: o servidor só constrói o adaptador SIMULADO. O cliente REST
 * da Meta abaixo existe e é testado com `fetch` injetado, mas nada o instancia em produção.
 */
export type Plataforma = 'instagram' | 'facebook' | 'whatsapp';

export interface PedidoPublicacao {
  /** Id da publicação no Encanta: serve de chave de idempotência e de busca na reconciliação. */
  chave: string;
  plataforma: Plataforma;
  legenda: string;
  /** Mídia aprovada (identificada por hash); o adaptador real receberia uma URL assinada. */
  midiaSha256: string | null;
  /** Formato da publicação (padrão: imagem). */
  formato?: FormatoPublicacao | 'story';
  /** Mídias já resolvidas (URLs temporárias); se ausente, o adaptador resolve pelo hash. */
  midias?: MidiaGraph[];
  /** Todas as mídias aprovadas, em ordem (carrossel); o adaptador resolve cada hash. */
  midiasSha256?: readonly string[];
}

export type ResultadoPublicacao =
  | { status: 'publicada'; idExterno: string }
  | { status: 'rejeitada'; motivo: string }
  /** A chamada pode ter chegado à rede: NUNCA repetir; reconciliar ou pedir intervenção. */
  | { status: 'incerta'; motivo: string };

export interface MetricasColetadas {
  alcance: number | null;
  curtidas: number | null;
  comentarios: number | null;
  compartilhamentos: number | null;
}

export interface AdaptadorSocial {
  readonly modo: 'simulado' | 'api';
  publicar(pedido: PedidoPublicacao): Promise<ResultadoPublicacao>;
  /** Consulta read-only por chave de idempotência (reconciliação). `null` = a rede não confirma. */
  consultar(
    chave: string,
    referencia?: { legenda: string; plataforma: Plataforma },
  ): Promise<{ encontrada: boolean; idExterno: string | null } | null>;
  coletarMetricas(idExterno: string): Promise<MetricasColetadas | null>;
}

/** Comportamentos roteirizados do simulador (testes e demonstração local; dados fictícios). */
export type RoteiroSimulado = (
  p: PedidoPublicacao,
) => 'ok' | 'rejeitar' | 'incerta_publicada' | 'incerta_perdida';

export interface AdaptadorSimulado extends AdaptadorSocial {
  readonly chamadas: PedidoPublicacao[];
}

export function adaptadorSimulado(roteiro: RoteiroSimulado = () => 'ok'): AdaptadorSimulado {
  const chamadas: PedidoPublicacao[] = [];
  const publicadas = new Map<string, string>();
  return {
    modo: 'simulado',
    chamadas,
    async publicar(p) {
      chamadas.push(p);
      const r = roteiro(p);
      if (r === 'rejeitar') return { status: 'rejeitada', motivo: 'Recusada pelo simulador.' };
      if (r === 'incerta_perdida')
        return { status: 'incerta', motivo: 'Tempo esgotado (simulado).' };
      const id = `sim-${p.chave.slice(0, 12)}`;
      publicadas.set(p.chave, id);
      if (r === 'incerta_publicada')
        return { status: 'incerta', motivo: 'Tempo esgotado (simulado).' };
      return { status: 'publicada', idExterno: id };
    },
    async consultar(chave) {
      const id = publicadas.get(chave);
      return { encontrada: id !== undefined, idExterno: id ?? null };
    },
    async coletarMetricas() {
      // Valores FICTÍCIOS, sempre gravados com origem 'simulado' (excluídos de qualquer total).
      return { alcance: 100, curtidas: 10, comentarios: 2, compartilhamentos: null };
    },
  };
}

/**
 * Adaptador da Graph API (Instagram e Facebook) sobre `meta-graph.ts` (contratos do meta-tools, MIT).
 * Regras de segurança: erro DEFINITIVO antes da chamada final = rejeitada (nada foi criado); a
 * chamada final (media_publish / feed / photos / video_reels / stories) com 5xx, tempo esgotado ou
 * resposta ilegível = INCERTA (nunca repetir). Exercitado só com `fetch` falso.
 */
export { VERSAO_GRAPH } from './meta-graph';
export interface ConfigGraph {
  token: string;
  /** Instagram: id da conta profissional; Facebook: id da página; WhatsApp: id do número. */
  idConta: string;
  fetchImpl: typeof fetch;
  base?: string;
  appSecret?: string;
  /** Resolve a mídia APROVADA (por hash) em URL temporária assinada (R2); `null` = indisponível. */
  resolverMidia?: (sha256: string) => Promise<MidiaGraph | null>;
  esperar?: (ms: number) => Promise<void>;
}

export function adaptadorGraph(plataforma: Plataforma, cfg: ConfigGraph): AdaptadorSocial {
  const g = clienteGraph({
    token: cfg.token,
    fetchImpl: cfg.fetchImpl,
    ...(cfg.base ? { base: cfg.base } : {}),
    ...(cfg.appSecret ? { appSecret: cfg.appSecret } : {}),
    ...(cfg.esperar ? { esperar: cfg.esperar } : {}),
  });
  return {
    modo: 'api',
    async publicar(p) {
      if (plataforma === 'whatsapp')
        return { status: 'rejeitada', motivo: 'WhatsApp não publica: só conversa.' };
      try {
        const midias: MidiaGraph[] = p.midias ?? [];
        if (!midias.length && cfg.resolverMidia)
          for (const h of p.midiasSha256?.length
            ? p.midiasSha256
            : p.midiaSha256
              ? [p.midiaSha256]
              : []) {
            const m = await cfg.resolverMidia(h);
            if (!m)
              return {
                status: 'rejeitada',
                motivo: 'Mídia aprovada indisponível para publicação.',
              };
            midias.push(m);
          }
        const formato: FormatoPublicacao =
          p.formato === 'story'
            ? midias[0]?.tipo === 'video'
              ? 'story_video'
              : 'story_imagem'
            : (p.formato ?? 'imagem');
        if (plataforma === 'instagram' && !midias.length)
          return { status: 'rejeitada', motivo: 'Instagram exige mídia aprovada.' };
        const r =
          plataforma === 'instagram'
            ? await g.publicarInstagram(cfg.idConta, formato, p.legenda, midias)
            : await g.publicarPagina(cfg.idConta, formato, p.legenda, midias);
        return { status: 'publicada', idExterno: r.id };
      } catch (e) {
        if (e instanceof ErroMeta && e.classe === 'definitiva')
          return { status: 'rejeitada', motivo: e.message };
        // Falha transitória, rede ou resposta ilegível: pode ter sido executada.
        return { status: 'incerta', motivo: e instanceof Error ? e.message : 'Falha de rede.' };
      }
    },
    async consultar(_chave, ref) {
      if (!ref || plataforma === 'whatsapp') return null;
      try {
        const alvo = ref.legenda.trim();
        const achado = (await g.recentes(cfg.idConta, plataforma)).find(
          (m) => m.texto.trim() === alvo,
        );
        return achado ? { encontrada: true, idExterno: achado.id } : null;
      } catch {
        return null;
      }
    },
    async coletarMetricas(idExterno) {
      if (plataforma === 'whatsapp') return null;
      try {
        return plataforma === 'instagram'
          ? await g.insightsInstagram(idExterno)
          : await g.contagensFacebook(idExterno);
      } catch {
        return null;
      }
    },
  };
}

/** Único ponto de construção: modo `simulado` apenas. `real` é recusado por validação de configuração. */
export function criarAdaptador(modo: 'desativado' | 'simulado'): AdaptadorSocial | null {
  return modo === 'simulado' ? adaptadorSimulado() : null;
}
