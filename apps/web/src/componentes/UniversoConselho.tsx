import type { ReactNode } from 'react';
import { Ativo } from './EspacoReservado';

/**
 * Universo do Conselho dos Sete Guardiões (medieval: verde-esmeralda/dourado, brasão, Tábula Redonda),
 * distinto do Planner. Aplica o tema `conselho` (tokens já aprovados) à área e reserva os lugares da
 * arte oficial (emblema, brasão, tábula) — sem inventar imagem: enquanto não há arquivo aprovado,
 * aparece o espaço reservado com o nome da arte.
 */
export function UniversoConselho({
  titulo,
  arte,
  children,
}: {
  titulo: string;
  arte: readonly ('emblema-conselho' | 'brasao-conselho' | 'tabula-redonda')[];
  children: ReactNode;
}) {
  return (
    <section
      className="universo-conselho"
      data-universo="conselho"
      aria-label={`Universo do Conselho: ${titulo}`}
    >
      <header className="universo-conselho-cabecalho">
        <span className="universo-conselho-arte">
          {arte.map((id) => (
            <Ativo key={id} id={id} tamanho={56} />
          ))}
        </span>
        <h1>{titulo}</h1>
      </header>
      {children}
    </section>
  );
}
