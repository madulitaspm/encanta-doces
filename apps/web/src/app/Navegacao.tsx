import { useEffect, useId, useRef, useState } from 'react';
import { Link } from './roteador';

export interface ItemMenu {
  id: string;
  caminho: string;
  titulo: string;
  /** Texto de apoio lido por leitores de tela (ex.: "3 aprovações pendentes"). */
  anuncio?: string | undefined;
  /** Contador visível (a mesma fonte do cartão correspondente). */
  contador?: string | undefined;
}

/** Quantos itens cabem na barra inferior (o último espaço vira "Mais" se houver excedente). */
export const MAX_BARRA = 4;

export function dividirBarra(itens: readonly ItemMenu[], compacto: boolean) {
  if (!compacto || itens.length <= MAX_BARRA)
    return { visiveis: [...itens], extras: [] as ItemMenu[] };
  return { visiveis: itens.slice(0, MAX_BARRA - 1), extras: itens.slice(MAX_BARRA - 1) };
}

/**
 * Menu único: lateral em telas largas, barra inferior em telas estreitas (a posição é CSS; a
 * divisão em "Mais" é decidida por `compacto`). Itens vêm das permissões da sessão.
 */
export function Navegacao({
  itens,
  atual,
  compacto,
}: {
  itens: readonly ItemMenu[];
  atual: string;
  compacto: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const idLista = useId();
  const botao = useRef<HTMLButtonElement>(null);
  const { visiveis, extras } = dividirBarra(itens, compacto);

  // Escape fecha o "Mais" e devolve o foco ao botão.
  useEffect(() => {
    if (!aberto) return;
    const fechar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setAberto(false);
      botao.current?.focus();
    };
    document.addEventListener('keydown', fechar);
    return () => document.removeEventListener('keydown', fechar);
  }, [aberto]);

  const item = (i: ItemMenu) => (
    <li key={i.id}>
      <Link
        para={i.caminho}
        className="menu-item"
        {...(atual === i.caminho ? { 'aria-current': 'page' as const } : {})}
        onClick={() => setAberto(false)}
      >
        <span>{i.titulo}</span>
        {i.contador ? (
          <span className="menu-contador" aria-hidden="true">
            {i.contador}
          </span>
        ) : null}
        {i.anuncio ? <span className="so-leitor">, {i.anuncio}</span> : null}
      </Link>
    </li>
  );

  return (
    <nav className="menu" aria-label="Principal">
      <ul>
        {visiveis.map(item)}
        {extras.length > 0 ? (
          <li>
            <button
              ref={botao}
              type="button"
              className="menu-item menu-mais"
              aria-expanded={aberto}
              aria-controls={idLista}
              onClick={() => setAberto((a) => !a)}
            >
              Mais
            </button>
          </li>
        ) : null}
      </ul>
      {extras.length > 0 ? (
        <ul id={idLista} className="menu-extras" hidden={!aberto}>
          {extras.map(item)}
        </ul>
      ) : null}
    </nav>
  );
}
