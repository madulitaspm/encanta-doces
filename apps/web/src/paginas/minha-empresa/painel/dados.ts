import { useMemo } from 'react';
import { useConsulta } from '../../../api/useConsulta';
import {
  LIMITE_LISTAS,
  criarValidadorCompromissos,
  validarAlertasDeEstoque,
  type AlertaEstoque,
  type Compromisso,
} from '../../../api/validadores';
import {
  criarValidadorPaginaPedidos,
  validarProducoes,
  type PedidoResumo,
  type Producao,
} from '../../../api/validadores03c';
import {
  validarFechamentos,
  validarMetas,
  type FechamentoResumo,
  type PainelMetas,
} from '../../../api/validadoresConclusao';
import { useSessaoAtiva } from '../../../sessao/SessaoProvider';
import type { ErroApi } from '../../../api/erros';

/**
 * Leituras do painel. Só rotas que já existem, só leitura, e SÓ quando a permissão existe
 * (`habilitado` falso → nenhuma requisição). Nada é calculado além de contar e filtrar por data.
 */
export type Carga<T> =
  | { tipo: 'desativada' }
  | { tipo: 'carregando' }
  | { tipo: 'erro'; erro: ErroApi; recarregar: () => void }
  | { tipo: 'ok'; dados: T };

/** Estados de pedido que ainda não foram entregues nem encerrados (os que importam "hoje"). */
export const ESTADOS_PEDIDO_ABERTOS = ['confirmado', 'em_producao', 'pronto'] as const;
const LIMITE_PEDIDOS = 200;

export interface PedidosAbertos {
  itens: PedidoResumo[];
  /** O servidor tem mais pedidos do que os recebidos: contagens podem estar baixas. */
  parcial: boolean;
}

export function usePedidosAbertos(habilitado: boolean): Carga<PedidosAbertos> {
  const { sessao } = useSessaoAtiva();
  const validar = useMemo(() => criarValidadorPaginaPedidos(sessao.perfil), [sessao.perfil]);
  const caminho = (e: string) =>
    habilitado ? `/api/pedidos?limite=${LIMITE_PEDIDOS}&estado=${e}` : null;
  const a = useConsulta(caminho('confirmado'), validar);
  const b = useConsulta(caminho('em_producao'), validar);
  const c = useConsulta(caminho('pronto'), validar);
  const todas = [a, b, c];
  if (!habilitado) return { tipo: 'desativada' };
  const erro = todas.find((x) => x.estado.tipo === 'erro');
  if (erro && erro.estado.tipo === 'erro') {
    const { erro: e } = erro.estado;
    return {
      tipo: 'erro',
      erro: e,
      recarregar: () => todas.forEach((x) => x.estado.tipo === 'erro' && x.recarregar()),
    };
  }
  if (todas.some((x) => x.estado.tipo !== 'ok')) return { tipo: 'carregando' };
  const paginas = todas.flatMap((x) => (x.estado.tipo === 'ok' ? [x.estado.dados] : []));
  return {
    tipo: 'ok',
    dados: {
      itens: paginas.flatMap((p) => p.itens),
      parcial: paginas.some(
        (p) => p.proximoCursor !== null || (p.total !== null && p.total > p.itens.length),
      ),
    },
  };
}

export interface ProducoesLidas {
  itens: Producao[];
  /** A rota devolve no máximo 200 produções: no limite, a lista pode estar incompleta. */
  parcial: boolean;
}
const LIMITE_PRODUCOES = 200;

export function useProducoes(habilitado: boolean): Carga<ProducoesLidas> {
  const { estado, recarregar } = useConsulta(
    habilitado ? '/api/producoes' : null,
    validarProducoes,
  );
  if (!habilitado || estado.tipo === 'desativada') return { tipo: 'desativada' };
  if (estado.tipo === 'erro') return { tipo: 'erro', erro: estado.erro, recarregar };
  if (estado.tipo !== 'ok') return { tipo: 'carregando' };
  return {
    tipo: 'ok',
    dados: { itens: estado.dados, parcial: estado.dados.length >= LIMITE_PRODUCOES },
  };
}

/** Metas e conquistas (só quem tem `financeiro:ler`): leitura do servidor, calculado sem IA. */
export function useMetas(habilitado: boolean): Carga<PainelMetas> {
  const { estado, recarregar } = useConsulta(habilitado ? '/api/metas' : null, validarMetas);
  if (!habilitado || estado.tipo === 'desativada') return { tipo: 'desativada' };
  if (estado.tipo === 'erro') return { tipo: 'erro', erro: estado.erro, recarregar };
  if (estado.tipo !== 'ok') return { tipo: 'carregando' };
  return { tipo: 'ok', dados: estado.dados };
}

/** Fechamentos de período já gerados pelo servidor (só quem tem `indicadores:ler`). */
export function useFechamentos(habilitado: boolean): Carga<FechamentoResumo[]> {
  const { estado, recarregar } = useConsulta(
    habilitado ? '/api/fechamentos' : null,
    validarFechamentos,
  );
  if (!habilitado || estado.tipo === 'desativada') return { tipo: 'desativada' };
  if (estado.tipo === 'erro') return { tipo: 'erro', erro: estado.erro, recarregar };
  if (estado.tipo !== 'ok') return { tipo: 'carregando' };
  return { tipo: 'ok', dados: estado.dados };
}

export { LIMITE_LISTAS };

/** Alertas de validade abertos (calculados pelo servidor; mesma rota e permissão da tela de Estoque). */
export function useAlertasEstoque(habilitado: boolean): Carga<AlertaEstoque[]> {
  const { estado, recarregar } = useConsulta(
    habilitado ? '/api/alertas' : null,
    validarAlertasDeEstoque,
  );
  if (!habilitado) return { tipo: 'desativada' };
  if (estado.tipo === 'erro') return { tipo: 'erro', erro: estado.erro, recarregar };
  if (estado.tipo !== 'ok') return { tipo: 'carregando' };
  return { tipo: 'ok', dados: estado.dados };
}

/** Compromissos (só tipo, responsável, prazo e estado vão para a contagem; sem texto livre). */
export function useCompromissos(habilitado: boolean): Carga<Compromisso[]> {
  const { sessao } = useSessaoAtiva();
  const validar = useMemo(() => criarValidadorCompromissos(sessao.perfil), [sessao.perfil]);
  const { estado, recarregar } = useConsulta(habilitado ? '/api/compromissos' : null, validar);
  if (!habilitado) return { tipo: 'desativada' };
  if (estado.tipo === 'erro') return { tipo: 'erro', erro: estado.erro, recarregar };
  if (estado.tipo !== 'ok') return { tipo: 'carregando' };
  return { tipo: 'ok', dados: estado.dados };
}
