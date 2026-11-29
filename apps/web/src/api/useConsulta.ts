import { useCallback, useEffect, useState } from 'react';
import { useSessaoAtiva } from '../sessao/SessaoProvider';
import type { Validador } from './cliente';
import { ErroApi } from './erros';

export type EstadoConsulta<T> =
  | { tipo: 'desativada' } // sem permissão ou sem parâmetros: NENHUMA requisição é feita
  | { tipo: 'carregando' }
  | { tipo: 'ok'; dados: T }
  | { tipo: 'erro'; erro: ErroApi };

/**
 * Consulta de leitura com estado próprio. Garantias (03A-5/7):
 *  - `caminho === null` (permissão ausente) → nada é buscado;
 *  - ao recarregar ou mudar o caminho o estado volta a "carregando": nunca mostra dado antigo,
 *    nem zero, enquanto a nova resposta não chega;
 *  - uma resposta que chega depois da mudança (ou da troca de sessão) é ignorada.
 */
export function useConsulta<T>(
  caminho: string | null,
  validar: Validador<T>,
): { estado: EstadoConsulta<T>; recarregar: () => void } {
  const { cliente } = useSessaoAtiva();
  const [tentativa, setTentativa] = useState(0);
  const [resultado, setResultado] = useState<{ chave: string; estado: EstadoConsulta<T> } | null>(
    null,
  );
  const chave = caminho === null ? null : `${caminho}#${tentativa}`;

  useEffect(() => {
    if (caminho === null || chave === null) return;
    let vivo = true;
    cliente
      .obter(caminho, validar)
      .then((dados) => {
        if (vivo) setResultado({ chave, estado: { tipo: 'ok', dados } });
      })
      .catch((e: unknown) => {
        if (!vivo) return;
        const erro = e instanceof ErroApi ? e : new ErroApi('rede');
        if (erro.tipo !== 'cancelado') setResultado({ chave, estado: { tipo: 'erro', erro } });
      });
    return () => {
      vivo = false;
      // Ao trocar de consulta (filtro, período) ou recarregar, o resultado anterior é DESCARTADO:
      // voltar depressa a uma consulta já vista nunca mostra o dado antigo como se fosse atual.
      setResultado(null);
    };
  }, [cliente, caminho, chave, validar]);

  const recarregar = useCallback(() => setTentativa((t) => t + 1), []);
  const estado: EstadoConsulta<T> =
    chave === null
      ? { tipo: 'desativada' }
      : resultado !== null && resultado.chave === chave
        ? resultado.estado
        : { tipo: 'carregando' };
  return { estado, recarregar };
}
