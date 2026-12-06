/**
 * WhatsApp Business (API oficial) — ADAPTADO de great-detail/WhatsApp-JS-SDK (MIT, © 2025 Great
 * Detail Ltd), commit 240843d66159915ba22cb0e503125b3fa577ae22:
 *   src/Webhook/index.ts   → verificação do registro (hub.*) e da assinatura HMAC-SHA256 (Web Crypto);
 *   src/Message/index.ts   → endpoint e corpo de `/{phone_number_id}/messages` (+ status "read");
 *   src/Media/index.ts     → endpoint de mídia; src/Template/index.ts → corpo de mensagem de modelo;
 *   src/types/{Message,Webhook,Templates} → forma das mensagens, statuses, preço e conversa.
 * Do SDK aproveitamos contratos e lógica; NÃO instalamos o pacote (usa `ky`; aqui só `fetch` e Zod).
 * Melhoria nossa: comparação de assinatura em tempo constante. Licença: docs/LICENCAS_TERCEIROS.md.
 *
 * Nada aqui se conecta sozinho: o cliente real só é exercitado com `fetch` falso; a ativação exige
 * autorização específica (segredo do app, token e número). Contratos NÃO foram confirmados na
 * documentação oficial da Meta nesta etapa (rede bloqueada neste ambiente).
 */
import { z } from 'zod';

export const VERSAO_WHATSAPP = 'v26.0';
const JANELA_MS = 24 * 60 * 60 * 1000;

// ---------- Webhook: registro e assinatura ----------
export type ResultadoRegistro = { ok: true; desafio: string } | { ok: false; motivo: string };

/** GET de registro: `hub.mode=subscribe`, `hub.challenge` e `hub.verify_token` igual ao configurado. */
export function verificarRegistro(
  query: Record<string, string | undefined>,
  tokenEsperado: string,
): ResultadoRegistro {
  if (query['hub.mode'] !== 'subscribe') return { ok: false, motivo: 'hub.mode' };
  const desafio = query['hub.challenge'];
  if (!desafio) return { ok: false, motivo: 'hub.challenge' };
  const token = query['hub.verify_token'];
  if (!token || !iguais(token, tokenEsperado)) return { ok: false, motivo: 'hub.verify_token' };
  return { ok: true, desafio };
}

const textoParaBytes = (s: string) => new TextEncoder().encode(s);
const hex = (b: ArrayBuffer) =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** Comparação em tempo constante (o SDK usa `===`). */
function iguais(a: string, b: string): boolean {
  const x = textoParaBytes(a);
  const y = textoParaBytes(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

export async function assinaturaEsperada(corpoBruto: string, segredoApp: string): Promise<string> {
  const chave = await crypto.subtle.importKey(
    'raw',
    textoParaBytes(segredoApp),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return hex(await crypto.subtle.sign('HMAC', chave, textoParaBytes(corpoBruto)));
}

/** `x-hub-signature-256: sha256=<hex>` sobre o CORPO BRUTO. Sem cabeçalho, sem corpo ou sem segredo = recusa. */
export async function verificarAssinatura(
  corpoBruto: string | undefined,
  cabecalho: string | undefined,
  segredoApp: string | undefined,
): Promise<boolean> {
  if (!corpoBruto || !cabecalho || !segredoApp) return false;
  const recebida = cabecalho.replace(/^sha256=/, '');
  return iguais(recebida, await assinaturaEsperada(corpoBruto, segredoApp));
}

// ---------- Webhook: eventos ----------
const Mensagem = z
  .object({
    id: z.string().min(1).max(200),
    from: z.string().min(1).max(200).optional(),
    timestamp: z.string(),
    type: z.string(),
    text: z.object({ body: z.string() }).optional(),
    image: z.object({ id: z.string().optional(), caption: z.string().optional() }).optional(),
    document: z
      .object({
        id: z.string().optional(),
        caption: z.string().optional(),
        filename: z.string().optional(),
      })
      .optional(),
    interactive: z
      .object({
        type: z.string(),
        button_reply: z.object({ id: z.string(), title: z.string() }).optional(),
        list_reply: z.object({ id: z.string(), title: z.string() }).optional(),
      })
      .optional(),
    button: z.object({ text: z.string() }).optional(),
  })
  .passthrough();
const Status = z
  .object({
    id: z.string().min(1).max(200),
    status: z.enum(['sent', 'delivered', 'read', 'failed']),
    timestamp: z.union([z.number(), z.string()]),
    pricing: z
      .object({ category: z.string().optional(), billable: z.boolean().optional() })
      .passthrough()
      .optional(),
  })
  .passthrough();
export const NotificacaoWhatsapp = z.object({
  object: z.string().optional(),
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          field: z.string(),
          value: z
            .object({
              metadata: z.object({ phone_number_id: z.string() }).passthrough().optional(),
              contacts: z
                .array(
                  z
                    .object({
                      wa_id: z.string().optional(),
                      profile: z.object({ name: z.string() }).partial().optional(),
                    })
                    .passthrough(),
                )
                .optional(),
              messages: z.array(Mensagem).optional(),
              statuses: z.array(Status).optional(),
            })
            .passthrough(),
        }),
      ),
    }),
  ),
});

