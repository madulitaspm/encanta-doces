import type { ReactNode } from 'react';
import type { EstadoConsulta } from '../api/useConsulta';
import { EstadoCarregando, EstadoErro } from './estados';

/** Estados padrão de uma consulta: carregando, erro com "Tentar de novo" e, com dado, o conteúdo. */
export function Carga<T>({
  estado,
  recarregar,
  rotulo = 'Carregando',
  children,
}: {
  estado: EstadoConsulta<T>;
  recarregar: () => void;
  rotulo?: string;
  children: (dados: T) => ReactNode;
}) {
  if (estado.tipo === 'erro') return <EstadoErro erro={estado.erro} aoTentarDeNovo={recarregar} />;
  if (estado.tipo !== 'ok') return <EstadoCarregando rotulo={rotulo} />;
  return <>{children(estado.dados)}</>;
}
