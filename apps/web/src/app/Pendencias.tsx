import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useConsulta, type EstadoConsulta } from '../api/useConsulta';
import { LIMITE_APROVACOES, validarPropostas, type PropostaPendente } from '../api/validadores';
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
  estado: EstadoConsulta<PropostaPendente[]>;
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
    validarPropostas,
  );
  const valor = useMemo(() => ({ permitido, estado, recarregar }), [permitido, estado, recarregar]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export interface ContagemPendencias {
  /** Exata, "no mínimo N" (resposta no limite) ou indeterminada — nunca um zero enganoso. */
  contagem: Contagem;
  itens: PropostaPendente[];
}

/**
 * Contagem derivada da resposta (somente `estado_decisao = pendente`); null se não disponível.
 * A rota devolve no máximo 200 propostas: no limite, a contagem é "N+" ou indeterminada.
 */
export function contagemDe(estado: EstadoConsulta<PropostaPendente[]>): ContagemPendencias | null {
  if (estado.tipo !== 'ok') return null;
  const itens = estado.dados.filter((p) => p.estadoDecisao === 'pendente');
  return {
    contagem: contarComLimite(estado.dados.length, itens.length, LIMITE_APROVACOES),
    itens,
  };
}
