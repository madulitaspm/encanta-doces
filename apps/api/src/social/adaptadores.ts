import { z } from 'zod';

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
  consultar(chave: string): Promise<{ encontrada: boolean; idExterno: string | null } | null>;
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
 * Cliente REST oficial (Graph API da Meta) com `fetch` nativo e validação Zod. CONFIRMAR a versão e os
 * campos na documentação oficial antes de qualquer ativação; hoje é exercitado só com `fetch` falso.
 */
export const VERSAO_GRAPH = 'v21.0';
const RespostaId = z.object({ id: z.string().min(1) });

export interface ConfigGraph {
  token: string;
  /** Instagram: id da conta profissional; Facebook: id da página; WhatsApp: id do número. */
  idConta: string;
  fetchImpl: typeof fetch;
  base?: string;
  /** Mídia pública já aprovada (obrigatória no Instagram). */
  urlMidia?: string;
}

export function adaptadorGraph(plataforma: Plataforma, cfg: ConfigGraph): AdaptadorSocial {
  const base = cfg.base ?? `https://graph.facebook.com/${VERSAO_GRAPH}`;
  const chamar = async (caminho: string, corpo: Record<string, string>) => {
    const r = await cfg.fetchImpl(`${base}/${caminho}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${cfg.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
    });
    if (!r.ok) return { ok: false as const, status: r.status };
    return { ok: true as const, dados: RespostaId.safeParse(await r.json()) };
  };
  return {
    modo: 'api',
    async publicar(p) {
      try {
        if (plataforma === 'whatsapp')
          return { status: 'rejeitada', motivo: 'WhatsApp não publica: só conversa.' };
        let r;
        if (plataforma === 'facebook') {
          r = await chamar(`${cfg.idConta}/feed`, { message: p.legenda });
        } else {
          if (!cfg.urlMidia) return { status: 'rejeitada', motivo: 'Instagram exige mídia.' };
          const m = await chamar(`${cfg.idConta}/media`, {
            image_url: cfg.urlMidia,
            caption: p.legenda,
          });
          if (!m.ok)
            return m.status >= 500
              ? { status: 'incerta', motivo: `HTTP ${m.status}` }
              : { status: 'rejeitada', motivo: `HTTP ${m.status}` };
          if (!m.dados.success) return { status: 'incerta', motivo: 'Resposta inesperada.' };
          r = await chamar(`${cfg.idConta}/media_publish`, { creation_id: m.dados.data.id });
        }
        if (!r.ok)
          return r.status >= 500 || r.status === 429
            ? { status: 'incerta', motivo: `HTTP ${r.status}` }
            : { status: 'rejeitada', motivo: `HTTP ${r.status}` };
        return r.dados.success
          ? { status: 'publicada', idExterno: r.dados.data.id }
          : { status: 'incerta', motivo: 'Resposta inesperada.' };
      } catch {
        // Falha de rede depois do envio: não se sabe se a rede recebeu.
        return { status: 'incerta', motivo: 'Falha de rede.' };
      }
    },
    async consultar() {
      return null; // a Graph API não indexa por chave nossa: reconciliação vira intervenção humana
    },
    async coletarMetricas() {
      return null;
    },
  };
}

/** Único ponto de construção: modo `simulado` apenas. `real` é recusado por validação de configuração. */
export function criarAdaptador(modo: 'desativado' | 'simulado'): AdaptadorSocial | null {
  return modo === 'simulado' ? adaptadorSimulado() : null;
}
