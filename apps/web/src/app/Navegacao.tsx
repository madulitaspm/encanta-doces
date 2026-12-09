import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Icone, type NomeIcone } from '../componentes/Icone';
import { Link } from './roteador';

export interface ItemMenu {
  id: string;
  caminho: string;
  titulo: string;
  /** Texto de apoio lido por leitores de tela (ex.: "3 aprovações pendentes"). */
  anuncio?: string | undefined;
  /** Contador visível (a mesma fonte do cartão correspondente). */
  contador?: string | undefined;
  /** Ícone decorativo (não substitui o texto). */
  icone?: NomeIcone | undefined;
  /** Área prevista, ainda sem tela: aparece desabilitada, nunca como link. */
  emBreve?: boolean | undefined;
  /** Subitens (ex.: Guardiões dentro do Conselho): lista expansível, só na barra lateral. */
  filhos?: readonly ItemMenu[] | undefined;
  /** Área secundária: sai da lista principal e fica em "Mais áreas" (a Central de Aprovações). */
  maisAreas?: boolean | undefined;
}

/** Quantos itens cabem na barra inferior (o último espaço vira "Mais" se houver excedente). */
export const MAX_BARRA = 4;

export function dividirBarra(itens: readonly ItemMenu[], compacto: boolean) {
  if (!compacto || itens.length <= MAX_BARRA)
    return { visiveis: [...itens], extras: [] as ItemMenu[] };
  // Na barra inferior, as telas que existem vêm antes das "em breve" e as áreas secundárias por
  // último (ordem preservada).
  const principais = itens.filter((i) => !i.maisAreas);
  const ordenados = [
    ...principais.filter((i) => !i.emBreve),
    ...principais.filter((i) => i.emBreve),
    ...itens.filter((i) => i.maisAreas),
  ];
  return { visiveis: ordenados.slice(0, MAX_BARRA - 1), extras: ordenados.slice(MAX_BARRA - 1) };
}

/** Item com subitens: o link leva à tela do grupo; o botão ao lado abre/fecha a lista. */
function ItemExpansivel({ i, atual, fechar }: { i: ItemMenu; atual: string; fechar: () => void }) {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  const visivel = aberto || atual === i.caminho;
  return (
    <li className="menu-grupo">
      <div className="menu-grupo-topo">
        <Link
          para={i.caminho}
          className="menu-item"
          {...(atual === i.caminho ? { 'aria-current': 'page' as const } : {})}
          onClick={fechar}
        >
          {i.icone ? <Icone nome={i.icone} /> : null}
          <span>{i.titulo}</span>
        </Link>
        <button
          type="button"
          className="menu-item menu-alternar"
          aria-expanded={visivel}
          aria-controls={id}
          aria-label={`${visivel ? 'Recolher' : 'Expandir'} ${i.titulo}`}
          onClick={() => setAberto(!visivel)}
        >
          <span aria-hidden="true">{visivel ? '▾' : '▸'}</span>
        </button>
      </div>
      <ul id={id} className="menu-sub" hidden={!visivel}>
        {(i.filhos ?? []).map((f) => (
          <li key={f.id}>
            <Link para={f.caminho} className="menu-item menu-subitem" onClick={fechar}>
              <span>{f.titulo}</span>
            </Link>
          </li>
        ))}
      </ul>
    </li>
  );
}

/**
 * Menu único: lateral em telas largas, barra inferior em telas estreitas (a posição é CSS; a
 * divisão em "Mais" é decidida por `compacto`). Itens vêm das permissões da sessão.
 */
export function Navegacao({
  itens,
  atual,
  compacto,
  marca,
  rotulo = 'Principal',
}: {
  itens: readonly ItemMenu[];
  atual: string;
  compacto: boolean;
  /** Marca da barra lateral (só aparece em telas largas; em telas estreitas fica no cabeçalho). */
  marca?: ReactNode;
  /** Nome da região de navegação (o Conselho tem a sua). */
  rotulo?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const idLista = useId();
  const botao = useRef<HTMLButtonElement>(null);
  const { visiveis, extras } = dividirBarra(itens, compacto);
  // Em tela larga, as áreas secundárias ficam num grupo recolhido "Mais áreas".
  const principais = compacto ? visiveis : visiveis.filter((i) => !i.maisAreas);
  const secundarias = compacto ? [] : visiveis.filter((i) => i.maisAreas);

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

  const item = (i: ItemMenu) =>
    !compacto && i.filhos && i.filhos.length > 0 ? (
      <ItemExpansivel key={i.id} i={i} atual={atual} fechar={() => setAberto(false)} />
    ) : i.emBreve ? (
      <li key={i.id}>
        <span className="menu-item menu-item-breve">
          {i.icone ? <Icone nome={i.icone} /> : null}
          <span>{i.titulo}</span>
          <span className="menu-breve">em breve</span>
        </span>
      </li>
    ) : (
      <li key={i.id}>
        <Link
          para={i.caminho}
          className="menu-item"
          {...(atual === i.caminho ? { 'aria-current': 'page' as const } : {})}
          onClick={() => setAberto(false)}
        >
          {i.icone ? <Icone nome={i.icone} /> : null}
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
    <nav className="menu" aria-label={rotulo}>
      {marca && !compacto ? <div className="menu-marca">{marca}</div> : null}
      <ul>
        {principais.map(item)}
        {secundarias.length > 0 ? (
          <li>
            <details className="menu-mais-areas">
              <summary className="menu-item">Mais áreas</summary>
              <ul>{secundarias.map(item)}</ul>
            </details>
          </li>
        ) : null}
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
