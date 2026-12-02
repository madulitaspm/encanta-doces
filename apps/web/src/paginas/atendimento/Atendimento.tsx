import { useMemo } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { criarValidadorOcorrencias } from '../../api/validadoresCompras';
import { criarValidadorPaginaPedidos } from '../../api/validadores03c';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { veDadosDeCliente, veTextoLivre } from '../../seguranca';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { PortaoProtecao } from '../comum/PortaoProtecao';
import { idCurto, rotuloEstadoPedido, rotuloModalidade } from '../comum/rotulos03c';
import { formatarData } from '../minha-empresa/periodo';

/** Pedidos que ainda pedem contato com o cliente (confirmar, avisar que ficou pronto, combinar entrega). */
const EM_ANDAMENTO = ['confirmado', 'em_producao', 'pronto'];

function PedidosEmAndamento() {
  const { sessao } = useSessaoAtiva();
  const cliente = veDadosDeCliente(sessao.perfil);
  const validar = useMemo(() => criarValidadorPaginaPedidos(sessao.perfil), [sessao.perfil]);
  const { estado, recarregar } = useConsulta('/api/pedidos?limite=200', validar);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando pedidos">
      {(pagina) => {
        const lista = pagina.itens
          .filter((p) => EM_ANDAMENTO.includes(p.estado))
          .sort((a, b) => a.dataEntregaPrevista.localeCompare(b.dataEntregaPrevista));
        return lista.length === 0 ? (
          <EstadoVazio>Nenhum pedido em andamento para acompanhar.</EstadoVazio>
        ) : (
          <Tabela
            legenda="Pedidos em andamento"
            linhas={lista}
            chave={(p) => p.id}
            colunas={[
              {
                id: 'p',
                titulo: 'Pedido',
                celula: (p) => (
                  <Link className="link-alvo" para={`/pedidos/${p.id}`}>
                    #{idCurto(p.id)}
                  </Link>
                ),
              },
              {
                id: 'e',
                titulo: 'Situação',
                celula: (p) => <Etiqueta>{rotuloEstadoPedido(p.estado)}</Etiqueta>,
              },
              {
                id: 'd',
                titulo: 'Entrega prevista',
                celula: (p) => formatarData(p.dataEntregaPrevista),
              },
              { id: 'm', titulo: 'Modalidade', celula: (p) => rotuloModalidade(p.modalidade) },
              ...(cliente
                ? [
                    {
                      id: 'c',
                      titulo: 'Cliente',
                      celula: (p: (typeof lista)[number]) => p.clienteNome ?? 'Não informado',
                    },
                    {
                      id: 'k',
                      titulo: 'Contato',
                      celula: (p: (typeof lista)[number]) => p.clienteContato ?? 'Não informado',
                    },
                  ]
                : []),
            ]}
          />
        );
      }}
    </Carga>
  );
}

function Ocorrencias() {
  const { sessao } = useSessaoAtiva();
  const livre = veTextoLivre(sessao.perfil);
  const validar = useMemo(() => criarValidadorOcorrencias(livre), [livre]);
  const { estado, recarregar } = useConsulta('/api/ocorrencias-entrega', validar);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando ocorrências">
      {(lista) =>
        lista.length === 0 ? (
          <EstadoVazio>Nenhuma ocorrência de entrega pendente.</EstadoVazio>
        ) : (
          <Tabela
            legenda="Ocorrências de entrega pendentes"
            linhas={lista}
            chave={(o) => o.id}
            colunas={[
              {
                id: 'p',
                titulo: 'Pedido',
                celula: (o) => (
                  <Link className="link-alvo" para={`/pedidos/${o.pedidoId}`}>
                    #{idCurto(o.pedidoId)}
                  </Link>
                ),
              },
              { id: 'd', titulo: 'Data', celula: (o) => formatarData(o.dataEfetiva) },
              ...(livre
                ? [
                    {
                      id: 'm',
                      titulo: 'Motivo',
                      celula: (o: (typeof lista)[number]) => o.motivo ?? '—',
                    },
                  ]
                : []),
            ]}
          />
        )
      }
    </Carga>
  );
}

/**
 * Atendimento: o que pede contato com o cliente hoje (pedidos em andamento e ocorrências de
 * entrega pendentes). Só leitura; mensagens ao cliente são rascunhos do Mensageiro e passam pela
 * Central. Nenhum canal externo é usado.
 */
export function Atendimento() {
  const { sessao } = useSessaoAtiva();
  return (
    <>
      <h1>Atendimento</h1>
      <p className="nota">
        Pedidos que ainda pedem contato e ocorrências de entrega por resolver.
        {pode(sessao, 'entradas:ler') ? (
          <>
            {' '}
            Para preparar uma mensagem ao cliente, fale com o{' '}
            <Link para="/conselho/atendimento">Mensageiro</Link>: ele só escreve rascunhos, e nada é
            enviado sem a sua decisão.
          </>
        ) : null}
      </p>
      <PortaoProtecao restrito={!veDadosDeCliente(sessao.perfil) || !veTextoLivre(sessao.perfil)}>
        <Secao titulo="Pedidos em andamento">
          <PedidosEmAndamento />
        </Secao>
        <Secao titulo="Ocorrências de entrega pendentes">
          <Ocorrencias />
        </Secao>
      </PortaoProtecao>
    </>
  );
}
