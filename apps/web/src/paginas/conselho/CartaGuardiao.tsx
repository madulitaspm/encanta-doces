import { useEffect, useRef, useState } from 'react';
import { Ativo } from '../../componentes/EspacoReservado';
import { apresentacaoDe } from './guardioes';

/**
 * D16 — carta colecionável de um Guardião. UM componente para os sete: nome oficial, retrato original,
 * emblema, especialidade, competências, numeração, frase e ESTADO REAL. O estado vem de quem usa a
 * carta (a partir do que o servidor informa); aqui nada é simulado. Animações em CSS (d16.css);
 * "movimento reduzido" (sistema ou Preferências) desliga todas e o estado continua escrito em texto.
 */
export type EstadoCarta = 'aguardando' | 'analisando' | 'concluido' | 'pendente-config' | 'falha';

export const ROTULO_ESTADO_CARTA: Readonly<Record<EstadoCarta, string>> = {
  aguardando: 'Aguardando',
  analisando: 'Analisando',
  concluido: 'Concluído',
  'pendente-config': 'Pendente de configuração',
  falha: 'Falha',
};

const EXPLICACAO: Readonly<Record<EstadoCarta, string>> = {
  aguardando: 'Pronto para receber a sua mensagem.',
  analisando: 'O servidor está preparando o parecer deste Guardião.',
  concluido: 'O último parecer foi entregue.',
  'pendente-config': 'A inteligência deste Guardião ainda não está configurada neste ambiente.',
  falha: 'A última resposta não pôde ser concluída. Nada foi inventado no lugar.',
};

/** Estado REAL da carta, a partir da última resposta do servidor (nada é simulado). */
export function estadoDaCarta(
  respostas: readonly ({ estado: string; erro: string | null } | null)[],
  enviando: boolean,
): EstadoCarta {
  const reais = respostas.filter((r) => r !== null);
  const ultima = reais[reais.length - 1];
  if (enviando || reais.some((r) => r.estado === 'pendente')) return 'analisando';
  if (!ultima) return 'aguardando';
  if (ultima.estado === 'falhou') return 'falha';
  if (ultima.estado === 'indisponivel')
    return ultima.erro === 'IA_NAO_CONFIGURADA' ? 'pendente-config' : 'falha';
  return 'concluido';
}

/**
 * Consultas a outros Guardiões JÁ REGISTRADAS pelo servidor na última resposta (pareceres). O
 * servidor não informa "consultando agora" nem "apresentando parecer" como fases ao vivo (a
 * orquestração só grava o parecer depois de pronto): por isso a carta mostra apenas o fato
 * registrado ("já consultou ..."), nunca uma fase simulada.
 */
export function consultasDaCarta(
  respostas: readonly ({ pareceres: readonly { destino: string }[] } | null)[],
): string[] {
  const ultima = respostas.filter((r) => r !== null).at(-1);
  if (!ultima) return [];
  const nomes = ultima.pareceres.map((p) => apresentacaoDe(p.destino)?.nome ?? p.destino);
  return [...new Set(nomes)];
}

const ROTULO_TIPO: Readonly<Record<string, string>> = {
  leitura: 'Consulta',
  calculo: 'Cálculo',
  proposta: 'Proposta',
  guardiao: 'Consulta a outro Guardião',
  memoria: 'Memória',
};

export function CartaGuardiao({
  guardiao,
  estado,
  consultou = [],
}: {
  guardiao: string;
  estado: EstadoCarta;
  /** Nomes dos Guardiões que o servidor registrou como consultados na última resposta. */
  consultou?: readonly string[];
}) {
  const g = apresentacaoDe(guardiao);
  const [virada, setVirada] = useState(false);
  const [brilho, setBrilho] = useState(false);
  const anterior = useRef<EstadoCarta>(estado);

  // Brilho dourado só na TRANSIÇÃO para "concluído" (nunca no primeiro desenho).
  useEffect(() => {
    if (anterior.current === 'analisando' && estado === 'concluido') {
      setBrilho(true);
      const t = setTimeout(() => setBrilho(false), 1600);
      anterior.current = estado;
      return () => clearTimeout(t);
    }
    anterior.current = estado;
    return undefined;
  }, [estado]);

  if (!g) return null;

  return (
    <aside className="carta-lugar" aria-label={`Carta do Guardião ${g.nome}`}>
      <div
        className={`carta carta-${estado}${virada ? ' carta-virada' : ''}${brilho ? ' carta-brilho' : ''}`}
        data-estado={estado}
        data-guardiao={g.id}
      >
        <div className="carta-miolo">
          <section className="carta-face carta-frente" inert={virada}>
            <header className="carta-topo">
              <span className="carta-numero">{String(g.numero).padStart(2, '0')}/07</span>
              <Ativo id="emblema-conselho" tamanho={28} />
            </header>
            <div className="carta-retrato">
              <span className="carta-aura" aria-hidden="true" />
              <Ativo id={`guardiao-${g.id}`} tamanho={150} />
              <span className="carta-particulas" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
                <i />
              </span>
            </div>
            <h3 className="carta-nome">{g.nome}</h3>
            <p className="carta-especialidade">{g.especialidade}</p>
            <ul className="carta-competencias" aria-label="Competências">
              {g.competencias.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            <p className="carta-frase">“{g.frase}”</p>
            <p className="carta-estado" role="status">
              <span className="carta-estado-ponto" aria-hidden="true" />
              <strong>{ROTULO_ESTADO_CARTA[estado]}</strong>
              <span className="carta-estado-texto">{EXPLICACAO[estado]}</span>
              {consultou.length > 0 ? (
                <span className="carta-estado-texto">
                  Consulta registrada a outro Guardião: {consultou.join(', ')}.
                </span>
              ) : null}
            </p>
          </section>
          <section
            className="carta-face carta-verso"
            inert={!virada}
            tabIndex={0}
            aria-label={`Capacidades de ${g.nome}`}
          >
            <h3 className="carta-nome">{g.nome}</h3>
            <p className="carta-especialidade">{g.descricao}</p>
            <h4>Pode fazer (catálogo autorizado)</h4>
            <ul className="carta-ferramentas">
              {g.ferramentas.map((f) => (
                <li key={f.nome}>
                  <code>{f.nome}</code> <span>{ROTULO_TIPO[f.tipo] ?? f.tipo}</span>
                </li>
              ))}
            </ul>
            <p className="carta-nota">
              Os Guardiões só propõem; nada vale sem a decisão da proprietária na Central.
            </p>
          </section>
        </div>
      </div>
      <button
        type="button"
        className="botao botao-secundario carta-virar"
        aria-pressed={virada}
        onClick={() => setVirada((v) => !v)}
      >
        {virada ? 'Ver a frente da carta' : 'Virar a carta (capacidades)'}
      </button>
    </aside>
  );
}
