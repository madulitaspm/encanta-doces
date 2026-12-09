import type { ReactNode } from 'react';
import { Ativo } from './EspacoReservado';
import { arquivoDoAtivo, ativoPorId } from '../design/ativos';

/**
 * Universo do Conselho dos Sete Guardiões (medieval: verde-esmeralda/dourado, brasão, Tábula Redonda),
 * distinto do Planner. Aplica o tema `conselho` (tokens já aprovados) à área e reserva os lugares da
 * arte oficial (emblema, brasão, tábula) — sem inventar imagem: enquanto não há arquivo aprovado,
 * aparece o espaço reservado com o nome da arte.
 */
export function UniversoConselho({
  titulo,
  arte,
  boasVindas,
  children,
}: {
  titulo: string;
  /** Faixa de boas-vindas do Salão (protótipo aprovado): brasão, saudação e o salão ao fundo. */
  boasVindas?: { texto: string; apoio: string };
  arte: readonly ('emblema-conselho' | 'brasao-conselho' | 'tabula-redonda')[];
  children: ReactNode;
}) {
  return (
    <section
      className="universo-conselho"
      data-universo="conselho"
      aria-label={`Universo do Conselho: ${titulo}`}
    >
      {boasVindas ? <FaixaBoasVindas {...boasVindas} /> : null}
      <header
        className={
          boasVindas
            ? 'universo-conselho-cabecalho universo-conselho-cabecalho-oculto'
            : 'universo-conselho-cabecalho'
        }
      >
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

function FaixaBoasVindas({ texto, apoio }: { texto: string; apoio: string }) {
  const brasao = ativoPorId('brasao-ordem-tabula');
  const cena = ativoPorId('cenario-salao');
  const arquivoBrasao = brasao ? arquivoDoAtivo(brasao) : null;
  const arquivoCena = cena ? arquivoDoAtivo(cena) : null;
  return (
    <div className="boas-vindas-conselho" aria-hidden="true">
      {arquivoBrasao ? <img className="boas-vindas-brasao" src={arquivoBrasao} alt="" /> : null}
      <div className="boas-vindas-texto">
        <span className="boas-vindas-titulo">{texto}</span>
        <span className="boas-vindas-apoio">{apoio}</span>
      </div>
      {arquivoCena ? <img className="boas-vindas-cena" src={arquivoCena} alt="" /> : null}
    </div>
  );
}
