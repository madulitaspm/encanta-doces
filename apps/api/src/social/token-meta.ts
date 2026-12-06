/**
 * OAuth e expiração de tokens da Meta — ADAPTADO de nonomnonom/meta-tools (MIT) `src/services/api.ts`
 * (token de usuário → token de página, appsecret_proof) e do fluxo OAuth padrão da Graph API.
 * Só `fetch` injetado; nunca instanciado em produção. O TOKEN nunca é gravado no D1 (segredo do
 * Worker): só o estado (validade, escopos). Contratos a confirmar na documentação oficial vigente.
 */
import { z } from 'zod';
import { VERSAO_GRAPH } from './meta-graph';

export interface ConfigOAuth {
  appId: string;
  appSecret: string;
  redirectUri: string;
  fetchImpl: typeof fetch;
  versao?: string;
}
const Token = z.object({ access_token: z.string().min(1), expires_in: z.number().optional() });
const Debug = z.object({
  data: z.object({
    is_valid: z.boolean(),
    expires_at: z.number().optional(),
    data_access_expires_at: z.number().optional(),
    scopes: z.array(z.string()).optional(),
  }),
});
export const ESCOPOS_ORGANICOS = [
  'pages_show_list',
  'pages_manage_posts',
  'pages_read_engagement',
  'pages_manage_engagement',
  'pages_messaging',
  'instagram_basic',
  'instagram_content_publish',
  'instagram_manage_comments',
  'instagram_manage_insights',
  'instagram_manage_messages',
] as const; // sem escopos de anúncios (ads_*): publicidade paga não faz parte do projeto

/** URL de autorização (o usuário aprova na Meta); `state` anti-CSRF é gerado e conferido pelo chamador. */
export function urlDeAutorizacao(
  c: Pick<ConfigOAuth, 'appId' | 'redirectUri' | 'versao'>,
  state: string,
): string {
  const u = new URL(`https://www.facebook.com/${c.versao ?? VERSAO_GRAPH}/dialog/oauth`);
  u.searchParams.set('client_id', c.appId);
  u.searchParams.set('redirect_uri', c.redirectUri);
  u.searchParams.set('state', state);
  u.searchParams.set('scope', ESCOPOS_ORGANICOS.join(','));
  u.searchParams.set('response_type', 'code');
  return u.toString();
}

async function pegar(c: ConfigOAuth, caminho: string, params: Record<string, string>) {
  const q = new URLSearchParams(params);
  const r = await c.fetchImpl(
    `https://graph.facebook.com/${c.versao ?? VERSAO_GRAPH}${caminho}?${q}`,
  );
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
export async function trocarCodigo(c: ConfigOAuth, codigo: string) {
  return Token.parse(
    await pegar(c, '/oauth/access_token', {
      client_id: c.appId,
      client_secret: c.appSecret,
      redirect_uri: c.redirectUri,
      code: codigo,
    }),
  );
}
/** Token de curta duração → longa duração (~60 dias). */
export async function estenderToken(c: ConfigOAuth, token: string) {
  return Token.parse(
    await pegar(c, '/oauth/access_token', {
      grant_type: 'fb_exchange_token',
      client_id: c.appId,
      client_secret: c.appSecret,
      fb_exchange_token: token,
    }),
  );
}
/** Situação do token pela própria Meta (validade, escopos). `expires_at` 0/ausente = não expira. */
export async function inspecionarToken(c: ConfigOAuth, token: string, tokenDoApp: string) {
  const d = Debug.parse(
    await pegar(c, '/debug_token', { input_token: token, access_token: tokenDoApp }),
  ).data;
  return {
    valido: d.is_valid,
    expiraEm: d.expires_at ? d.expires_at * 1000 : null,
    escopos: d.scopes ?? [],
  };
}

export type EstadoToken = 'valido' | 'expirando' | 'expirado' | 'sem_expiracao' | 'desconhecido';
export const AVISO_DIAS = 7;
/** Estado puro: `null` = nunca verificado; `0` = sem expiração informada. */
export function estadoDoToken(
  expiraEm: number | null | undefined,
  agora: number,
  verificado: boolean,
): EstadoToken {
  if (!verificado) return 'desconhecido';
  if (!expiraEm) return 'sem_expiracao';
  if (expiraEm <= agora) return 'expirado';
  return expiraEm - agora < AVISO_DIAS * 86_400_000 ? 'expirando' : 'valido';
}
/** Sem escopo de ads e com os escopos mínimos de publicação: conferência de segurança antes de ativar. */
export const escoposFaltando = (
  escopos: string[],
  plataforma: 'instagram' | 'facebook',
): string[] =>
  (plataforma === 'instagram'
    ? ['instagram_basic', 'instagram_content_publish']
    : ['pages_manage_posts', 'pages_read_engagement']
  ).filter((e) => !escopos.includes(e));
export const escoposProibidos = (escopos: string[]): string[] =>
  escopos.filter((e) => e.startsWith('ads_') || e === 'business_management');
