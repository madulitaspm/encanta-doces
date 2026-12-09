import { useMemo, useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { useMaisPaginas } from '../../api/useMaisPaginas';
import { criarValidadorPaginaPedidos } from '../../api/validadores03c';
import { Link } from '../../app/roteador';
import { Botao } from '../../componentes/Botao';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { EstadoVazio } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { veDadosDeCliente } from '../../seguranca';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { PortaoProtecao } from '../comum/PortaoProtecao';
import {
  idCurto,
  rotuloEstadoPedido,
  rotuloModalidade,
  rotuloOrigemPedido,
} from '../comum/rotulos03c';
import { formatarData } from '../minha-empresa/periodo';
import { AtalhosDeRegistro } from '../comum/AtalhosDeRegistro';
import { AbasDeRota } from '../comum/AbasDeRota';
import { ResumoDaTela } from '../../componentes/ResumoDaTela';
import { useAgora } from '../../app/relogio';
import { dataNoFuso } from '../minha-empresa/periodo';
import { usePedidosAbertos } from '../minha-empresa/painel/dados';
import { CartaoPedidosEmAndamento, CartaoPedidosHoje } from '../minha-empresa/painel/Resumo';

const TAMANHO_PAGINA = 50;
/** Estados do pedido (migração 0008). O filtro vai ao servidor: total e páginas respeitam o filtro. */
const ESTADOS_PEDIDO = [
  'rascunho',
  'confirmado',
  'em_producao',
  'pronto',
  'entregue',
  'encerrado',
  'cancelado',
  'devolvido',
] as const;

function Conteudo() {
  const { sessao } = useSessaoAtiva();
  const cliente = veDadosDeCliente(sessao.perfil);
  const validar = useMemo(() => criarValidadorPaginaPedidos(sessao.perfil), [sessao.perfil]);
  const [filtro, setFiltro] = useState('todos');
  const caminho = `/api/pedidos?limite=${TAMANHO_PAGINA}${filtro === 'todos' ? '' : `&estado=${filtro}`}`;
  const { estado, recarregar } = useConsulta(caminho, validar);
  const primeira = estado.tipo === 'ok' ? estado.dados : null;
  const mais = useMaisPaginas(caminho, primeira, validar);
  const agora = useAgora();
  const [hoje] = useState(() => dataNoFuso(agora(), sessao.fuso));
  const abertos = usePedidosAbertos(true);

  return (
    <>
      {abertos.tipo === 'ok' ? (
        <ResumoDaTela rotulo="Resumo dos pedidos">
          <CartaoPedidosEmAndamento carga={abertos} />
          <CartaoPedidosHoje carga={abertos} hoje={hoje} />
        </ResumoDaTela>
      ) : null}
      <AbasDeRota
        rotulo="Áreas de pedidos e vendas"
        atual="/pedidos"
        abas={[
          { para: '/pedidos', titulo: 'Pedidos' },
          { para: '/vendas', titulo: 'Vendas' },
        ]}
      />
      <AtalhosDeRegistro rotulo="Registrar em pedidos" ids={['pedido', 'entrega', 'recebimento']} />
      <div className="campo">
        <label htmlFor="filtro-pedidos">Mostrar pedidos</label>
        <select id="filtro-pedidos" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="todos">Todos</option>
          {ESTADOS_PEDIDO.map((e) => (
            <option key={e} value={e}>
              {rotuloEstadoPedido(e)}
            </option>
          ))}
        </select>
      </div>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando pedidos">
        {(pagina) => {
          const visiveis = [...pagina.itens, ...mais.itens];
          return (
            <>
              <p className="nota" aria-live="polite">
                {pagina.total !== null
                  ? `Mostrando ${visiveis.length} de ${pagina.total} pedido(s)${filtro === 'todos' ? '' : ' neste estado'}.`
                  : `${visiveis.length} pedido(s) recebido(s).`}{' '}
                Novos pedidos entram pela Central de aprovações.
              </p>
              {visiveis.length === 0 ? (
                <EstadoVazio>
                  Nenhum pedido {filtro === 'todos' ? 'registrado' : 'neste estado'}.
                </EstadoVazio>
              ) : (
                <Tabela
                  legenda="Pedidos"
                  linhas={visiveis}
                  chave={(p) => p.id}
                  colunas={[
                    {
                      id: 'id',
                      titulo: 'Pedido',
                      celula: (p) => (
                        <Link className="link-alvo" para={`/pedidos/${p.id}`}>
                          #{idCurto(p.id)}
                        </Link>
                      ),
                    },
                    {
                      id: 'estado',
                      titulo: 'Estado',
                      celula: (p) => <Etiqueta>{rotuloEstadoPedido(p.estado)}</Etiqueta>,
                    },
                    {
                      id: 'origem',
                      titulo: 'Origem',
                      celula: (p) => rotuloOrigemPedido(p.origem),
                    },
                    {
                      id: 'pedido',
                      titulo: 'Pedido em',
                      celula: (p) => formatarData(p.dataPedido),
                    },
                    {
                      id: 'entrega',
                      titulo: 'Entrega prevista',
                      celula: (p) => formatarData(p.dataEntregaPrevista),
                    },
                    {
                      id: 'mod',
                      titulo: 'Modalidade',
                      celula: (p) => rotuloModalidade(p.modalidade),
                    },
                    ...(cliente
                      ? [
                          {
                            id: 'cli',
                            titulo: 'Cliente',
                            celula: (p: (typeof visiveis)[number]) =>
                              p.clienteNome ?? 'Não informado',
                          },
                        ]
                      : []),
                  ]}
                />
              )}
              {mais.erro ? (
                <p className="campo-erro" role="alert">
                  Não foi possível carregar mais pedidos. Tente de novo.
                </p>
              ) : null}
              {mais.temMais ? (
                <p>
                  <Botao
                    variante="secundario"
                    disabled={mais.carregando}
                    onClick={() => mais.carregarMais()}
                  >
                    {mais.carregando ? 'Carregando…' : 'Carregar mais pedidos'}
                  </Botao>
                </p>
              ) : null}
            </>
          );
        }}
      </Carga>
    </>
  );
}

/** Lista de pedidos (03C). Para Produção, só abre em ambiente de dados fictícios (N4/N6 pendentes). */
export function Pedidos() {
  const { sessao } = useSessaoAtiva();
  return (
    <>
      <h1>Pedidos</h1>
      <PortaoProtecao restrito={!veDadosDeCliente(sessao.perfil)}>
        <Conteudo />
      </PortaoProtecao>
    </>
  );
}
