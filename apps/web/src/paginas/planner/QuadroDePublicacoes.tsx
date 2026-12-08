import { useEffect, useRef, useState } from 'react';
import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import type { PublicacaoSocial } from '../../api/validadoresConclusao';
import { Link } from '../../app/roteador';
import { Etiqueta } from '../../componentes/Etiqueta';
import { ROTULO_ESTADO_SOCIAL } from './calendarioEventos';

/**
 * Quadro de organização das publicações (Pragmatic Drag and Drop, Apache-2.0, só o núcleo).
 * Arrastar NUNCA muda nada sozinho: soltar um cartão numa coluna só prepara o atalho para a
 * proposta correspondente na Central (Informar). Quem não usa o mouse tem o mesmo caminho pelos
 * botões "Propor mudança". Só transições que existem de verdade são oferecidas.
 */
export const COLUNAS = [
  { id: 'agendada', titulo: 'Agendadas' },
  { id: 'decisao', titulo: 'Precisam da sua decisão' },
  { id: 'encerrada', titulo: 'Publicadas ou encerradas' },
] as const;
type ColunaId = (typeof COLUNAS)[number]['id'];

export const colunaDoEstado = (estado: string): ColunaId =>
  estado === 'agendada' || estado === 'publicando'
    ? 'agendada'
    : estado === 'incerta' || estado === 'requer_intervencao'
      ? 'decisao'
      : 'encerrada';

export interface Transicao {
  form: 'social_cancelar' | 'social_resolver';
  rotulo: string;
}
/** Destinos permitidos a partir do estado atual (espelham as propostas existentes). */
export function transicaoPermitida(estado: string, destino: ColunaId): Transicao | null {
  if (estado === 'agendada' && destino === 'encerrada')
    return { form: 'social_cancelar', rotulo: 'Cancelar publicação' };
  if ((estado === 'incerta' || estado === 'requer_intervencao') && destino === 'encerrada')
    return { form: 'social_resolver', rotulo: 'Resolver resultado incerto' };
  return null;
}

const FORMATO: Readonly<Record<string, { rotulo: string; proporcao: string }>> = {
  imagem: { rotulo: 'Imagem', proporcao: '1 / 1' },
  carrossel: { rotulo: 'Carrossel', proporcao: '1 / 1' },
  reels: { rotulo: 'Reels', proporcao: '9 / 16' },
  story: { rotulo: 'Story', proporcao: '9 / 16' },
  video: { rotulo: 'Vídeo', proporcao: '16 / 9' },
};

/** Moldura de pré-visualização na proporção do formato; só mostra o que foi aprovado (legenda e nº de mídias). */
export function PreviaDoFormato({ p }: { p: PublicacaoSocial }) {
  const f = FORMATO[p.formato] ?? FORMATO.imagem!;
  return (
    <figure className="previa-formato" aria-label={`Pré-visualização ${f.rotulo}`}>
      <div className="previa-moldura" style={{ aspectRatio: f.proporcao }}>
        <span>
          {f.rotulo}
          {p.totalMidias > 1 ? ` · ${p.totalMidias} mídias` : ''}
        </span>
      </div>
      <figcaption>{p.legenda.slice(0, 120)}</figcaption>
    </figure>
  );
}

function Cartao({
  p,
  aoPropor,
}: {
  p: PublicacaoSocial;
  aoPropor: (p: PublicacaoSocial, destino: ColunaId) => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const [arrastando, setArrastando] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    return draggable({
      element: el,
      getInitialData: () => ({ publicacaoId: p.id, estado: p.estado }),
      onDragStart: () => setArrastando(true),
      onDrop: () => setArrastando(false),
    });
  }, [p.id, p.estado]);
  const destino: ColunaId = 'encerrada';
  const t = transicaoPermitida(p.estado, destino);
  return (
    <li ref={ref} className={`cartao quadro-cartao${arrastando ? ' arrastando' : ''}`}>
      <p>
        <strong>{p.titulo ?? 'Publicação'}</strong> ({p.plataforma})
      </p>
      <Etiqueta tom="neutro">{ROTULO_ESTADO_SOCIAL[p.estado] ?? p.estado}</Etiqueta>
      <PreviaDoFormato p={p} />
      {t ? (
        <button
          type="button"
          className="botao botao-secundario"
          onClick={() => aoPropor(p, destino)}
        >
          Propor mudança: {t.rotulo}
        </button>
      ) : null}
    </li>
  );
}

function ColunaDoQuadro({
  id,
  titulo,
  itens,
  aoPropor,
}: {
  id: ColunaId;
  titulo: string;
  itens: readonly PublicacaoSocial[];
  aoPropor: (p: PublicacaoSocial, destino: ColunaId) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [sobre, setSobre] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    return dropTargetForElements({
      element: el,
      getData: () => ({ coluna: id }),
      onDragEnter: () => setSobre(true),
      onDragLeave: () => setSobre(false),
      onDrop: () => setSobre(false),
    });
  }, [id]);
  return (
    <section ref={ref} className={`quadro-coluna${sobre ? ' sobre' : ''}`} aria-label={titulo}>
      <h4>
        {titulo} ({itens.length})
      </h4>
      {itens.length === 0 ? (
        <p className="nota">Nada aqui.</p>
      ) : (
        <ul className="lista-simples" aria-label={`Publicações: ${titulo}`}>
          {itens.map((p) => (
            <Cartao key={p.id} p={p} aoPropor={aoPropor} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function QuadroDePublicacoes({ publicacoes }: { publicacoes: readonly PublicacaoSocial[] }) {
  const [proposta, setProposta] = useState<{ titulo: string; t: Transicao } | null>(null);
  const porId = useRef(new Map<string, PublicacaoSocial>());
  porId.current = new Map(publicacoes.map((p) => [p.id, p]));
  const propor = (p: PublicacaoSocial, destino: ColunaId) => {
    const t = transicaoPermitida(p.estado, destino);
    setProposta(t ? { titulo: p.titulo ?? 'Publicação', t } : null);
  };
  useEffect(
    () =>
      combine(
        monitorForElements({
          onDrop: ({ source, location }) => {
            const alvo = location.current.dropTargets[0]?.data.coluna as ColunaId | undefined;
            const p = porId.current.get(String(source.data.publicacaoId));
            if (!alvo || !p) return;
            if (colunaDoEstado(p.estado) === alvo) return;
            const t = transicaoPermitida(p.estado, alvo);
            setProposta(t ? { titulo: p.titulo ?? 'Publicação', t } : null);
          },
        }),
      ),
    [],
  );
  return (
    <div>
      <h3>Quadro de publicações</h3>
      <p className="nota">
        Arraste um cartão ou use o botão do cartão. Nada muda sozinho: o movimento só prepara a
        proposta, que vale depois da sua aprovação na Central.
      </p>
      <div className="quadro">
        {COLUNAS.map((c) => (
          <ColunaDoQuadro
            key={c.id}
            id={c.id}
            titulo={c.titulo}
            itens={publicacoes.filter((p) => colunaDoEstado(p.estado) === c.id)}
            aoPropor={propor}
          />
        ))}
      </div>
      {proposta ? (
        <p role="status">
          Proposta pronta para <strong>{proposta.titulo}</strong>:{' '}
          <Link para={`/informar?form=${proposta.t.form}`}>{proposta.t.rotulo}</Link>
        </p>
      ) : null}
    </div>
  );
}
