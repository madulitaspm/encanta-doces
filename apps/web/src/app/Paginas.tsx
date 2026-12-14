import { EstadoSemPermissao } from '../componentes/estados';
import { Atelie } from '../paginas/atelie/Atelie';
import { Caderneta } from '../paginas/caderneta/Caderneta';
import { Central } from '../paginas/central/Central';
import { ContaDetalhe, TituloDetalhe } from '../paginas/financeiro/FinanceiroDetalhes';
import { Financeiro } from '../paginas/financeiro/Financeiro';
import { PedidoDetalhe } from '../paginas/pedidos/PedidoDetalhe';
import { Conselho } from '../paginas/conselho/Conselho';
import { Informar } from '../paginas/informar/Informar';
import { Pedidos } from '../paginas/pedidos/Pedidos';
import { ProducaoDetalhe } from '../paginas/producao/Producoes';
import { Operacao } from '../paginas/producao/Operacao';
import { ReceitaDetalhe, Receitas } from '../paginas/receitas/Receitas';
import { Estoque, LoteDetalhe } from '../paginas/estoque/Estoque';
import { Atendimento } from '../paginas/atendimento/Atendimento';
import { Conteudo } from '../paginas/conteudo/Conteudo';
import { Usuarios } from '../paginas/usuarios/Usuarios';
import { Memoria } from '../paginas/memoria/Memoria';
import { Materiais } from '../paginas/materiais/Materiais';
import { EstudioDeCopy } from '../paginas/copy/EstudioDeCopy';
import { Comercial } from '../paginas/comercial/Comercial';
import { Metas } from '../paginas/metas/Metas';
import { Tabula } from '../paginas/tabula/Tabula';
import { Vendas } from '../paginas/vendas/Vendas';
import { Fechamentos } from '../paginas/fechamentos/Fechamentos';
import { FechamentoDetalhe } from '../paginas/fechamentos/FechamentoDetalhe';
import { Compras } from '../paginas/compras/Compras';
import { CompraDetalhe } from '../paginas/compras/CompraDetalhe';
import { Planner } from '../paginas/planner/Planner';
import { Precificacao } from '../paginas/precificacao/Precificacao';
import { FaseFutura, NaoEncontrada } from '../paginas/FaseFutura';
import { MinhaEmpresa } from '../paginas/minha-empresa/MinhaEmpresa';
import { Preferencias } from '../paginas/Preferencias';
import { Sessao } from '../paginas/Sessao';
import { useSessaoAtiva } from '../sessao/SessaoProvider';
import { decidirAcesso, encontrarRota, parametroDaRota } from './rotas';
import { useCaminho } from './roteador';

/**
 * Decide o que mostrar para o endereço atual. A permissão é checada ANTES de montar a tela: uma
 * rota restrita digitada na barra de endereço mostra "Sem permissão" e nenhuma requisição é feita
 * (a tela restrita nem chega a ser montada). O nome da área restrita não é revelado.
 */
export function Paginas() {
  const { sessao } = useSessaoAtiva();
  const caminho = useCaminho();
  const acesso = decidirAcesso(caminho, sessao);
  const rota = encontrarRota(caminho);
  const id = parametroDaRota(caminho);

  if (acesso === 'inexistente' || !rota) return <NaoEncontrada />;
  if (acesso === 'negado')
    return (
      <>
        <h1>Sem permissão</h1>
        <EstadoSemPermissao />
      </>
    );
  switch (rota.id) {
    case 'minha-empresa':
      return <MinhaEmpresa />;
    case 'central':
    case 'central-proposta':
      return <Central />;
    case 'pedidos':
      return <Pedidos />;
    case 'pedido':
      return <PedidoDetalhe key={id} id={id ?? ''} />;
    case 'financeiro':
      return <Financeiro />;
    case 'conta':
      return <ContaDetalhe key={id} id={id ?? ''} />;
    case 'titulo':
      return <TituloDetalhe key={id} id={id ?? ''} />;
    case 'receitas':
      return <Receitas />;
    case 'receita':
      return <ReceitaDetalhe key={id} id={id ?? ''} />;
    case 'producao':
      return <Operacao />;
    case 'producao-detalhe':
      return <ProducaoDetalhe key={id} id={id ?? ''} />;
    case 'atendimento':
      return <Atendimento />;
    case 'usuarios':
      return <Usuarios />;
    case 'memoria':
      return <Memoria />;
    case 'materiais':
      return <Materiais />;
    case 'atelie':
      return <Atelie />;
    case 'caderneta':
      return <Caderneta />;
    case 'metas':
      return <Metas />;
    case 'copy':
      return <EstudioDeCopy />;
    case 'comercial':
      return <Comercial />;
    case 'conteudo':
      return <Conteudo />;
    case 'tabula':
      return <Tabula />;
    case 'vendas':
      return <Vendas />;
    case 'compras':
      return <Compras />;
    case 'compra':
      return <CompraDetalhe key={id} id={id ?? ''} />;
    case 'fechamentos':
      return <Fechamentos />;
    case 'fechamento':
      return <FechamentoDetalhe key={id} id={id ?? ''} />;
    case 'planner':
      return <Planner />;
    case 'precificacao':
      return <Precificacao />;
    case 'estoque':
      return <Estoque />;
    case 'lote':
      return <LoteDetalhe key={id} id={id ?? ''} />;
    case 'conselho':
      return <Conselho />;
    case 'conselho-sala':
      return <Conselho salaDaUrl={id ?? ''} />;
    case 'informar':
      return <Informar />;
    case 'sessao':
      return <Sessao />;
    case 'preferencias':
      return <Preferencias />;
    default:
      return <FaseFutura rota={rota} />;
  }
}
