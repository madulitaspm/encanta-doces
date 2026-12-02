import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Icone } from '../componentes/Icone';
import { useSessaoAtiva } from '../sessao/SessaoProvider';
import { buscarTelas } from './busca';
import { Link, navegar } from './roteador';

/**
 * Busca de telas e áreas do menu (Etapa 2, decisão 5). Não consulta o servidor e não pesquisa
 * dados da empresa; só localiza onde ir, respeitando as permissões da sessão.
 */
export function BuscaMenu() {
  const { sessao } = useSessaoAtiva();
  const [consulta, setConsulta] = useState('');
  const idLista = useId();
  const idAjuda = useId();
  const lista = useRef<HTMLUListElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const resultados = buscarTelas(sessao, consulta);
  const navegaveis = resultados.filter((r) => r.caminho !== null);
  const buscando = consulta.trim() !== '';

  const limpar = () => {
    setConsulta('');
    campo.current?.focus();
  };
  const abrir = (caminho: string) => {
    navegar(caminho);
    setConsulta('');
  };
  const noCampo = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') limpar();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      lista.current?.querySelector<HTMLElement>('a')?.focus();
    }
  };
  const naLista = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      limpar();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const links = [...(lista.current?.querySelectorAll<HTMLElement>('a') ?? [])];
    const i = links.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    if (e.key === 'ArrowDown') links[Math.min(i + 1, links.length - 1)]?.focus();
    else if (i === 0) campo.current?.focus();
    else links[i - 1]?.focus();
  };

  return (
    <form
      className="busca"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const primeiro = navegaveis[0];
        if (primeiro?.caminho) abrir(primeiro.caminho);
      }}
    >
      <label className="so-leitor" htmlFor="busca-menu">
        Buscar telas e áreas do menu
      </label>
      <span className="busca-campo">
        <Icone nome="lupa" tamanho={18} />
        <input
          id="busca-menu"
          ref={campo}
          type="search"
          value={consulta}
          placeholder="Buscar telas e áreas"
          autoComplete="off"
          aria-describedby={idAjuda}
          onChange={(e) => setConsulta(e.target.value)}
          onKeyDown={noCampo}
        />
      </span>
      <p id={idAjuda} className="so-leitor">
        Procura apenas telas e áreas do menu. Não pesquisa pedidos, clientes nem outros dados.
      </p>
      <div role="status" className="so-leitor">
        {buscando
          ? resultados.length === 0
            ? 'Nenhuma tela ou área encontrada.'
            : `${resultados.length} ${resultados.length === 1 ? 'resultado' : 'resultados'}.`
          : ''}
      </div>
      {buscando ? (
        <div className="busca-resultados" role="presentation" onKeyDown={naLista}>
          {resultados.length === 0 ? (
            <p className="nota">
              Nenhuma tela ou área do menu encontrada. A busca procura só telas e áreas, não dados
              da empresa.
            </p>
          ) : (
            <ul id={idLista} ref={lista} aria-label="Telas e áreas encontradas">
              {resultados.map((r) => (
                <li key={r.id}>
                  {r.caminho !== null ? (
                    <Link para={r.caminho} onClick={() => setConsulta('')}>
                      <strong>{r.titulo}</strong>
                      <span className="nota">{r.descricao}</span>
                    </Link>
                  ) : (
                    <span className="busca-breve">
                      <strong>{r.titulo}</strong>
                      <span className="nota">em breve — ainda sem tela</span>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </form>
  );
}
