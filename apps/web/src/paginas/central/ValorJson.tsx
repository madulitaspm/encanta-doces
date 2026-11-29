import { SemInformacao } from '../../componentes/estados';
import { formatarCentavos } from '../../formato/centavos';

const MAX_PROFUNDIDADE = 5;
const MAX_TEXTO = 400;

/**
 * Mostra um valor JSON arbitrário (antes/depois, cálculos) como TEXTO — nunca como HTML. Só
 * apresenta o que o servidor enviou: valores terminados em `_centavos` passam pelo formatador
 * único; os demais números aparecem como vieram; nada é somado nem convertido.
 */
export function ValorJson({
  valor,
  chave = '',
  profundidade = 0,
}: {
  valor: unknown;
  chave?: string;
  profundidade?: number;
}) {
  if (valor === null || valor === undefined) return <SemInformacao />;
  if (typeof valor === 'boolean') return <>{valor ? 'Sim' : 'Não'}</>;
  if (typeof valor === 'number') {
    return (
      <span className="valor-num">
        {chave.endsWith('_centavos') ? formatarCentavos(valor) : String(valor)}
      </span>
    );
  }
  if (typeof valor === 'string') {
    return <>{valor.length > MAX_TEXTO ? `${valor.slice(0, MAX_TEXTO)}…` : valor}</>;
  }
  if (profundidade >= MAX_PROFUNDIDADE)
    return <span className="nota">(nível de detalhe omitido)</span>;
  if (Array.isArray(valor)) {
    if (valor.length === 0) return <span className="nota">(lista vazia)</span>;
    return (
      <ul className="lista-simples">
        {valor.map((item, i) => (
          <li key={i}>
            <ValorJson valor={item} chave={chave} profundidade={profundidade + 1} />
          </li>
        ))}
      </ul>
    );
  }
  if (typeof valor === 'object') {
    const entradas = Object.entries(valor as Record<string, unknown>);
    if (entradas.length === 0) return <span className="nota">(vazio)</span>;
    return (
      <dl className="linhas json">
        {entradas.map(([k, v]) => (
          <div className="linha" key={k}>
            <dt>{k}</dt>
            <dd>
              <ValorJson valor={v} chave={k} profundidade={profundidade + 1} />
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  return <SemInformacao />;
}
