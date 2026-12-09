import { DetalheTecnico } from '../../../componentes/DetalheTecnico';
import { useId, type ReactNode } from 'react';
import { EstadoCarregando, EstadoErro } from '../../../componentes/estados';
import type { Carga } from './dados';

/** Seção do painel com título destacado. Decoração só no cabeçalho: o conteúdo fica limpo. */
export function SecaoPainel({
  titulo,
  selo,
  fonte,
  className,
  children,
}: {
  titulo: string;
  selo?: ReactNode;
  /** Fonte do dado, sempre exibida (mesma regra dos cartões). */
  fonte: string;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className={`painel-secao${className ? ` ${className}` : ''}`} aria-labelledby={id}>
      <header className="painel-secao-topo">
        <h2 id={id}>{titulo}</h2>
        {selo}
      </header>
      {children}
      <DetalheTecnico>Fonte: {fonte}</DetalheTecnico>
    </section>
  );
}

/**
 * Erro compacto para blocos que repetem uma consulta já tratada em "Indicadores do período" ou
 * "Compromissos" (abaixo): evita dois alertas e dois botões iguais para a mesma falha.
 */
export function ErroNoPainel({ onde }: { onde: string }) {
  return (
    <p className="estado estado-erro-leve">
      Não foi possível carregar este bloco agora. A falha aparece em “{onde}”, mais abaixo, com a
      opção de tentar de novo.
    </p>
  );
}

/** Carregando / erro (com "Tentar de novo") / conteúdo. Nunca mostra zero enquanto carrega. */
export function ComCarga<T>({
  carga,
  rotulo,
  erroEm,
  children,
}: {
  carga: Carga<T>;
  rotulo: string;
  /** Se informado, o erro é compacto e remete à seção que já o mostra completo. */
  erroEm?: string;
  children: (dados: T) => ReactNode;
}) {
  if (carga.tipo === 'erro')
    return erroEm !== undefined ? (
      <ErroNoPainel onde={erroEm} />
    ) : (
      <EstadoErro erro={carga.erro} aoTentarDeNovo={carga.recarregar} />
    );
  if (carga.tipo !== 'ok') return <EstadoCarregando rotulo={rotulo} />;
  return <>{children(carga.dados)}</>;
}
