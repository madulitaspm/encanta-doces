import { ErroApi, tipoPorStatus } from './erros';

/**
 * Cliente tipado SOMENTE DE LEITURA (03A-5): só existe `obter` (GET). Não há método de escrita:
 * a Fase 03A não grava nada no servidor. Cada resposta passa por um validador que devolve só os
 * campos permitidos (fail-closed: forma inesperada → ErroApi 'resposta-invalida').
 */
export type Validador<T> = (bruto: unknown) => T;

export interface ClienteApi {
  obter<T>(caminho: string, validar: Validador<T>): Promise<T>;
}

export interface OpcoesCliente {
  /** Cancelado quando a sessão/identidade muda: nenhuma resposta tardia é entregue. */
  sinal: AbortSignal;
  /** Cabeçalhos extras (só o build de desenvolvimento injeta a identidade DEV). */
  cabecalhos?: () => Record<string, string>;
  fetchImpl?: typeof fetch;
}

export function criarCliente(opcoes: OpcoesCliente): ClienteApi {
  const executar = opcoes.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  return {
    async obter<T>(caminho: string, validar: Validador<T>): Promise<T> {
      if (!caminho.startsWith('/api/')) throw new ErroApi('requisicao-invalida');
      let resposta: Response;
      try {
        resposta = await executar(caminho, {
          method: 'GET',
          headers: { accept: 'application/json', ...(opcoes.cabecalhos?.() ?? {}) },
          credentials: 'same-origin',
          cache: 'no-store',
          signal: opcoes.sinal,
        });
      } catch {
        throw new ErroApi(opcoes.sinal.aborted ? 'cancelado' : 'rede');
      }
      if (opcoes.sinal.aborted) throw new ErroApi('cancelado');
      if (!resposta.ok) throw new ErroApi(tipoPorStatus(resposta.status), resposta.status);
      let corpo: unknown;
      try {
        corpo = await resposta.json();
      } catch {
        throw new ErroApi(
          opcoes.sinal.aborted ? 'cancelado' : 'resposta-invalida',
          resposta.status,
        );
      }
      if (opcoes.sinal.aborted) throw new ErroApi('cancelado');
      try {
        return validar(corpo);
      } catch (e) {
        // Um validador pode recusar com um erro específico (ex.: período divergente).
        if (e instanceof ErroApi) throw e;
        throw new ErroApi('resposta-invalida', resposta.status);
      }
    },
  };
}
