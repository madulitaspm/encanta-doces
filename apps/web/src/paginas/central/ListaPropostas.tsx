import { useMemo } from 'react';
import type { PropostaResumo } from '../../api/validadores';
import { Link } from '../../app/roteador';
import { Botao } from '../../componentes/Botao';
import { Etiqueta } from '../../componentes/Etiqueta';
import {
  nomeDaAcao,
  nomeDoGuardiao,
  ROTULO_DECISAO,
  ROTULO_EXECUCAO,
  TOM_DECISAO,
  TOM_EXECUCAO,
} from './rotulos';

/**
 * Elegível à aprovação em LOTE do ponto de vista da tela: aguardando decisão, sem decisão
 * individual obrigatória e sem bloqueios. É só uma pré-seleção para evitar pedidos que o servidor
 * recusaria; quem valida de verdade (versão, dependências, conjunto inseparável, ação sensível) é
 * o servidor, e os motivos de recusa são exibidos.
 */
export const elegivelParaLote = (p: PropostaResumo): boolean =>
  p.estadoDecisao === 'pendente' && !p.individual && p.bloqueios.length === 0;

interface Props {
  propostas: readonly PropostaResumo[];
  selecionadoId: string | null;
  /** Só com permissão de decidir e no filtro "aguardando". */
  loteAtivo: boolean;
  selecionadas: ReadonlySet<string>;
  aoAlternar: (id: string) => void;
  aoSelecionarGrupo: (ids: readonly string[]) => void;
  desabilitado: boolean;
}

export function ListaPropostas({
  propostas,
  selecionadoId,
  loteAtivo,
  selecionadas,
  aoAlternar,
  aoSelecionarGrupo,
  desabilitado,
}: Props) {
  // Agrupamento por origem (evento/correlação), preservando a ordem do servidor.
  const grupos = useMemo(() => {
    const mapa = new Map<string, PropostaResumo[]>();
    for (const p of propostas) {
      const lista = mapa.get(p.grupoId);
      if (lista) lista.push(p);
      else mapa.set(p.grupoId, [p]);
    }
    return [...mapa.entries()];
  }, [propostas]);

  return (
    <div className="lista-central">
      {grupos.map(([grupoId, itens]) => {
        const elegiveis = itens.filter(elegivelParaLote);
        return (
          <section
            key={grupoId}
            className="grupo-origem"
            aria-label={`Origem: ${itens[0]?.titulo ?? ''}`}
          >
            <header className="grupo-origem-topo">
              <h2>{itens[0]?.titulo}</h2>
              {loteAtivo && elegiveis.length > 0 ? (
                <Botao
                  variante="secundario"
                  disabled={desabilitado}
                  onClick={() => aoSelecionarGrupo(elegiveis.map((p) => p.id))}
                >
                  Selecionar sem bloqueios ({elegiveis.length})
                </Botao>
              ) : null}
            </header>
            <ul className="propostas">
              {itens.map((p) => {
                const elegivel = elegivelParaLote(p);
                return (
                  <li key={p.id} className="proposta-linha">
                    {loteAtivo ? (
                      <input
                        type="checkbox"
                        className="proposta-caixa"
                        aria-label={`Selecionar para lote: ${nomeDaAcao(p.tipoAcao)}`}
                        checked={elegivel && selecionadas.has(p.id)}
                        disabled={desabilitado || !elegivel}
                        onChange={() => aoAlternar(p.id)}
                      />
                    ) : null}
                    <Link
                      para={`/central/proposta/${p.id}`}
                      className="proposta-corpo"
                      {...(selecionadoId === p.id ? { 'aria-current': 'true' as const } : {})}
                    >
                      <span className="proposta-titulo">{nomeDaAcao(p.tipoAcao)}</span>
                      <span className="nota">{nomeDoGuardiao(p.agenteId)}</span>
                      <span className="proposta-etiquetas">
                        <Etiqueta tom={TOM_DECISAO[p.estadoDecisao]}>
                          {ROTULO_DECISAO[p.estadoDecisao]}
                        </Etiqueta>
                        <Etiqueta tom={TOM_EXECUCAO[p.estadoExecucao]}>
                          Execução: {ROTULO_EXECUCAO[p.estadoExecucao]}
                        </Etiqueta>
                        {p.individual ? (
                          <Etiqueta tom="atencao">Decisão individual</Etiqueta>
                        ) : null}
                        {p.bloqueios.length > 0 ? (
                          <Etiqueta tom="critico">Com bloqueios</Etiqueta>
                        ) : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
