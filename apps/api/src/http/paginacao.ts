import type { Context } from 'hono';
import { ErroCentral } from '../central/tipos';

/**
 * Paginação por CURSOR (keyset) das listas operacionais. O cursor só carrega a POSIÇÃO na ordenação
 * (nunca empresa, perfil ou permissão: esses vêm sempre do usuário autenticado). Cursor
 * adulterado → 400, nunca uma lista de outro recorte. Sem `limite`, o comportamento anterior
 * (teto fixo) é preservado; as listas passam a informar `total` e `proximo_cursor`.
 */
export interface ParametrosPagina {
  limite: number;
  cursor: string[] | null;
  /** `true` quando o cliente pediu a página explicitamente. */
  explicita: boolean;
}

const codifica = (partes: readonly string[]) =>
  btoa(JSON.stringify(partes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function decodifica(cursor: string, n: number): string[] {
  try {
    const bruto = atob(cursor.replace(/-/g, '+').replace(/_/g, '/'));
    const v: unknown = JSON.parse(bruto);
    if (
      Array.isArray(v) &&
      v.length === n &&
      v.every((x) => typeof x === 'string' && x.length < 200 && /^[\x20-\x7e]*$/.test(x))
    )
      return v as string[];
  } catch {
    /* cai no erro abaixo */
  }
  throw new ErroCentral(400, 'CURSOR_INVALIDO');
}

export function lerPagina(
  c: Context,
  opcoes: { padrao: number; maximo: number; partesDoCursor: number },
): ParametrosPagina {
  const bruto = c.req.query('limite');
  let limite = opcoes.padrao;
  if (bruto !== undefined) {
    if (!/^[0-9]{1,4}$/.test(bruto)) throw new ErroCentral(400, 'LIMITE_INVALIDO');
    limite = Number(bruto);
    if (limite < 1 || limite > opcoes.maximo) throw new ErroCentral(400, 'LIMITE_INVALIDO');
  }
  const cursor = c.req.query('cursor');
  return {
    limite,
    cursor: cursor ? decodifica(cursor, opcoes.partesDoCursor) : null,
    explicita: bruto !== undefined || cursor !== undefined,
  };
}

/** Corta a página (pedimos `limite + 1` linhas) e produz o cursor da próxima, se houver. */
export function fatiar<T>(
  linhas: readonly T[],
  limite: number,
  posicao: (linha: T) => string[],
): { itens: T[]; proximo_cursor: string | null } {
  const itens = linhas.slice(0, limite);
  const ultimo = itens[itens.length - 1];
  return {
    itens,
    proximo_cursor: linhas.length > limite && ultimo ? codifica(posicao(ultimo)) : null,
  };
}
