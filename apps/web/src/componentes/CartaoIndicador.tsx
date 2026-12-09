import { useId, type ReactNode } from 'react';
import { DetalheTecnico } from './DetalheTecnico';
import { Icone, type NomeIcone } from './Icone';

interface Props {
  titulo: string;
  /** Valor principal já formatado (texto) ou nó (por exemplo, SemInformacao). */
  valor?: ReactNode;
  selo?: ReactNode;
  /** Ícone decorativo no azulejo do cartão (protótipo aprovado). */
  icone?: NomeIcone;
  /** Fonte do dado, sempre exibida (03A-7). */
  fonte: string;
  children?: ReactNode;
}

export function CartaoIndicador({ titulo, valor, selo, icone, fonte, children }: Props) {
  const id = useId();
  return (
    <section className={icone ? 'cartao cartao-com-icone' : 'cartao'} aria-labelledby={id}>
      {icone ? (
        <span className="cartao-azulejo" aria-hidden="true">
          <Icone nome={icone} tamanho={26} />
        </span>
      ) : null}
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
