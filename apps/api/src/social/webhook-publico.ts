import type { D1Database } from '@cloudflare/workers-types';
import { z } from 'zod';
import { registrarEventosWhatsapp } from './whatsapp-ingestao';
import { extrairEventos, verificarAssinatura, verificarRegistro } from './whatsapp';

/**
 * F04: webhook PÚBLICO do WhatsApp, ISOLADO do restante da API.
 *  - Mora fora de `/api/*` e NÃO relaxa autenticação nem CSRF das demais rotas: só esta função,
 *    chamada pelo Worker para o caminho exato `/webhooks/whatsapp`, e só quando ligada.
 *  - DESLIGADA por padrão (`WHATSAPP_WEBHOOK_ATIVO !== '1'` → 404, como se não existisse).
 *  - Mapeia para UMA empresa e UMA conta configuradas no ambiente (nunca por dado da requisição).
 *  - Assinatura HMAC-SHA256 conferida sobre o CORPO ORIGINAL, em tempo constante, ANTES de ler o JSON.
 *  - Corpo limitado; reentrega do mesmo evento não duplica (id externo único); respostas sem detalhes.
 * A disponibilização pública e a ativação dependem de autorização específica da proprietária.
 */
export interface AmbienteWebhook {
  DB?: D1Database | undefined;
  WHATSAPP_WEBHOOK_ATIVO?: string | undefined;
  WHATSAPP_APP_SECRET?: string | undefined;
  WHATSAPP_VERIFY_TOKEN?: string | undefined;
  WHATSAPP_EMPRESA_ID?: string | undefined;
  WHATSAPP_CONTA_ID?: string | undefined;
}
export const CAMINHO_WEBHOOK_WHATSAPP = '/webhooks/whatsapp';
const LIMITE_CORPO = 256 * 1024;
const Ids = z.string().min(1).max(64);

const resposta = (status: number, corpo = '') =>
  new Response(corpo, {
    status,
    headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' },
  });

export async function tratarWebhookWhatsapp(
  req: Request,
  env: AmbienteWebhook,
  agora: number = Date.now(),
): Promise<Response> {
  if (env.WHATSAPP_WEBHOOK_ATIVO !== '1') return resposta(404);
  if (new URL(req.url).pathname !== CAMINHO_WEBHOOK_WHATSAPP) return resposta(404);
  if (req.method === 'GET') {
    const q = new URL(req.url).searchParams;
    const r = verificarRegistro(
      {
        'hub.mode': q.get('hub.mode') ?? undefined,
        'hub.challenge': q.get('hub.challenge') ?? undefined,
        'hub.verify_token': q.get('hub.verify_token') ?? undefined,
      },
      env.WHATSAPP_VERIFY_TOKEN ?? '',
    );
    return r.ok && env.WHATSAPP_VERIFY_TOKEN ? resposta(200, r.desafio) : resposta(403);
  }
  if (req.method !== 'POST') return resposta(405);
  const empresa = Ids.safeParse(env.WHATSAPP_EMPRESA_ID);
  const conta = Ids.safeParse(env.WHATSAPP_CONTA_ID);
  if (!env.DB || !env.WHATSAPP_APP_SECRET || !empresa.success || !conta.success)
    return resposta(503);
  const declarado = Number(req.headers.get('content-length') ?? '0');
  if (declarado > LIMITE_CORPO) return resposta(413);
  const bruto = await req.text(); // corpo ORIGINAL: a assinatura é sobre estes bytes
  if (bruto.length > LIMITE_CORPO) return resposta(413);
  if (
    !(await verificarAssinatura(
      bruto,
      req.headers.get('x-hub-signature-256') ?? undefined,
      env.WHATSAPP_APP_SECRET,
    ))
  )
    return resposta(403);
  let json: unknown;
  try {
    json = JSON.parse(bruto);
  } catch {
    return resposta(400);
  }
  const ev = extrairEventos(json);
  if (!ev) return resposta(400);
  const ativa = await env.DB.prepare(
    `SELECT 1 AS ok FROM social_contas WHERE empresa_id = ? AND id = ? AND plataforma = 'whatsapp' AND ativa = 1`,
  )
    .bind(empresa.data, conta.data)
    .first();
  if (!ativa) return resposta(503);
  await registrarEventosWhatsapp(env.DB, empresa.data, conta.data, ev, agora);
  return resposta(200);
}