export interface MensagemRecebida {
  idExterno: string;
  de: string;
  nome: string | null;
  tipo: string;
  /** Texto legível: corpo, legenda ou título da resposta interativa; `null` se o tipo não tem texto. */
  texto: string | null;
  recebidaEm: number;
}
export interface StatusRecebido {
  mensagemExterna: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  ocorridoEm: number;
  categoria: string | null;
  cobravel: boolean | null;
}
export interface EventosWhatsapp {
  idNumero: string | null;
  mensagens: MensagemRecebida[];
  statuses: StatusRecebido[];
}

export function extrairEventos(bruto: unknown): EventosWhatsapp | null {
  const n = NotificacaoWhatsapp.safeParse(bruto);
  if (!n.success) return null;
  const r: EventosWhatsapp = { idNumero: null, mensagens: [], statuses: [] };
  for (const e of n.data.entry)
    for (const c of e.changes) {
      if (c.field !== 'messages') continue;
      r.idNumero ??= c.value.metadata?.phone_number_id ?? null;
      const nomes = new Map(
        (c.value.contacts ?? []).map((x) => [x.wa_id ?? '', x.profile?.name ?? null] as const),
      );
      for (const m of c.value.messages ?? []) {
        const texto =
          m.text?.body ??
          m.image?.caption ??
          m.document?.caption ??
          m.interactive?.button_reply?.title ??
          m.interactive?.list_reply?.title ??
          m.button?.text ??
          null;
        r.mensagens.push({
          idExterno: m.id,
          de: m.from ?? '',
          nome: nomes.get(m.from ?? '') ?? null,
          tipo: m.type,
          texto,
          recebidaEm: Number(m.timestamp) * 1000,
        });
      }
      for (const s of c.value.statuses ?? [])
        r.statuses.push({
          mensagemExterna: s.id,
          status: s.status,
          ocorridoEm: Number(s.timestamp) * 1000,
          categoria: s.pricing?.category ?? null,
          cobravel: s.pricing?.billable ?? null,
        });
    }
  return r;
}

// ---------- Janela, consentimento e decisão de envio ----------
export const janelaAberta = (ultimaDoClienteEm: number | null, agora: number): boolean =>
  ultimaDoClienteEm !== null && agora - ultimaDoClienteEm < JANELA_MS && agora >= ultimaDoClienteEm;

export type TipoEnvio = 'texto_livre' | 'modelo';
export interface SituacaoContato {
  ultimaDoClienteEm: number | null;
  consentimento: 'concedido' | 'revogado' | 'desconhecido';
  atendimento: 'assistente' | 'humano';
}
export type DecisaoEnvio = { permitido: true } | { permitido: false; motivo: string };

/**
 * Regras do WhatsApp Business: texto livre só DENTRO da janela de 24 h aberta pelo cliente; fora dela,
 * só modelo aprovado e só com consentimento concedido. Consentimento revogado bloqueia tudo. Com
 * atendimento humano ativo, o assistente não responde.
 */
export function decidirEnvio(
  s: SituacaoContato,
  tipo: TipoEnvio,
  agora: number,
  origem: 'assistente' | 'humano' = 'assistente',
): DecisaoEnvio {
  if (s.consentimento === 'revogado')
    return { permitido: false, motivo: 'O cliente pediu para parar de receber mensagens.' };
  if (s.atendimento === 'humano' && origem === 'assistente')
    return { permitido: false, motivo: 'Conversa em atendimento humano.' };
  if (tipo === 'texto_livre')
    return janelaAberta(s.ultimaDoClienteEm, agora)
      ? { permitido: true }
      : { permitido: false, motivo: 'Fora da janela de 24 h: só modelo aprovado.' };
  return s.consentimento === 'concedido' || janelaAberta(s.ultimaDoClienteEm, agora)
    ? { permitido: true }
    : { permitido: false, motivo: 'Sem consentimento para mensagem iniciada pela empresa.' };
}

export const TARIFADAS_BLOQUEADAS =
  'Mensagem por modelo pode ser tarifada: bloqueada até autorização expressa (confira as tarifas vigentes na documentação oficial).';

/** Palavras que o cliente usa para sair ou pedir uma pessoa (reconhecidas sem IA). */
export const PEDIDO_PARAR =
  /^\s*(parar|sair|stop|cancelar mensagens|n[aã]o quero (mais )?receber)\s*[.!]?\s*$/i;
export const PEDIDO_HUMANO = /\b(atendente|humano|falar com (uma )?pessoa)\b/i;

// ---------- Montagem das mensagens (contratos do SDK) ----------
export type CorpoMensagem = Record<string, unknown>;
const base = (para: string): CorpoMensagem => ({
  messaging_product: 'whatsapp',
  recipient_type: 'individual',
  to: para,
});
const Texto = z.string().min(1);

