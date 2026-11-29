import { EstadoSemPermissao } from '../componentes/estados';
import { Central } from '../paginas/central/Central';
import { FaseFutura, NaoEncontrada } from '../paginas/FaseFutura';
import { MinhaEmpresa } from '../paginas/minha-empresa/MinhaEmpresa';
import { Preferencias } from '../paginas/Preferencias';
import { Sessao } from '../paginas/Sessao';
import { useSessaoAtiva } from '../sessao/SessaoProvider';
import { decidirAcesso, encontrarRota } from './rotas';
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
    case 'sessao':
      return <Sessao />;
    case 'preferencias':
      return <Preferencias />;
    default:
      return <FaseFutura rota={rota} />;
  }
}
