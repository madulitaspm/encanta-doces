import { useConsulta } from '../../api/useConsulta';
import { validarCardapio } from '../../api/validadoresCompras';
import { Link } from '../../app/roteador';
import { Carga } from '../../componentes/Carga';
import { Secao } from '../../componentes/Secao';
import { EstadoVazio } from '../../componentes/estados';
import { pode } from '../../sessao/permissoes';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';

function Cardapio() {
  const { estado, recarregar } = useConsulta('/api/memoria/produtos', validarCardapio);
  return (
    <Carga estado={estado} recarregar={recarregar} rotulo="Carregando cardápio">
      {(lista) =>
        lista.length === 0 ? (
          <EstadoVazio>
            Nenhum produto cadastrado ainda. Cadastre pelo <Link para="/informar">Informar</Link>.
          </EstadoVazio>
        ) : (
          <ul className="lista-simples" aria-label="Produtos do cardápio">
            {lista.map((p) => (
              <li key={p.id}>{p.nome}</li>
            ))}
          </ul>
        )
      }
    </Carga>
  );
}

/**
 * Conteúdo: ponto de partida para divulgação. Mostra os produtos que existem de fato; ideias,
 * legendas e campanhas são propostas do Criativo e só valem depois da decisão da proprietária.
 * Não há calendário editorial nem publicação em redes (sem integração aprovada).
 */
export function Conteudo() {
  const { sessao } = useSessaoAtiva();
  return (
    <>
      <h1>Conteúdo</h1>
      <p className="nota">
        Produtos para divulgar. Para ideias de posts, legendas e campanhas
        {pode(sessao, 'entradas:ler') ? (
          <>
            , converse com o <Link para="/conselho/conteudo">Criativo</Link>
          </>
        ) : null}
        : são sempre rascunhos e nada é publicado sem a sua aprovação. A publicação em redes sociais
        ainda não está ligada.
      </p>
      {pode(sessao, 'cardapio:ler') ? (
        <Secao titulo="Cardápio">
          <Cardapio />
        </Secao>
      ) : (
        <EstadoVazio>O cardápio não está disponível para o seu perfil.</EstadoVazio>
      )}
    </>
  );
}
