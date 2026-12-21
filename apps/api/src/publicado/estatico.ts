/**
 * Servidor de arquivos estáticos EMBUTIDO no Worker (somente para a publicação por API REST).
 *
 * Motivo: o envio de ativos da Cloudflare usa um token de sessão próprio (JWT) que o ambiente de
 * publicação não consegue repassar. Em vez de depender dele, o front-end compilado é embutido no próprio
 * script do Worker. O comportamento imita o `[assets]` do wrangler.toml: `/api/*` vai para a API, o resto
 * é arquivo estático e qualquer outra navegação cai em `index.html` (aplicação de página única).
 * Os cabeçalhos de segurança vêm de `apps/web/public/_headers` (a mesma CSP restrita).
 */
import { marcarAplicacao } from '../http/https';
import { CAMINHO_WEBHOOK_WHATSAPP } from '../social/webhook-publico';
import { CAMINHO_WEBHOOK_HOTMART } from '../hotmart/webhook';

export interface AtivoEmbutido {
  tipo: string;
  /** Conteúdo em base64 (decodificado sob demanda e guardado em memória). */
  b64: string;
  etag: string;
}

export interface ManifestoEstatico {
  ativos: Record<string, AtivoEmbutido>;
  /** Cabeçalhos aplicados a todas as respostas estáticas (lidos de `_headers`). */
  cabecalhos: Record<string, string>;
}

function decodificar(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Caminhos entregues pela API (nunca pelo servidor estático). */
export function caminhoDaApi(caminho: string): boolean {
  return (
    caminho === '/api' ||
    caminho.startsWith('/api/') ||
    caminho === '/__scheduled' ||
    caminho === CAMINHO_WEBHOOK_WHATSAPP ||
    caminho === CAMINHO_WEBHOOK_HOTMART
  );
}

export function criarServidorEstatico(manifesto: ManifestoEstatico) {
  const cache = new Map<string, Uint8Array>();
  return function servir(req: Request): Response {
    if (req.method !== 'GET' && req.method !== 'HEAD')
      return new Response('Método não permitido', {
        status: 405,
        headers: { ...manifesto.cabecalhos, Allow: 'GET, HEAD' },
      });
    let caminho: string;
    try {
      caminho = decodeURIComponent(new URL(req.url).pathname);
    } catch {
      return new Response('Requisição inválida', { status: 400, headers: manifesto.cabecalhos });
    }
    if (caminho.includes('..') || caminho.includes('\\') || caminho.includes('\0'))
      return new Response('Requisição inválida', { status: 400, headers: manifesto.cabecalhos });
    let chave = caminho === '/' ? '/index.html' : caminho;
    let ativo = manifesto.ativos[chave];
    if (!ativo) {
      // Arquivo com extensão que não existe: 404 real (não esconde erro de ativo atrás do index).
      const ultimo = chave.slice(chave.lastIndexOf('/') + 1);
      if (ultimo.includes('.'))
        return new Response('Não encontrado', { status: 404, headers: manifesto.cabecalhos });
      chave = '/index.html';
      ativo = manifesto.ativos[chave];
    }
    if (!ativo)
      return new Response('Não encontrado', { status: 404, headers: manifesto.cabecalhos });
    if (req.headers.get('If-None-Match') === ativo.etag)
      return new Response(null, {
        status: 304,
        headers: { ...manifesto.cabecalhos, ETag: ativo.etag },
      });
    let bytes = cache.get(chave);
    if (!bytes) {
      bytes = decodificar(ativo.b64);
      cache.set(chave, bytes);
    }
    const imutavel = chave.startsWith('/assets/') || chave.startsWith('/fontes/');
    return new Response(req.method === 'HEAD' ? null : bytes, {
      status: 200,
      headers: {
        ...manifesto.cabecalhos,
        'Content-Type': ativo.tipo,
        'Content-Length': String(bytes.length),
        ETag: ativo.etag,
        'Cache-Control': imutavel ? 'public, max-age=31536000, immutable' : 'no-cache',
      },
    });
  };
}

/** Envolve o manipulador da API: `/api/*` e cron seguem para ele; o resto é estático. */
export function comEstaticos<E>(
  api: ExportedHandler<E>,
  manifesto: ManifestoEstatico,
): ExportedHandler<E> {
  const servir = criarServidorEstatico(manifesto);
  return {
    ...api,
    async fetch(req, env, ctx) {
      const { pathname } = new URL(req.url);
      if (caminhoDaApi(pathname)) return api.fetch!(req, env, ctx);
      return marcarAplicacao(servir(req));
    },
  };
}
