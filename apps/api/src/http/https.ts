import type { Env } from '../config';

/**
 * HTTPS obrigatório quando a origem configurada é https: NADA em HTTP é processado (o código de ativação e
 * os convites nunca são lidos). GET/HEAD recebem redirecionamento para a ORIGEM CONFIGURADA (não para o
 * cabeçalho Host); qualquer outro método é recusado sem tocar no corpo.
 */
export function exigirHttps(req: Request, env: Pick<Env, 'ACESSO_ORIGEM'>): Response | null {
  const origem = env.ACESSO_ORIGEM ?? '';
  if (!origem.startsWith('https://')) return null;
  const u = new URL(req.url);
  if (u.protocol !== 'http:') return null;
  if (req.method === 'GET' || req.method === 'HEAD')
    return new Response(null, {
      status: 308,
      headers: { location: `${origem}${u.pathname}${u.search}`, 'cache-control': 'no-store' },
    });
  return new Response(JSON.stringify({ erro: 'HTTPS_OBRIGATORIO' }), {
    status: 403,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

/** HSTS (um ano, sem subdomínios nem preload) nas respostas do ambiente https. */
export function comHsts(res: Response, env: Pick<Env, 'ACESSO_ORIGEM'>): Response {
  if (!(env.ACESSO_ORIGEM ?? '').startsWith('https://')) return res;
  const novo = new Response(res.body, res);
  novo.headers.set('strict-transport-security', 'max-age=31536000');
  return novo;
}

/**
 * Marca TODA resposta produzida pelo Worker (API, estáticos, redirecionamento HTTPS). Serve para a
 * verificação pós-publicação distinguir uma resposta DA APLICAÇÃO de uma da borda da Cloudflare (que
 * ainda propaga o deploy ou falhou antes de executar o código). Não revela nada além disso.
 */
export const CABECALHO_APLICACAO = 'x-encanta-aplicacao';
export function marcarAplicacao(res: Response): Response {
  const novo = new Response(res.body, res);
  novo.headers.set(CABECALHO_APLICACAO, '1');
  return novo;
}

/** `POST /api/tabula/rodadas/:id/avancar?processar=1`: a requisição fica retida até uma tarefa terminar. */
export function ehAvancoRetido(metodo: string, url: URL): boolean {
  return (
    metodo === 'POST' &&
    url.searchParams.get('processar') === '1' &&
    /^\/api\/tabula\/rodadas\/[A-Za-z0-9-]{1,64}\/avancar$/.test(url.pathname)
  );
}
