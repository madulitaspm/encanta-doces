import { useMemo, useState } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { criarValidadorPedidos } from '../../api/validadores03c';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Etiqueta } from '../../componentes/Etiqueta';
import { EstadoVazio } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { contarComLimite, rotuloContagem } from '../../formato/contagem';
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

const LIMITE = 500; // LIMIT de GET /api/pedidos

function Conteudo() {
  const { sessao } = useSessaoAtiva();
  const cliente = veDadosDeCliente(sessao.perfil);
  const validar = useMemo(() => criarValidadorPedidos(sessao.perfil), [sessao.perfil]);
  const { estado, recarregar } = useConsulta('/api/pedidos', validar);
  const [filtro, setFiltro] = useState('todos');

  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando pedidos">
      {(pedidos) => {
        const estados = [...new Set(pedidos.map((p) => p.estado))];
        const visiveis = filtro === 'todos' ? pedidos : pedidos.filter((p) => p.estado === filtro);
        const total = rotuloContagem(contarComLimite(pedidos.length, pedidos.length, LIMITE));
        return (
          <>
            <p className="nota">
              {total} pedido(s) recebido(s).{' '}
              {pedidos.length >= LIMITE
                ? `A consulta devolve no máximo ${LIMITE}: pode haver mais. `
                : ''}
              Somente leitura: pedidos nascem pela Central de aprovações.
            </p>
            <div className="campo">
              <label htmlFor="filtro-pedidos">Mostrar pedidos</label>
              <select
                id="filtro-pedidos"
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
              >
                <option value="todos">Todos</option>
                {estados.map((e) => (
                  <option key={e} value={e}>
                    {rotuloEstadoPedido(e)}
                  </option>
                ))}
              </select>
            </div>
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
                  { id: 'origem', titulo: 'Origem', celula: (p) => rotuloOrigemPedido(p.origem) },
                  { id: 'pedido', titulo: 'Pedido em', celula: (p) => formatarData(p.dataPedido) },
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
          </>
        );
      }}
    </Carga>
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
