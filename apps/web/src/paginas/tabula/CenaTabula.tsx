import { useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import type { Sala } from '../../api/validadores03e';
import { Link } from '../../app/roteador';
import { Ativo } from '../../componentes/EspacoReservado';
import { ROTULO_ESTADO_CARTA, type EstadoCarta } from '../conselho/CartaGuardiao';
import { apresentacaoDe } from '../conselho/guardioes';
import type { Passo } from './reuniao';
import { ROTULO_MESA, type EstadoMesa } from './dialogo';
import { BalaoDaReuniao } from './ReuniaoTabula';

/**
 * D16 — cena da Tábula Redonda: os Guardiões sentados em volta da mesa, voltados ao centro. A
 * identificação aparece ao passar o mouse, tocar ou focar com o teclado (sem placas permanentes).
 * O estado de cada lugar vem do que o servidor informou na rodada (nada é simulado):
 * pareceres entregues, parecer em andamento (`etapa`), falha/indisponibilidade registrada.
 * "Consultando outro Guardião" e "Apresentando parecer" só apareceriam se o servidor informasse
 * esses momentos; hoje ele não informa, então não são mostrados.
 */
export interface FalaDaCena {
  sala: string;
  sintese: boolean;
  estado: string;
}

/** Posição (em % da imagem) do assento de cada Guardião na cena aprovada. */
const ASSENTO: Readonly<Record<string, readonly [number, number]>> = {
  planner: [68.3, 75.3],
  precificacao: [22.8, 25.1],
  financeiro: [51, 17.9],
  producao: [75.6, 19.7],
  atendimento: [14.1, 48.4],
  conteudo: [85.5, 48.4],
  vendas: [32.6, 71.7],
};

/**
 * Onde o balão fica em relação ao assento (x e y em % do palco). Acima do Guardião sempre que
 * houver lugar; nos assentos do alto ele desce para o lado da mesa e nos laterais vai para o
 * centro — assim não cobre os outros Guardiões.
 */
export function posicaoDoBalao(x: number, y: number): string {
  const horiz = x < 40 ? 'esq' : x > 60 ? 'dir' : 'meio';
  const vert = y > 50 ? 'acima' : y < 35 ? 'abaixo' : 'lado';
  return `b-${horiz} b-${vert}`;
}

/** Cor do ponto de cada estado real da mesa, reaproveitando as classes visuais existentes. */
function classeDaMesa(m: EstadoMesa): EstadoCarta {
  if (m === 'pensando') return 'analisando';
  if (m === 'falha') return 'falha';
  if (m === 'aguardando') return 'aguardando';
  return 'concluido';
}

export function estadoDoLugar(
  sala: string,
  etapa: string | null,
  falas: readonly FalaDaCena[],
): EstadoCarta {
  if (etapa === sala) return 'analisando';
  const f = falas.filter((x) => x.sala === sala && !x.sintese).at(-1);
  if (!f) return 'aguardando';
  if (f.estado === 'respondida' || f.estado === 'esclarecimento') return 'concluido';
  if (f.estado === 'pendente') return 'analisando';
  return 'falha';
}

export function CenaTabula({
  salas,
  etapa,
  falas,
  convocados,
  fala = null,
  estadosMesa,
  balao,
}: {
  salas: readonly Sala[];
  /** Id da sala cujo parecer está em andamento agora, se houver. */
  etapa: string | null;
  falas: readonly FalaDaCena[];
  convocados: readonly string[];
  /** Fala que a reprodução visual destaca agora (balão + aura no Guardião). */
  fala?: Passo | null;
  /** Estado REAL de cada lugar (aguardando, pensando, pronta, falando, lida, falha); vem do servidor. */
  estadosMesa?: Readonly<Record<string, EstadoMesa>>;
  /** Balão próprio (diálogo estilo RPG). Sem ele, vale o balão da reprodução visual. */
  balao?: (p: { posicao: string; x: number; y: number }) => ReactNode;
}) {
  const [aberto, setAberto] = useState<string | null>(null);
  const aoSair = (e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) setAberto(null);
  };
  const aoPressionar = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') setAberto(null);
  };
  return (
    <figure className="tabula-cena" aria-label="Tábula Redonda: os Guardiões à mesa">
      <div className="tabula-palco-area">
        <div className="tabula-palco">
          <Ativo id="tabula-redonda" tamanho={1100} />
          {salas.map((s) => {
            const g = apresentacaoDe(s.id);
            const pos = ASSENTO[s.id];
            if (!g || !pos) return null;
            const mesa = estadosMesa?.[s.id];
            const estado = mesa ? classeDaMesa(mesa) : estadoDoLugar(s.id, etapa, falas);
            const rotulo = mesa ? ROTULO_MESA[mesa] : ROTULO_ESTADO_CARTA[estado];
            const id = `tabula-dica-${s.id}`;
            const lado = pos[0] < 30 ? 'esq' : pos[0] > 70 ? 'dir' : 'meio';
            const vert = pos[1] > 50 ? 'acima' : 'abaixo';
            return (
              <div
                key={s.id}
                className={`tabula-lugar tabula-lugar-${estado} dica-${lado} dica-${vert}${
                  fala?.sala === s.id || mesa === 'falando' ? ' tabula-lugar-falando' : ''
                }${mesa ? ` tabula-mesa-${mesa}` : ''}`}
                style={{ left: `${pos[0]}%`, top: `${pos[1]}%` }}
                onMouseEnter={() => setAberto(s.id)}
                onMouseLeave={() => setAberto((a) => (a === s.id ? null : a))}
                onFocus={() => setAberto(s.id)}
                onBlur={aoSair}
              >
                <button
                  type="button"
                  className="tabula-assento"
                  aria-label={`${g.nome}: ${rotulo}`}
                  aria-describedby={aberto === s.id ? id : undefined}
                  aria-expanded={aberto === s.id}
                  onClick={() => setAberto((a) => (a === s.id ? null : s.id))}
                  onKeyDown={aoPressionar}
                >
                  <span className="tabula-ponto" aria-hidden="true" />
                </button>
                {aberto === s.id ? (
                  <div role="tooltip" id={id} className="tabula-dica">
                    <strong>{g.nome}</strong>
                    <span>{g.especialidade}</span>
                    <span>{g.descricao}</span>
                    <span>
                      Estado: <b>{rotulo}</b>
                      {convocados.length > 0 && !convocados.includes(s.id)
                        ? ' (fora desta pauta)'
                        : ''}
                    </span>
                    <Link para={`/conselho/${s.id}`} onKeyDown={aoPressionar}>
                      Conversar a sós com {g.nome}
                    </Link>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        {balao && fala && ASSENTO[fala.sala]
          ? balao({
              posicao: posicaoDoBalao(ASSENTO[fala.sala]![0], ASSENTO[fala.sala]![1]),
              x: ASSENTO[fala.sala]![0],
              y: ASSENTO[fala.sala]![1],
            })
          : null}
        {!balao && fala && ASSENTO[fala.sala] ? (
          <BalaoDaReuniao
            key={fala.ordem}
            passo={fala}
            posicao={posicaoDoBalao(ASSENTO[fala.sala]![0], ASSENTO[fala.sala]![1])}
            x={ASSENTO[fala.sala]![0]}
            y={ASSENTO[fala.sala]![1]}
          />
        ) : null}
      </div>
      <figcaption className="tabula-legenda">Os Guardiões recomendam. Maduh decide.</figcaption>
    </figure>
  );
}
