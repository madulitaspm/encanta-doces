import type { ReactNode } from 'react';

/** Faixa de cartões-resumo no topo de uma tela (protótipo aprovado). Só leitura, valores do servidor. */
export function ResumoDaTela({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <section className="resumo-tela painel-kpis" aria-label={rotulo}>
      <h2 className="so-leitor">{rotulo}</h2>
      <div className="grade-resumo">{children}</div>
    </section>
  );
}
