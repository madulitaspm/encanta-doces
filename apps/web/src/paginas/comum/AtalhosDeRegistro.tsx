import { Link } from '../../app/roteador';
import { useSessaoAtiva } from '../../sessao/SessaoProvider';
import { formulariosDisponiveis } from '../informar/formularios';

/**
 * Atalhos para registrar algo pela tela Informar. Só aparecem os formulários que o perfil pode
 * usar (o servidor confere de novo). Nada é gravado aqui: o registro vai para a Central.
 */
export function AtalhosDeRegistro({ ids, rotulo }: { ids: readonly string[]; rotulo: string }) {
  const { sessao } = useSessaoAtiva();
  const disponiveis = formulariosDisponiveis(sessao).filter((f) => ids.includes(f.id));
  if (disponiveis.length === 0) return null;
  return (
    <nav aria-label={rotulo}>
      <ul className="barra-acoes">
        {disponiveis.map((f, i) => (
          <li key={f.id}>
            <Link
              className={`botao ${i === 0 ? 'botao-primario' : 'botao-secundario'}`}
              para={`/informar?form=${f.id}`}
            >
              {i === 0 ? <span aria-hidden="true">+ </span> : null}
              {f.titulo}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
