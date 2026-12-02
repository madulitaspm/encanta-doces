import { Link } from '../../../app/roteador';
import { Etiqueta } from '../../../componentes/Etiqueta';
import { EstadoVazio } from '../../../componentes/estados';
import { rotuloEstadoPedido, idCurto, rotuloEstadoProducao } from '../../comum/rotulos03c';
import type { Carga, PedidosAbertos, ProducoesLidas } from './dados';
import { ComCarga, SecaoPainel } from './SecaoPainel';
import { pedidosAtrasados, pedidosDeHoje } from './Resumo';

const MOSTRAR = 6;

/** Pedidos do dia: número, estado e modalidade. Nome de cliente e observações NÃO entram aqui. */
export function PedidosDoDia({ carga, hoje }: { carga: Carga<PedidosAbertos>; hoje: string }) {
  return (
    <SecaoPainel titulo="Pedidos do dia" fonte="Pedidos (/api/pedidos)">
      <ComCarga carga={carga} rotulo="Carregando pedidos do dia">
        {(p) => {
          const deHoje = pedidosDeHoje(p, hoje);
          const atrasados = pedidosAtrasados(p, hoje);
          return (
            <>
              {deHoje.length === 0 ? (
                <EstadoVazio>
                  {p.parcial
                    ? 'Nenhum pedido de hoje entre os recebidos (a consulta é limitada).'
                    : 'Nenhum pedido com entrega prevista para hoje.'}
                </EstadoVazio>
              ) : (
                <ul className="lista-painel">
                  {deHoje.slice(0, MOSTRAR).map((x) => (
                    <li key={x.id}>
                      <Link className="link-alvo" para={`/pedidos/${x.id}`}>
                        Pedido #{idCurto(x.id)}
                      </Link>
                      <Etiqueta>{rotuloEstadoPedido(x.estado)}</Etiqueta>
                      <span className="nota">
                        {x.modalidade === 'entrega' ? 'Entrega' : 'Retirada'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {deHoje.length > MOSTRAR ? (
                <p className="nota">
                  Mostrando {MOSTRAR} de {deHoje.length}.{' '}
                  <Link para="/pedidos">Ver todos os pedidos</Link>
                </p>
              ) : null}
              {atrasados.length > 0 ? (
                <p className="nota">
                  <strong>
                    {atrasados.length}
                    {p.parcial ? '+' : ''} {atrasados.length === 1 ? 'pedido' : 'pedidos'}
                  </strong>{' '}
                  com entrega prevista antes de hoje e ainda sem entrega registrada.
                </p>
              ) : null}
            </>
          );
        }}
      </ComCarga>
    </SecaoPainel>
  );
}

export function ProducaoDoDia({ carga, hoje }: { carga: Carga<ProducoesLidas>; hoje: string }) {
  return (
    <SecaoPainel titulo="Produção" fonte="Produções (/api/producoes)">
      <ComCarga carga={carga} rotulo="Carregando produção">
        {(p) => {
          const planejadas = p.itens.filter((x) => x.estado === 'planejada');
          const deHoje = planejadas.filter((x) => x.dataPlanejada === hoje);
          return (
            <>
              {deHoje.length === 0 ? (
                <EstadoVazio>
                  {p.parcial
                    ? 'Nenhuma produção de hoje entre as recebidas (a consulta é limitada).'
                    : 'Nenhuma produção planejada para hoje.'}
                </EstadoVazio>
              ) : (
                <ul className="lista-painel">
                  {deHoje.slice(0, MOSTRAR).map((x) => (
                    <li key={x.id}>
                      <Link className="link-alvo" para={`/producao/${x.id}`}>
                        Produção #{idCurto(x.id)}
                      </Link>
                      <Etiqueta>{rotuloEstadoProducao(x.estado)}</Etiqueta>
                      <span className="nota">
                        {x.unidadesPlanejadas === null
                          ? 'unidades não informadas'
                          : `${x.unidadesPlanejadas} un. planejadas`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {planejadas.length > deHoje.length ? (
                <p className="nota">
                  Outras {planejadas.length - deHoje.length} planejadas para outras datas
                  {planejadas.some((x) => x.dataPlanejada === null)
                    ? ' (algumas sem data definida)'
                    : ''}
                  . <Link para="/producao">Ver produção</Link>
                </p>
              ) : null}
            </>
          );
        }}
      </ComCarga>
    </SecaoPainel>
  );
}
