import { useId, type ReactNode } from 'react';
import { DetalheTecnico } from './DetalheTecnico';

interface Props {
  titulo: string;
  /** Valor principal já formatado (texto) ou nó (por exemplo, SemInformacao). */
  valor?: ReactNode;
  selo?: ReactNode;
  /** Fonte do dado, sempre exibida (03A-7). */
  fonte: string;
  children?: ReactNode;
}

export function CartaoIndicador({ titulo, valor, selo, fonte, children }: Props) {
  const id = useId();
  return (
    <section className="cartao" aria-labelledby={id}>
      <header className="cartao-topo">
        <h3 id={id}>{titulo}</h3>
        {selo}
      </header>
      {valor !== undefined ? <p className="cartao-valor">{valor}</p> : null}
      {children}
      <DetalheTecnico>Fonte: {fonte}</DetalheTecnico>
    </section>
  );
}
