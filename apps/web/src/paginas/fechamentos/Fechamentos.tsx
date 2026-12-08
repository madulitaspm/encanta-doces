import { useMemo } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { validarFechamentos, type FechamentoResumo } from '../../api/validadoresConclusao';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { EstadoVazio } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { ComparacaoFechamentos } from './ComparacaoFechamentos';
import { formatarData, formatarInstante } from '../minha-empresa/periodo';

export const rotuloPeriodicidade = (p: string) => (p === 'semanal' ? 'Semana' : 'Mês');

/** Agrupa as versões do mesmo período (revisões preservam o histórico; a mais nova é a vigente). */
function agrupar(lista: FechamentoResumo[]) {
  const por = new Map<string, FechamentoResumo[]>();
  for (const f of lista) {
    const k = `${f.periodicidade}|${f.inicio}`;
    por.set(k, [...(por.get(k) ?? []), f]);
  }
  return [...por.values()].map((v) => v.sort((a, b) => b.numero - a.numero));
}

/**
 * Fechamentos semanais e mensais aprovados pela Central, com todo o histórico de revisões. Só
 * leitura: o servidor prepara, a proprietária aprova na Central; nada é recalculado aqui.
 */
export function Fechamentos() {
  const { estado, recarregar } = useConsulta('/api/fechamentos', validarFechamentos);
  return (
    <>
      <h1>Fechamentos</h1>
      <p className="nota">
        Fechamentos semanais e mensais preparados pelo sistema e aprovados na{' '}
        <Link para="/central">Central de aprovações</Link>. Cada revisão guarda o resultado
        anterior; nada é apagado. Lucro e margem aguardam a configuração dos parâmetros financeiros.
      </p>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando fechamentos">
        {(lista) => <Corpo lista={lista} />}
      </Carga>
    </>
  );
}

function Corpo({ lista }: { lista: FechamentoResumo[] }) {
  const grupos = useMemo(() => agrupar(lista), [lista]);
  const { sessao } = useSessaoAtiva();
  if (lista.length === 0)
    return (
      <EstadoVazio>
        Nenhum fechamento aprovado ainda. O sistema prepara o fechamento da semana e do mês quando
        há registros no período; ele aparece aqui depois da sua aprovação.
      </EstadoVazio>
    );
  return (
    <>
      <Tabela
        legenda="Fechamentos por período"
        linhas={grupos}
        chave={(g) => g[0]!.id}
        colunas={[
          {
            id: 'p',
            titulo: 'Período',
            celula: (g) => (
              <Link className="link-alvo" para={`/fechamentos/detalhe/${g[0]!.id}`}>
                {rotuloPeriodicidade(g[0]!.periodicidade)} {formatarData(g[0]!.inicio)} a{' '}
                {formatarData(g[0]!.fim)}
              </Link>
            ),
          },
          {
            id: 's',
            titulo: 'Situação',
            celula: (g) =>
              g[0]!.completo ? (
                <Etiqueta>Completo</Etiqueta>
              ) : (
                <Etiqueta tom="neutro">Incompleto · {g[0]!.pendencias} pendência(s)</Etiqueta>
              ),
          },
          {
            id: 'v',
            titulo: 'Versão vigente',
            celula: (g) => `nº ${g[0]!.numero}${g.length > 1 ? ` (${g.length} versões)` : ''}`,
          },
          {
            id: 'c',
            titulo: 'Aprovado em',
            celula: (g) => formatarInstante(g[0]!.criadoEm, g[0]!.fuso),
          },
        ]}
      />
      {pode(sessao, 'financeiro:ler') && lista.length > 1 ? (
        <ComparacaoFechamentos lista={lista} />
      ) : null}
    </>
  );
}
