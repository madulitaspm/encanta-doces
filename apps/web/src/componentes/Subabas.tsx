import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface Subaba {
  id: string;
  titulo: string;
  conteudo: ReactNode;
}

/**
 * Subabas acessíveis (WAI-ARIA tabs): setas, Home e End movem o foco; só o painel ativo é montado,
 * então nenhuma consulta das outras abas é feita enquanto ela não for aberta.
 */
export function Subabas({
  rotulo,
  abas,
  ativa,
  aoMudar,
}: {
  rotulo: string;
  abas: readonly Subaba[];
  ativa: string;
  aoMudar: (id: string) => void;
}) {
  const base = useId();
  const botoes = useRef<(HTMLButtonElement | null)[]>([]);
  const atual = abas.find((a) => a.id === ativa) ?? abas[0];
  const mover = (e: KeyboardEvent, i: number) => {
    const n = abas.length;
    const alvo =
      e.key === 'ArrowRight'
        ? (i + 1) % n
        : e.key === 'ArrowLeft'
          ? (i - 1 + n) % n
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? n - 1
              : -1;
    if (alvo < 0) return;
    e.preventDefault();
    const a = abas[alvo];
    if (a) aoMudar(a.id);
    botoes.current[alvo]?.focus();
  };
  return (
    <div className="subabas">
      <div role="tablist" aria-label={rotulo} className="subabas-lista">
        {abas.map((a, i) => (
          <button
            key={a.id}
            ref={(el) => {
              botoes.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${base}-aba-${a.id}`}
            aria-selected={a.id === atual?.id}
            aria-controls={`${base}-painel`}
            tabIndex={a.id === atual?.id ? 0 : -1}
            className="subaba"
            onClick={() => aoMudar(a.id)}
            onKeyDown={(e) => mover(e, i)}
          >
            {a.titulo}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${base}-painel`}
        aria-labelledby={atual ? `${base}-aba-${atual.id}` : undefined}
        className="subabas-painel"
      >
        {atual?.conteudo}
      </div>
    </div>
  );
}
