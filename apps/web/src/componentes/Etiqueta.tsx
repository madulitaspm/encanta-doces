import type { ReactNode } from 'react';

export type TomEtiqueta = 'neutro' | 'sucesso' | 'atencao' | 'critico';

/** O significado nunca depende só da cor: há sempre texto (e o ícone é decorativo). */
const ICONE: Record<TomEtiqueta, string> = {
  neutro: '•',
  sucesso: '✓',
  atencao: '!',
  critico: '✕',
};

export function Etiqueta({ tom = 'neutro', children }: { tom?: TomEtiqueta; children: ReactNode }) {
  return (
    <span className={`etiqueta etiqueta-${tom}`}>
      <span aria-hidden="true">{ICONE[tom]}</span>
      {children}
    </span>
  );
}
