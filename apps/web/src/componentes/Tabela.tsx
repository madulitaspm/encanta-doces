import type { ReactNode } from 'react';

export interface Coluna<T> {
  id: string;
  titulo: string;
  celula: (linha: T) => ReactNode;
  /** Alinha à direita e usa a fonte de números. */
  numerica?: boolean;
}

/**
 * Tabela acessível: legenda, cabeçalhos com escopo e área rolável com foco de teclado (para não
 * criar rolagem horizontal na página em telas estreitas).
 */
export function Tabela<T>({
  legenda,
  colunas,
  linhas,
  chave,
  limiteDoServidor,
}: {
  legenda: string;
  colunas: readonly Coluna<T>[];
  linhas: readonly T[];
  chave: (linha: T) => string;
  /**
   * Máximo de linhas que a consulta devolve. Se a lista o atingiu, pode haver mais registros além
   * dos mostrados: a tela avisa, para que "só estes" nunca seja lido como "todos".
   */
  limiteDoServidor?: number;
}) {
  const truncada = limiteDoServidor !== undefined && linhas.length >= limiteDoServidor;
  return (
    <>
      {truncada ? (
        <p className="nota aviso-limite" role="note">
          A consulta devolve no máximo {limiteDoServidor} registros e este limite foi atingido: pode
          haver mais registros além dos mostrados.
        </p>
      ) : null}
      <TabelaBase legenda={legenda} colunas={colunas} linhas={linhas} chave={chave} />
    </>
  );
}

function TabelaBase<T>({
  legenda,
  colunas,
  linhas,
  chave,
}: {
  legenda: string;
  colunas: readonly Coluna<T>[];
  linhas: readonly T[];
  chave: (linha: T) => string;
}) {
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- região rolável precisa de foco de teclado (WCAG 2.1.1)
    <div className="tab" role="region" aria-label={`Tabela: ${legenda}`} tabIndex={0}>
      <table>
        <caption className="so-leitor">{legenda}</caption>
        <thead>
          <tr>
            {colunas.map((c) => (
              <th key={c.id} scope="col" className={c.numerica ? 'num' : undefined}>
                {c.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={chave(l)}>
              {colunas.map((c) => (
                <td key={c.id} className={c.numerica ? 'num' : undefined}>
                  {c.celula(l)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
