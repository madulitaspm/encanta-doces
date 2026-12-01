import type { AcessoWebConfig, Configuracao } from '../config';

/**
 * CSRF para o modo `sessao`: além do cookie `SameSite=Strict`, TODA escrita (qualquer método diferente de
 * GET/HEAD/OPTIONS) precisa vir da própria origem. Origem ausente ou diferente = recusada. `Sec-Fetch-Site:
 * cross-site` também é recusado.
 */
export function origemPermitida(req: Request, cfg: AcessoWebConfig): boolean {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return false;
  const m = req.method.toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return true;
  return req.headers.get('origin') === cfg.origem;
}

/** Cabeçalhos de segurança das respostas da API (a CSP do front fica em `apps/web/public/_headers`). */
export function cabecalhosDeSeguranca(h: Headers, cfg: Configuracao): void {
  h.set('x-content-type-options', 'nosniff');
  h.set('referrer-policy', 'no-referrer');
  h.set('x-frame-options', 'DENY');
  h.set('cross-origin-opener-policy', 'same-origin');
  h.set('cross-origin-resource-policy', 'same-origin');
  h.set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  if (cfg.acessoWeb?.cookieSeguro)
    h.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
  if (cfg.autenticacao === 'sessao') h.set('cache-control', 'no-store');
}
