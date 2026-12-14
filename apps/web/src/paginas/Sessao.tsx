import { Aparelhos } from '../acesso/Aparelhos';
import { Etiqueta } from '../componentes/Etiqueta';
import { useSessaoAtiva } from '../sessao/SessaoProvider';
import { ReivindicarFundadora } from '../ambientes/ReivindicarFundadora';
import { NomeExibicao } from './NomeExibicao';
import { Suporte } from './Suporte';

const ROTULO = {
  proprietaria: 'Proprietária',
  producao: 'Produção',
  atendimento: 'Atendimento',
  marketing: 'Marketing',
} as const;

/** Mostra o que o servidor informou sobre a sessão (para conferência e auditoria). */
export function Sessao() {
  const { sessao } = useSessaoAtiva();
  return (
    <>
      <h1>Minha sessão</h1>
      <dl className="linhas">
        <div className="linha">
          <dt>Perfil</dt>
          <dd>{ROTULO[sessao.perfil]}</dd>
        </div>
        <div className="linha">
          <dt>Usuário</dt>
          <dd>{sessao.usuario}</dd>
        </div>
      </dl>
      <NomeExibicao />
      <Suporte />
      <ReivindicarFundadora />
      <h2>Permissões informadas pelo servidor</h2>
      <p className="nota">
        A interface só mostra o que estas permissões liberam. O servidor confere de novo em cada
        pedido, e a resposta dele sempre prevalece.
      </p>
      <ul className="lista-etiquetas">
        {sessao.permissoes.map((p) => (
          <li key={p}>
            <Etiqueta>{p}</Etiqueta>
          </li>
        ))}
      </ul>
      <Aparelhos />
    </>
  );
}
