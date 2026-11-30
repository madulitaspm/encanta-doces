import { ErroApi, extrairExtraErro, tipoPorStatus } from './erros';

/**
 * Cliente tipado da API.
 *
 *  - `obter` (GET): leitura, usada em todas as telas.
 *  - `enviar` (POST): EXCLUSIVO das decisões da Central de Aprovações (03B), do registro de
 *    entradas estruturadas (03D, `/api/entradas`) e da correção de um grupo (03D). O caminho precisa
 *    estar na lista fechada `ROTAS_DE_ESCRITA`; qualquer outro é recusado ANTES de sair do
 *    navegador. Não há PUT, PATCH nem DELETE.
 *
 * Cada resposta passa por um validador que devolve só os campos permitidos (fail-closed: forma
 * inesperada → ErroApi 'resposta-invalida'). O servidor continua sendo a autoridade: este cliente
 * não decide nada, só transporta a decisão humana já confirmada na tela.
 */
export type Validador<T> = (bruto: unknown) => T;

export interface ClienteApi {
  obter<T>(caminho: string, validar: Validador<T>): Promise<T>;
  enviar<T>(caminho: string, corpo: unknown, validar: Validador<T>): Promise<T>;
}

/**
 * Únicas rotas que aceitam escrita a partir do front-end. O servidor valida tudo (conteúdo,
 * permissão por tipo, versões): esta lista só impede que a interface escreva em outro lugar.
 */
export const ROTAS_DE_ESCRITA: readonly RegExp[] = [
  /^\/api\/aprovacoes\/propostas\/[A-Za-z0-9-]{1,64}\/decisao$/,
  /^\/api\/aprovacoes\/propostas\/[A-Za-z0-9-]{1,64}\/execucao\/retomar$/,
  /^\/api\/aprovacoes\/lote$/,
  /^\/api\/aprovacoes\/grupos\/[A-Za-z0-9-]{1,64}\/correcao$/,
  /^\/api\/entradas$/,
  /^\/api\/conversas$/,
  /^\/api\/conversas\/[A-Za-z0-9-]{1,64}\/mensagens$/,
];

export const escritaPermitida = (caminho: string): boolean =>
  ROTAS_DE_ESCRITA.some((r) => r.test(caminho));

export interface OpcoesCliente {
  /** Cancelado quando a sessão/identidade muda: nenhuma resposta tardia é entregue. */
  sinal: AbortSignal;
  /** Cabeçalhos extras (só o build de desenvolvimento injeta a identidade DEV). */
  cabecalhos?: () => Record<string, string>;
  fetchImpl?: typeof fetch;
}

export function criarCliente(opcoes: OpcoesCliente): ClienteApi {
  const executar = opcoes.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));

  async function chamar<T>(
    metodo: 'GET' | 'POST',
    caminho: string,
    corpo: unknown,
    validar: Validador<T>,
  ): Promise<T> {
    if (!caminho.startsWith('/api/')) throw new ErroApi('requisicao-invalida');
    if (metodo === 'POST' && !escritaPermitida(caminho)) throw new ErroApi('requisicao-invalida');
    let resposta: Response;
    try {
      resposta = await executar(caminho, {
        method: metodo,
        headers: {
          accept: 'application/json',
          ...(metodo === 'POST' ? { 'content-type': 'application/json' } : {}),
          ...(opcoes.cabecalhos?.() ?? {}),
        },
        ...(metodo === 'POST' ? { body: JSON.stringify(corpo) } : {}),
        credentials: 'same-origin',
        cache: 'no-store',
        signal: opcoes.sinal,
      });
    } catch {
      throw new ErroApi(opcoes.sinal.aborted ? 'cancelado' : 'rede');
    }
    if (opcoes.sinal.aborted) throw new ErroApi('cancelado');
    if (!resposta.ok) {
      const extra = extrairExtraErro(await resposta.json().catch(() => null));
      throw new ErroApi(tipoPorStatus(resposta.status), resposta.status, extra);
    }
    let corpoResposta: unknown;
    try {
      corpoResposta = await resposta.json();
    } catch {
      throw new ErroApi(opcoes.sinal.aborted ? 'cancelado' : 'resposta-invalida', resposta.status);
    }
    if (opcoes.sinal.aborted) throw new ErroApi('cancelado');
    try {
      return validar(corpoResposta);
    } catch (e) {
      // Um validador pode recusar com um erro específico (ex.: período divergente).
      if (e instanceof ErroApi) throw e;
      throw new ErroApi('resposta-invalida', resposta.status);
    }
  }

  return {
    obter: (caminho, validar) => chamar('GET', caminho, undefined, validar),
    enviar: (caminho, corpo, validar) => chamar('POST', caminho, corpo, validar),
  };
}
