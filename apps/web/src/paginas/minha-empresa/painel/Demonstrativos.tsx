import { Link } from '../../../app/roteador';
import { Ativo } from '../../../componentes/EspacoReservado';
import { Etiqueta } from '../../../componentes/Etiqueta';
import { valorDaMeta } from '../../metas/Metas';
import { ComCarga, SecaoPainel } from './SecaoPainel';
import type { Carga } from './dados';
import type { PainelMetas } from '../../../api/validadoresConclusao';

const FONTE = 'metas aprovadas e resultados já registrados (calculado pelo sistema, sem IA)';

/** Metas em andamento: progresso calculado pelo servidor; nada é inventado nem gravado aqui. */
export function MetasDoMes({ carga }: { carga: Carga<PainelMetas> }) {
  return (
    <SecaoPainel titulo="Metas do mês" fonte={FONTE}>
      <ComCarga carga={carga} rotulo="Carregando metas">
        {({ metas }) => {
          const ativas = metas.filter((m) => m.status === 'ativa');
          return ativas.length === 0 ? (
            <p className="nota-mao">
              Nenhuma meta em andamento. Registre uma pelo <Link para="/informar">Informar</Link>;
              ela vale depois da sua aprovação.
            </p>
          ) : (
            <ul className="lista-simples" aria-label="Metas em andamento">
              {ativas.map((m) => (
                <li key={m.id}>
                  <strong>{m.nome}</strong>
                  <progress
                    max={10000}
                    value={m.progressoPb}
                    aria-label={`Progresso de ${m.nome}`}
                  />
                  <span className="nota">
                    {valorDaMeta(m, m.progresso)} de {valorDaMeta(m, m.alvo)}
                  </span>
                </li>
              ))}
            </ul>
          );
        }}
      </ComCarga>
      <p className="nota">
        <Link para="/metas">Ver todas as metas</Link>
      </p>
    </SecaoPainel>
  );
}

/** Conquistas = metas efetivamente atingidas (o servidor decide); nenhum selo é inventado. */
export function Conquistas({ carga }: { carga: Carga<PainelMetas> }) {
  return (
    <SecaoPainel titulo="Conquistas" fonte={FONTE}>
      <ComCarga carga={carga} rotulo="Carregando conquistas">
        {({ metas, conquistas }) => {
          const atingidas = metas.filter((m) => conquistas.includes(m.id));
          return atingidas.length === 0 ? (
            <p className="nota-mao">Nenhuma meta atingida até agora.</p>
          ) : (
            <ul className="lista-simples" aria-label="Metas atingidas">
              {atingidas.map((m) => (
                <li key={m.id}>
                  <Etiqueta tom="sucesso">Meta atingida</Etiqueta> {m.nome} —{' '}
                  {valorDaMeta(m, m.alvo)}
                </li>
              ))}
            </ul>
          );
        }}
      </ComCarga>
      <div className="conquistas-mascote">
        <Ativo id="mascote-potinho-feliz" tamanho={72} />
      </div>
    </SecaoPainel>
  );
}
