import { useId, type ReactNode } from 'react';

export function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="secao" aria-labelledby={id}>
      <h2 id={id}>{titulo}</h2>
      {children}
    </section>
  );
}

/** Lista de pares rótulo/valor. */
export function Campos({ itens }: { itens: readonly [string, ReactNode][] }) {
  return (
    <dl className="linhas">
      {itens.map(([rotulo, valor]) => (
        <div className="linha" key={rotulo}>
          <dt>{rotulo}</dt>
          <dd>{valor}</dd>
        </div>
      ))}
    </dl>
  );
}
