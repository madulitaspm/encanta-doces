import { CartaoIndicador } from '../../../componentes/CartaoIndicador';
import { EstadoCarregando, EstadoErro, SemInformacao } from '../../../componentes/estados';
import { contarComLimite, rotuloContagem } from '../../../formato/contagem';
import { formatarCentavos } from '../../../formato/centavos';
import type { AlertaEstoque, IndicadoresPeriodo } from '../../../api/validadores';
import { type Carga, type PedidosAbertos, type ProducoesLidas } from './dados';
import { ErroNoPainel, SecaoPainel } from './SecaoPainel';

const LIMITE_PRODUCOES = 200;

function Estado<T>({
  carga,
  rotulo,
  erroEm,
}: {
  carga: Carga<T>;
  rotulo: string;
  erroEm?: string;
}) {
  if (carga.tipo === 'erro')
    return erroEm !== undefined ? (
      <ErroNoPainel onde={erroEm} />
    ) : (
      <EstadoErro erro={carga.erro} aoTentarDeNovo={carga.recarregar} />
    );
  return <EstadoCarregando rotulo={rotulo} />;
}

/** Pedidos com entrega prevista para hoje (pedidos ainda não entregues). Sem nome de cliente. */
export const pedidosDeHoje = (p: PedidosAbertos, hoje: string) =>
  p.itens.filter((x) => x.dataEntregaPrevista === hoje);
export const pedidosAtrasados = (p: PedidosAbertos, hoje: string) =>
  p.itens.filter((x) => x.dataEntregaPrevista < hoje);

export function CartaoPedidosHoje({ carga, hoje }: { carga: Carga<PedidosAbertos>; hoje: string }) {
  return (
    <CartaoIndicador titulo="Pedidos hoje" icone="calendario" fonte="Pedidos (/api/pedidos)">
      {carga.tipo !== 'ok' ? (
        <Estado carga={carga} rotulo="Carregando pedidos" />
      ) : (
        <>
          <p className="cartao-valor">
            {pedidosDeHoje(carga.dados, hoje).length}
            {carga.dados.parcial ? '+' : ''}
          </p>
          <p className="nota">
            Com entrega prevista para hoje, ainda não entregues.
            {carga.dados.parcial ? ' A consulta é limitada: pode haver mais.' : ''}
          </p>
        </>
      )}
    </CartaoIndicador>
  );
}

export function CartaoProducaoAndamento({ carga }: { carga: Carga<ProducoesLidas> }) {
  if (carga.tipo !== 'ok')
    return (
      <CartaoIndicador
        titulo="Produção em andamento"
        icone="panela"
        fonte="Produções (/api/producoes)"
      >
        <Estado carga={carga} rotulo="Carregando produção" />
      </CartaoIndicador>
    );
  const planejadas = carga.dados.itens.filter((p) => p.estado === 'planejada').length;
  const contagem = contarComLimite(carga.dados.itens.length, planejadas, LIMITE_PRODUCOES);
  const rotulo = rotuloContagem(contagem);
  return (
    <CartaoIndicador
      titulo="Produção em andamento"
      icone="panela"
      fonte="Produções (/api/producoes)"
    >
      <p className="cartao-valor">
        {rotulo === null ? <SemInformacao motivo="consulta no limite" /> : rotulo}
      </p>
      <p className="nota">Produções planejadas que ainda não foram realizadas.</p>
    </CartaoIndicador>
  );
}

export function CartaoFaturamentoMes({
  carga,
  periodo,
}: {
  carga: Carga<IndicadoresPeriodo>;
  periodo: string;
}) {
  return (
    <CartaoIndicador
      titulo="Faturamento do mês"
      icone="grafico"
      fonte="Indicadores (/api/indicadores), calculados sem IA"
    >
      {carga.tipo !== 'ok' ? (
        <Estado carga={carga} rotulo="Carregando faturamento" erroEm="Indicadores do período" />
      ) : (
        <>
          <p className="cartao-valor">
            {formatarCentavos(carga.dados.faturamento.liquidoCentavos)}
          </p>
          <p className="nota">Faturamento líquido de {periodo}. O servidor calcula o valor.</p>
        </>
      )}
    </CartaoIndicador>
  );
}

export function ResumoDia({ children }: { children: React.ReactNode }) {
  return (
    <SecaoPainel
      titulo="Resumo do dia"
      className="painel-resumo painel-kpis"
      fonte="Pedidos, produções e indicadores do servidor (somente leitura)"
    >
      <div className="grade-resumo">{children}</div>
    </SecaoPainel>
  );
}

export function CartaoEstoqueValidade({ carga }: { carga: Carga<AlertaEstoque[]> }) {
  const titulo = 'Estoque e validade';
  const icone = 'caixa' as const;
  const fonte = 'Alertas de validade (/api/alertas)';
  if (carga.tipo !== 'ok')
    return (
      <CartaoIndicador titulo={titulo} icone={icone} fonte={fonte}>
        <Estado carga={carga} rotulo="Carregando alertas de validade" />
      </CartaoIndicador>
    );
  const n = carga.dados.length;
  return (
    <CartaoIndicador titulo={titulo} icone={icone} fonte={fonte}>
      <p className="cartao-valor">{n}</p>
      <p className="nota">
        {n === 0
          ? 'Nenhum alerta de validade aberto.'
          : n === 1
            ? 'Alerta de validade aberto. Veja em Estoque.'
            : 'Alertas de validade abertos. Veja em Estoque.'}
      </p>
    </CartaoIndicador>
  );
}

const ESTADOS_ANDAMENTO = ['confirmado', 'em_producao', 'pronto'];

export function CartaoPedidosEmAndamento({ carga }: { carga: Carga<PedidosAbertos> }) {
  const titulo = 'Pedidos em andamento';
  const icone = 'sacola' as const;
  const fonte = 'Pedidos (/api/pedidos)';
  if (carga.tipo !== 'ok')
    return (
      <CartaoIndicador titulo={titulo} icone={icone} fonte={fonte}>
        <Estado carga={carga} rotulo="Carregando pedidos" />
      </CartaoIndicador>
    );
  const n = carga.dados.itens.filter((p) => ESTADOS_ANDAMENTO.includes(p.estado)).length;
  return (
    <CartaoIndicador titulo={titulo} icone={icone} fonte={fonte}>
      <p className="cartao-valor">
        {n}
        {carga.dados.parcial ? '+' : ''}
      </p>
      <p className="nota">
        Confirmados, em produção ou prontos.
        {carga.dados.parcial ? ' A consulta é limitada: pode haver mais.' : ''}
      </p>
    </CartaoIndicador>
  );
}
