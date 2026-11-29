import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useConsulta, type EstadoConsulta } from '../api/useConsulta';
import {
  LIMITE_APROVACOES,
  validarPaginaResumos,
  type PaginaResumos,
  type PropostaResumo,
} from '../api/validadores';
import { contarComLimite, type Contagem } from '../formato/contagem';
import { pode } from '../sessao/permissoes';
import { useSessaoAtiva } from '../sessao/SessaoProvider';

/**
 * Fonte ÚNICA das propostas pendentes de decisão. O contador do menu e o cartão de Minha empresa
 * leem exatamente este mesmo resultado (03A-7: "o contador do menu e o cartão coincidem com a
 * contagem da Central em todo caso"). Só a leitura: nada é decidido nesta fase.
 */
export interface Pendencias {
  permitido: boolean;
  estado: EstadoConsulta<PaginaResumos>;
  recarregar: () => void;
}

const Contexto = createContext<Pendencias | null>(null);
export const usePendencias = (): Pendencias => {
  const c = useContext(Contexto);
  if (!c) throw new Error('PendenciasProvider ausente');
  return c;
};

export const CAMINHO_PENDENCIAS = '/api/aprovacoes?estado=pendente';

export function PendenciasProvider({ children }: { children: ReactNode }) {
  const { sessao } = useSessaoAtiva();
  const permitido = pode(sessao, 'aprovacoes:ler');
  const { estado, recarregar } = useConsulta(
    permitido ? CAMINHO_PENDENCIAS : null,
    validarPaginaResumos,
  );
  const valor = useMemo(() => ({ permitido, estado, recarregar }), [permitido, estado, recarregar]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export interface ContagemPendencias {
  /** Exata, "no mínimo N" (resposta no limite) ou indeterminada — nunca um zero enganoso. */
  contagem: Contagem;
  itens: PropostaResumo[];
}

/**
 * Contagem das pendências. Com o `total` do servidor (mesmo filtro, sem corte de página) ela é
 * EXATA, mesmo com mais de 200 propostas. Sem `total` (resposta antiga), vale a regra do limite:
 * "no mínimo N" ou indeterminada; nunca um zero enganoso. `null` se a consulta não está disponível.
 */
export function contagemDe(estado: EstadoConsulta<PaginaResumos>): ContagemPendencias | null {
  if (estado.tipo !== 'ok') return null;
  const itens = estado.dados.itens.filter((p) => p.estadoDecisao === 'pendente');
  const { total } = estado.dados;
  return {
    contagem:
      total !== null
        ? { tipo: 'exata', quantidade: total }
        : contarComLimite(estado.dados.itens.length, itens.length, LIMITE_APROVACOES),
    itens,
  };
}
