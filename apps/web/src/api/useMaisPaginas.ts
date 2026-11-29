import { useCallback, useState } from 'react';
import { useSessaoAtiva } from '../sessao/SessaoProvider';
import type { Validador } from './cliente';
import { ErroApi } from './erros';

const VAZIO: never[] = []; // compartilhado e nunca alterado: mantém a identidade estável

/** Uma página de uma lista paginada pelo servidor (cursor). `total` é o do servidor, com os filtros aplicados. */
export interface Pagina<T> {
  itens: T[];
  total: number | null;
  proximoCursor: string | null;
}

/**
 * Páginas SEGUINTES de uma lista (a primeira vem de `useConsulta`). Garantias:
 *  - vale só para a primeira página que a originou: se o filtro ou a consulta mudam (nova primeira
 *    página), as páginas acumuladas são DESCARTADAS (nunca misturam filtros);
 *  - uma resposta tardia de uma consulta anterior é ignorada;
 *  - um pedido por vez (sem clique duplo);
 *  - falha ao carregar mais NÃO apaga o que já está na tela.
 */
export function useMaisPaginas<T>(
  base: string | null,
  primeira: Pagina<T> | null,
  validar: Validador<Pagina<T>>,
) {
  const { cliente } = useSessaoAtiva();
  const [s, setS] = useState<{
    origem: Pagina<T>;
    itens: T[];
    cursor: string | null;
    carregando: boolean;
    erro: ErroApi | null;
  } | null>(null);
  const vigente = s !== null && primeira !== null && s.origem === primeira ? s : null;
  const itens: T[] = vigente?.itens ?? VAZIO;
  const cursor = vigente ? vigente.cursor : (primeira?.proximoCursor ?? null);
  const carregando = vigente?.carregando ?? false;

  const carregarMais = useCallback(() => {
    if (base === null || primeira === null || cursor === null || carregando) return;
    const origem = primeira;
    const acumulado = itens;
    setS({ origem, itens: acumulado, cursor, carregando: true, erro: null });
    cliente
      .obter(
        `${base}${base.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(cursor)}`,
        validar,
      )
      .then((p) =>
        setS((atual) =>
          atual !== null && atual.origem === origem
            ? {
                origem,
                itens: [...atual.itens, ...p.itens],
                cursor: p.proximoCursor,
                carregando: false,
                erro: null,
              }
            : atual,
        ),
      )
      .catch((e: unknown) => {
        const erro = e instanceof ErroApi ? e : new ErroApi('rede');
        if (erro.tipo === 'cancelado') return;
        setS((atual) =>
          atual !== null && atual.origem === origem ? { ...atual, carregando: false, erro } : atual,
        );
      });
  }, [base, primeira, cursor, carregando, itens, cliente, validar]);

  return {
    itens,
    temMais: cursor !== null,
    carregando,
    erro: vigente?.erro ?? null,
    carregarMais,
  };
}
