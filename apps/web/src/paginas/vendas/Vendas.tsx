import { useMemo } from 'react';
import { useConsulta } from '../../api/useConsulta';
import { criarValidadorPaginaPedidos } from '../../api/validadores03c';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { Tabela } from '../../componentes/Tabela';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { rotuloEstadoPedido } from '../comum/rotulos03c';
import { AbasDeRota } from '../comum/AbasDeRota';

const LIMITE = 200;
/** Ordem do caminho do pedido (do primeiro contato à entrega); cancelado/devolvido ao final. */
const ORDEM = [
  'rascunho',
  'confirmado',
  'em_producao',
  'pronto',
  'entregue',
  'encerrado',
  'cancelado',
  'devolvido',
] as const;

interface Contagem {
  rotulo: string;
  quantidade: number;
}

function contar(valores: readonly string[], ordem?: readonly string[]): Contagem[] {
  const mapa = new Map<string, number>();
  for (const v of valores) mapa.set(v, (mapa.get(v) ?? 0) + 1);
  const chaves = ordem
    ? [...ordem.filter((k) => mapa.has(k)), ...[...mapa.keys()].filter((k) => !ordem.includes(k))]
    : [...mapa.keys()].sort();
  return chaves.map((k) => ({ rotulo: k, quantidade: mapa.get(k) ?? 0 }));
}

/**
 * Vendas: visão por contagem dos pedidos já registrados (funil por situação e por canal). Valores
 * em dinheiro NÃO são calculados aqui: faturamento e caixa ficam no Financeiro (servidor).
 */
export function Vendas() {
  const { sessao } = useSessaoAtiva();
  const validar = useMemo(() => criarValidadorPaginaPedidos(sessao.perfil), [sessao.perfil]);
  const { estado, recarregar } = useConsulta(`/api/pedidos?limite=${LIMITE}`, validar);
  return (
    <>
      <h1>Vendas</h1>
      <AbasDeRota
        rotulo="Áreas de pedidos e vendas"
        atual="/vendas"
        abas={[
          { para: '/pedidos', titulo: 'Pedidos' },
          { para: '/vendas', titulo: 'Vendas' },
        ]}
      />
      <p className="nota">
        Veja combos, recompra e ritmo contra a meta na{' '}
        <Link para="/comercial">inteligência comercial</Link>.
      </p>
      <p className="nota">
        Quantos pedidos há em cada situação e por onde chegaram. Valores e faturamento estão no{' '}
        <Link para="/financeiro">Financeiro</Link>; o detalhe de cada pedido, em{' '}
        <Link para="/pedidos">Pedidos</Link>. Ideias de promoção e metas: converse com o{' '}
        <Link para="/conselho/vendas">Estrategista</Link>.
      </p>
      <Carga estado={estado} recarregar={recarregar} rotulo="Carregando pedidos">
        {(pagina) => {
          const todos = pagina.itens;
          if (todos.length === 0) return <EstadoVazio>Nenhum pedido registrado ainda.</EstadoVazio>;
          const porEstado = contar(
            todos.map((p) => p.estado),
            ORDEM,
          ).map((c) => ({ ...c, rotulo: rotuloEstadoPedido(c.rotulo) }));
          const porCanal = contar(todos.map((p) => p.canal ?? 'Sem canal informado'));
          const parcial = pagina.total !== null && pagina.total > todos.length;
          return (
            <>
              {parcial ? (
                <p className="nota" role="status">
                  Contagem dos {todos.length} pedidos mais recentes de {pagina.total}.
                </p>
              ) : (
                <p className="nota">Total: {todos.length} pedido(s).</p>
              )}
              <Secao titulo="Pedidos por situação">
                <Tabela
                  legenda="Pedidos por situação"
                  linhas={porEstado}
                  chave={(c) => c.rotulo}
                  colunas={[
                    { id: 's', titulo: 'Situação', celula: (c) => c.rotulo },
                    { id: 'q', titulo: 'Pedidos', numerica: true, celula: (c) => c.quantidade },
                  ]}
                />
              </Secao>
              <Secao titulo="Pedidos por canal">
                <Tabela
                  legenda="Pedidos por canal"
                  linhas={porCanal}
                  chave={(c) => c.rotulo}
                  colunas={[
                    { id: 'c', titulo: 'Canal', celula: (c) => c.rotulo },
                    { id: 'q', titulo: 'Pedidos', numerica: true, celula: (c) => c.quantidade },
                  ]}
                />
              </Secao>
            </>
          );
        }}
      </Carga>
    </>
  );
}