export const montar = {
  texto: (para: string, corpo: string): CorpoMensagem => ({
    ...base(para),
    type: 'text',
    text: { body: Texto.max(4096).parse(corpo), preview_url: false },
  }),
  /** Imagem ou documento por `link` (URL temporária assinada) ou `id` de mídia já enviada. */
  midia: (
    para: string,
    tipo: 'image' | 'document',
    origem: { link: string } | { id: string },
    legenda?: string,
    nomeArquivo?: string,
  ): CorpoMensagem => ({
    ...base(para),
    type: tipo,
    [tipo]: {
      ...origem,
      ...(legenda ? { caption: legenda.slice(0, 1024) } : {}),
      ...(tipo === 'document' && nomeArquivo ? { filename: nomeArquivo } : {}),
    },
  }),
  /** Até 3 botões de resposta (título ≤ 20 caracteres). */
  botoes: (
    para: string,
    corpo: string,
    botoes: { id: string; titulo: string }[],
  ): CorpoMensagem => {
    if (botoes.length < 1 || botoes.length > 3) throw new Error('De 1 a 3 botões.');
    return {
      ...base(para),
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: Texto.max(1024).parse(corpo) },
        action: {
          buttons: botoes.map((b) => ({
            type: 'reply',
            reply: { id: b.id.slice(0, 256), title: b.titulo.slice(0, 20) },
          })),
        },
      },
    };
  },
  /** Lista com até 10 itens. */
  lista: (
    para: string,
    corpo: string,
    rotuloBotao: string,
    itens: { id: string; titulo: string; descricao?: string }[],
  ): CorpoMensagem => {
    if (itens.length < 1 || itens.length > 10) throw new Error('De 1 a 10 itens.');
    return {
      ...base(para),
      type: 'interactive',
      interactive: {
        type: 'list',
        body: { text: Texto.max(1024).parse(corpo) },
        action: {
          button: rotuloBotao.slice(0, 20),
          sections: [
            {
              title: 'Opções',
              rows: itens.map((i) => ({
                id: i.id.slice(0, 200),
                title: i.titulo.slice(0, 24),
                ...(i.descricao ? { description: i.descricao.slice(0, 72) } : {}),
              })),
            },
          ],
        },
      },
    };
  },
  /** Modelo aprovado pela Meta: nome, idioma e parâmetros de texto do corpo. */
  modelo: (
    para: string,
    nome: string,
    idioma: string,
    parametros: string[] = [],
  ): CorpoMensagem => ({
    ...base(para),
    type: 'template',
    template: {
      name: nome,
      language: { code: idioma },
      ...(parametros.length
        ? {
            components: [
              { type: 'body', parameters: parametros.map((t) => ({ type: 'text', text: t })) },
            ],
          }
        : {}),
    },
  }),
  /** Confirmação de leitura de uma mensagem recebida. */
  lida: (idMensagem: string): CorpoMensagem => ({
    messaging_product: 'whatsapp',
    status: 'read',
    message_id: idMensagem,
  }),
};

// ---------- Cliente (somente com fetch injetado) ----------
const RespostaEnvio = z.object({ messages: z.array(z.object({ id: z.string() })).min(1) });
const RespostaMidia = z.object({ id: z.string() });

export interface ConfigWhatsapp {
  token: string;
  idNumero: string;
  fetchImpl: typeof fetch;
  base?: string;
}
export function clienteWhatsapp(cfg: ConfigWhatsapp) {
  const raiz = cfg.base ?? `https://graph.facebook.com/${VERSAO_WHATSAPP}`;
  const chamar = async (caminho: string, init: RequestInit) => {
    const r = await cfg.fetchImpl(`${raiz}/${caminho}`, {
      ...init,
      headers: {
        authorization: `Bearer ${cfg.token}`,
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  };
  const json = (corpo: CorpoMensagem): RequestInit => ({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  return {
    /** Devolve o id da mensagem aceita (a entrega vem depois, pelo webhook de status). */
    async enviar(corpo: CorpoMensagem): Promise<string> {
      const r = RespostaEnvio.parse(
        await chamar(`${encodeURIComponent(cfg.idNumero)}/messages`, json(corpo)),
      );
      return r.messages[0]!.id;
    },
    async marcarLida(idMensagem: string): Promise<void> {
      await chamar(`${encodeURIComponent(cfg.idNumero)}/messages`, json(montar.lida(idMensagem)));
    },
    /** Envia um arquivo à Meta (imagem/documento) e devolve o id de mídia. */
    async enviarMidia(arquivo: Blob, nome: string, mimeType: string): Promise<string> {
      const f = new FormData();
      f.set('messaging_product', 'whatsapp');
      f.set('file', arquivo, nome);
      f.set('type', mimeType);
      return RespostaMidia.parse(
        await chamar(`${encodeURIComponent(cfg.idNumero)}/media`, { method: 'POST', body: f }),
      ).id;
    },
  };
}
