import { useConsulta } from '../../api/useConsulta';
import { validarConsumoIA, type LinhaConsumoIA } from '../../api/validadores03e';
import { Carga } from '../../componentes/Carga';
import { DetalheTecnico } from '../../componentes/DetalheTecnico';
import { Secao } from '../../componentes/Secao';
import { apresentacaoDe } from '../conselho/guardioes';

const num = (n: number) => n.toLocaleString('pt-BR');

function Tabela({ titulo, linhas }: { titulo: string; linhas: LinhaConsumoIA[] }) {
  return (
    <table className="tabela-dados">
      <caption>{titulo}</caption>
      <thead>
        <tr>
          <th scope="col">Item</th>
          <th scope="col">Respostas</th>
          <th scope="col">Tokens medidos (entrada / saída)</th>
          <th scope="col">Neurons (estimados)</th>
        </tr>
      </thead>
      <tbody>
        {linhas.map((l) => (
          <tr key={l.rotulo}>
            <td>{l.rotulo}</td>
            <td>{num(l.respostas)}</td>
            <td>
              {num(l.tokensEntrada)} / {num(l.tokensSaida)}
            </td>
            <td>{num(l.neuronsEstimados)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Consumo da inteligência artificial do dia (UTC), só para quem pode ler a auditoria. Diferencia o que
 * o modelo MEDIU (tokens) do que é CALCULADO (neurons = tokens × taxa) e do que é RESERVADO (pior caso
 * de chamadas em andamento). Só conta esta aplicação: outros usos da conta Cloudflare não aparecem aqui.
 */
export function ConsumoIA() {
  const { estado, recarregar } = useConsulta('/api/agentes/consumo', validarConsumoIA);
  // Sem permissão (403) a seção simplesmente não existe para quem não é a proprietária.
  if (estado.tipo === 'erro' && estado.erro.status === 403) return null;
  return (
    <Secao titulo="Consumo da inteligência artificial">
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando consumo de IA">
        {(c) => {
          const saldo = Math.max(0, c.limiteNeurons - c.globalNeuronsReservados);
          const renova = new Date(c.renovaEm).toLocaleString('pt-BR', {
            dateStyle: 'short',
            timeStyle: 'short',
          });
          return (
            <>
              {c.limiteNeurons === 0 ? (
                <p role="status">
                  A inteligência artificial não está habilitada neste ambiente: nada é consumido.
                </p>
              ) : null}
              <dl className="lista-definicao">
                <div>
                  <dt>Limite diário desta aplicação</dt>
                  <dd>{num(c.limiteNeurons)} neurons</dd>
                </div>
                <div>
                  <dt>Usado hoje (calculado)</dt>
                  <dd>{num(c.globalNeuronsEstimados)} neurons</dd>
                </div>
                <div>
                  <dt>Reservado, contando chamadas em andamento</dt>
                  <dd>{num(c.globalNeuronsReservados)} neurons</dd>
                </div>
                <div>
                  <dt>Saldo restante hoje</dt>
                  <dd>{num(saldo)} neurons</dd>
                </div>
                <div>
                  <dt>Chamadas hoje</dt>
                  <dd>
                    {num(c.globalChamadas)} de {num(c.limiteChamadas)}
                  </dd>
                </div>
                <div>
                  <dt>Franquia renova em</dt>
                  <dd>{renova} (meia-noite UTC)</dd>
                </div>
              </dl>
              <p className="nota">
                Tokens são medidos pelo modelo; neurons são calculados a partir deles (estimativa).
                O painel da Cloudflare mostra o consumo total da conta, que inclui outros sistemas:
                o limite acima é deliberadamente menor que a franquia gratuita de 10.000 por dia.
              </p>
              {c.porGuardiao.length > 0 ? (
                <Tabela
                  titulo="Por Guardião (hoje)"
                  linhas={c.porGuardiao.map((g) => ({
                    ...g,
                    rotulo: apresentacaoDe(g.rotulo)?.nome ?? g.rotulo,
                  }))}
                />
              ) : (
                <p className="nota">Nenhuma resposta de Guardião hoje.</p>
              )}
              {c.porReuniao.length > 0 ? (
                <Tabela
                  titulo="Por reunião da Tábula (hoje)"
                  linhas={c.porReuniao.map((r) => ({
                    ...r,
                    rotulo: `Reunião ${r.rotulo.slice(0, 8)}`,
                  }))}
                />
              ) : null}
              <DetalheTecnico>
                Fonte: Consumo da IA (/api/agentes/consumo) · modelo {c.modelo ?? 'nenhum'}
              </DetalheTecnico>
            </>
          );
        }}
      </Carga>
    </Secao>
  );
}
