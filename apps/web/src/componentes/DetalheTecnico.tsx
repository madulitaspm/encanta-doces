import type { ReactNode } from 'react';

/**
 * Informação de origem/diagnóstico: fica recolhida no uso diário e disponível sob demanda
 * (revisão visual D16: sem rotas de API nem frases de desenvolvedor na leitura cotidiana).
 */
export function DetalheTecnico({ children }: { children: ReactNode }) {
  return (
    <details className="detalhe-tecnico">
      <summary>Detalhes técnicos</summary>
      <p className="cartao-fonte">{children}</p>
    </details>
  );
}
