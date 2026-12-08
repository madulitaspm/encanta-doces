import { useEffect, useReducer, useState } from 'react';
import { Botao } from '../../componentes/Botao';
import { duracaoDoPasso, REUNIAO_INICIAL, reduzirReuniao, type Passo } from './reuniao';

/** Movimento reduzido: preferência do sistema OU a escolha do próprio app (`data-movimento`). */
function movimentoReduzido(): boolean {
  if (typeof window.matchMedia !== 'function') return true;
  return (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.dataset.movimento === 'reduzido'
  );
}

/**
 * Reprodução VISUAL da reunião sobre as falas já registradas. Pausar, voltar, avançar e recomeçar
 * mexem só na apresentação: nenhuma chamada ao servidor é feita aqui e a rodada em andamento não
 * é interrompida. `chave` identifica a reunião (nova rodada ou releitura) e reinicia a reprodução.
 */
export function useReuniao(passos: readonly Passo[], chave: string) {
  const [estado, despachar] = useReducer(
    (e: typeof REUNIAO_INICIAL, a: Parameters<typeof reduzirReuniao>[1]) =>
      reduzirReuniao(e, a, passos.length),
    REUNIAO_INICIAL,
  );
  useEffect(() => {
    despachar({ tipo: 'inicio' });
  }, [chave]);

  const ultimo = passos.length > 0 ? passos.length - 1 : 0;
  const indice = estado.indice > ultimo ? ultimo : estado.indice;
  const atual = passos[indice] ?? null;

  useEffect(() => {
    if (!estado.tocando || !atual || indice >= ultimo) return;
    const t = setTimeout(() => despachar({ tipo: 'passo' }), duracaoDoPasso(atual.texto));
    return () => clearTimeout(t);
  }, [estado.tocando, atual, indice, ultimo]);

  return { passos, indice, atual, tocando: estado.tocando, despachar, total: passos.length };
}
export type Reuniao = ReturnType<typeof useReuniao>;

/**
 * Texto que "vai sendo escrito"; com movimento reduzido (ou sem suporte) aparece inteiro. O
 * progresso só muda dentro do temporizador (nunca direto no corpo do efeito).
 */
function useDigitacao(texto: string, chave: string): string {
  const reduzido = movimentoReduzido();
  const [prog, setProg] = useState({ chave: '', n: 0 });
  useEffect(() => {
    if (reduzido) return;
    const t = setInterval(() => {
      setProg((p) => {
        const atual = p.chave === chave ? p.n : 0;
        if (atual >= texto.length) {
          clearInterval(t);
          return p;
        }
        return { chave, n: atual + 4 };
      });
    }, 30);
    return () => clearInterval(t);
  }, [texto, chave, reduzido]);
  const n = reduzido ? texto.length : prog.chave === chave ? prog.n : 0;
  return texto.slice(0, n);
}

export function BalaoDaReuniao({
  passo,
  posicao,
  x,
  y,
}: {
  passo: Passo;
  posicao: string;
  /** Assento do Guardião, em % do palco. */
  x: number;
  y: number;
}) {
  const [ampliado, setAmpliado] = useState(false);
  // O balão é remontado a cada fala (`key` na cena), então `ampliado` volta a falso sozinho.
  const visivel = useDigitacao(passo.texto, `${passo.ordem}`);
  return (
    <div
      className={`tabula-balao ${posicao}${ampliado ? ' ampliado' : ''}`}
      role="group"
      aria-label={`Fala de ${passo.autor}`}
      style={{ left: `${x}%`, top: `${y}%` }}
    >
      <p className="tabula-balao-autor">
        {passo.autor}
        {passo.fontes > 0 ? (
          <span className="nota">
            {' '}
            · {passo.fontes === 1 ? '1 fonte' : `${passo.fontes} fontes`}
          </span>
        ) : null}
      </p>
      <p className="tabula-balao-texto" aria-hidden="true">
        {visivel}
      </p>
      <p className="so-leitor">{passo.texto}</p>
      <button
        type="button"
        className="tabula-balao-ampliar"
        aria-expanded={ampliado}
        onClick={() => setAmpliado((a) => !a)}
      >
        {ampliado ? 'Reduzir' : 'Ampliar'}
      </button>
    </div>
  );
}

export function ControlesReuniao({ r }: { r: Reuniao }) {
  if (r.total === 0) return null;
  return (
    <div className="tabula-controles" role="group" aria-label="Reprodução visual da reunião">
      <p role="status" className="nota">
        Fala {r.indice + 1} de {r.total}
        {r.atual ? ` — ${r.atual.autor}` : ''}
      </p>
      <div className="linha-botoes">
        <Botao variante="secundario" onClick={() => r.despachar({ tipo: 'inicio' })}>
          Do início
        </Botao>
        <Botao
          variante="secundario"
          disabled={r.indice === 0}
          onClick={() => r.despachar({ tipo: 'voltar' })}
        >
          Voltar
        </Botao>
        <Botao
          variante="secundario"
          aria-pressed={!r.tocando}
          onClick={() => r.despachar({ tipo: 'alternar' })}
        >
          {r.tocando ? 'Pausar' : 'Continuar'}
        </Botao>
        <Botao
          variante="secundario"
          disabled={r.indice >= r.total - 1}
          onClick={() => r.despachar({ tipo: 'avancar' })}
        >
          Avançar
        </Botao>
      </div>
      <p className="nota">
        A pausa é só visual: o servidor segue trabalhando e nada é interrompido nem pedido de novo à
        IA. Todas as falas ficam registradas abaixo da mesa.
      </p>
    </div>
  );
}
