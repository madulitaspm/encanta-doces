import QRCode from 'qrcode';
import Konva from 'konva';
import { useEffect, useRef, useState } from 'react';
import { Image as ImagemKonva, Layer, Rect, Stage, Text, Transformer } from 'react-konva';
import useImage from 'use-image';
import tokens from '../../design/tokens.json';
import { Botao } from '../../componentes/Botao';
import { Secao } from '../../componentes/Secao';
import {
  ATIVOS_OFICIAIS,
  CORES,
  FONTES,
  FORMATOS,
  MODELOS,
  atualizar,
  mover,
  novoId,
  type Arte,
  type Elemento,
  type FormatoId,
} from './modelo';

/**
 * Ateliê dos Encantos — editor visual simples (Konva + react-konva + use-image, MIT). Tudo acontece
 * no aparelho: nada é enviado ao servidor nem gravado; a arte só sai por exportação PNG/JPEG.
 * O encaminhamento à Central/agendamento depende da biblioteca de mídias e fica pendente (docs).
 */
const LARGURA_TELA = typeof window !== 'undefined' && window.innerWidth < 480 ? 300 : 420;

function Figura({
  e,
  escolhida,
  aoEscolher,
  aoMudar,
}: {
  e: Extract<Elemento, { tipo: 'imagem' }>;
  escolhida: boolean;
  aoEscolher: () => void;
  aoMudar: (m: Partial<Elemento>) => void;
}) {
  const [img] = useImage(e.src, 'anonymous');
  return (
    <ImagemKonva
      name="alvo"
      id={e.id}
      image={img}
      x={e.x}
      y={e.y}
      width={e.largura}
      height={e.altura}
      draggable
      onClick={aoEscolher}
      onTap={aoEscolher}
      onDragEnd={(ev) => aoMudar({ x: ev.target.x(), y: ev.target.y() })}
      onTransformEnd={(ev) => {
        const n = ev.target;
        const w = n.width() * n.scaleX();
        const h = n.height() * n.scaleY();
        n.scale({ x: 1, y: 1 });
        aoMudar({ x: n.x(), y: n.y(), largura: w, altura: h });
      }}
      stroke={escolhida ? tokens.marca.rosa : 'transparent'}
    />
  );
}

export function Atelie() {
  const [arte, setArte] = useState<Arte>(() => MODELOS[0]!.criar('4:5'));
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [qrTexto, setQrTexto] = useState('');
  const palco = useRef<Konva.Stage>(null);
  const transf = useRef<Konva.Transformer>(null);
  const { largura, altura } = FORMATOS[arte.formato];
  const escala = LARGURA_TELA / largura;
  const atual = arte.elementos.find((e) => e.id === escolhido) ?? null;

  useEffect(() => {
    const t = transf.current;
    const p = palco.current;
    if (!t || !p) return;
    const no = escolhido ? p.findOne(`#${escolhido}`) : undefined;
    t.nodes(no ? [no] : []);
    t.getLayer()?.batchDraw();
  }, [escolhido, arte]);

  const mudar = (id: string, m: Partial<Elemento>) =>
    setArte((a) => ({ ...a, elementos: atualizar(a.elementos, id, m) }));
  const adicionar = (e: Elemento) => {
    setArte((a) => ({ ...a, elementos: [...a.elementos, e] }));
    setEscolhido(e.id);
  };
  const exportar = (tipo: 'png' | 'jpeg') => {
    const p = palco.current;
    if (!p) return;
    setEscolhido(null);
    requestAnimationFrame(() => {
      const url = p.toDataURL({
        pixelRatio: 1 / escala,
        mimeType: tipo === 'png' ? 'image/png' : 'image/jpeg',
        quality: 0.92,
      });
      const a = document.createElement('a');
      a.href = url;
      a.download = `arte-encanta-doces-${arte.formato.replace(':', 'x')}.${tipo === 'png' ? 'png' : 'jpg'}`;
      a.click();
    });
  };
  const adicionarQr = async () => {
    if (qrTexto.trim() === '') return;
    const src = await QRCode.toDataURL(qrTexto.trim(), { margin: 1, width: 400 });
    adicionar({
      id: novoId(),
      tipo: 'imagem',
      x: 80,
      y: 80,
      largura: 260,
      altura: 260,
      src,
      rotulo: 'QR Code',
    });
  };

  return (
    <Secao titulo="Ateliê dos Encantos">
      <p>Monte artes simples. Tudo fica neste aparelho até você exportar.</p>
      <div className="atelie">
        <div className="atelie-controles">
          <label>
            Formato{' '}
            <select
              value={arte.formato}
              onChange={(ev) => setArte((a) => ({ ...a, formato: ev.target.value as FormatoId }))}
            >
              {Object.entries(FORMATOS).map(([id, f]) => (
                <option key={id} value={id}>
                  {f.nome}
                </option>
              ))}
            </select>
          </label>
          <label>
            Modelo{' '}
            <select
              defaultValue=""
              onChange={(ev) => {
                const m = MODELOS.find((x) => x.id === ev.target.value);
                if (m) {
                  setArte(m.criar(arte.formato));
                  setEscolhido(null);
                }
              }}
            >
              <option value="" disabled>
                Escolher…
              </option>
              {MODELOS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
          </label>
          <div className="atelie-cores" role="group" aria-label="Cor do fundo">
            {CORES.map((c) => (
              <button
                key={c}
                type="button"
                className="atelie-cor"
                style={{ background: c }}
                aria-label={`Fundo ${c}`}
                onClick={() => setArte((a) => ({ ...a, fundo: c }))}
              />
            ))}
          </div>
          <Botao
            variante="secundario"
            onClick={() =>
              adicionar({
                id: novoId(),
                tipo: 'texto',
                x: 80,
                y: 80,
                largura: 800,
                texto: 'Novo texto',
                fonte: 'Figtree',
                tamanho: 64,
                cor: tokens.marca.marrom,
              })
            }
          >
            Adicionar texto
          </Botao>
          <Botao
            variante="secundario"
            onClick={() =>
              adicionar({
                id: novoId(),
                tipo: 'forma',
                x: 80,
                y: 80,
                largura: 400,
                altura: 200,
                cor: tokens.marca.amarelo,
              })
            }
          >
            Adicionar faixa colorida
          </Botao>
          <label>
            Foto do produto{' '}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(ev) => {
                const f = ev.target.files?.[0];
                if (!f) return;
                const src = URL.createObjectURL(f);
                adicionar({
                  id: novoId(),
                  tipo: 'imagem',
                  x: 80,
                  y: 80,
                  largura: 500,
                  altura: 500,
                  src,
                  rotulo: f.name,
                });
              }}
            />
          </label>
          <label>
            Mascotes e logotipos{' '}
            <select
              defaultValue=""
              onChange={(ev) => {
                const a = ATIVOS_OFICIAIS.find((x) => x.rotulo === ev.target.value);
                if (a)
                  adicionar({
                    id: novoId(),
                    tipo: 'imagem',
                    x: 80,
                    y: 80,
                    largura: a.largura,
                    altura: a.altura,
                    src: a.src,
                    rotulo: a.rotulo,
                  });
                ev.target.value = '';
              }}
            >
              <option value="" disabled>
                Inserir…
              </option>
              {ATIVOS_OFICIAIS.map((a) => (
                <option key={a.rotulo}>{a.rotulo}</option>
              ))}
            </select>
          </label>
          <label>
            QR Code (texto ou link){' '}
            <input value={qrTexto} onChange={(ev) => setQrTexto(ev.target.value)} />
          </label>
          <Botao
            variante="secundario"
            onClick={() => void adicionarQr()}
            disabled={qrTexto.trim() === ''}
          >
            Inserir QR Code
          </Botao>
        </div>

        <div className="atelie-palco" style={{ width: LARGURA_TELA }}>
          <Stage
            ref={palco}
            width={LARGURA_TELA}
            height={altura * escala}
            scaleX={escala}
            scaleY={escala}
            onMouseDown={(ev) => {
              if (ev.target === ev.target.getStage()) setEscolhido(null);
            }}
          >
            <Layer>
              <Rect
                x={0}
                y={0}
                width={largura}
                height={altura}
                fill={arte.fundo}
                listening={false}
              />
              {arte.elementos.map((e) =>
                e.tipo === 'texto' ? (
                  <Text
                    key={e.id}
                    name="alvo"
                    id={e.id}
                    x={e.x}
                    y={e.y}
                    width={e.largura}
                    text={e.texto}
                    fontFamily={e.fonte}
                    fontSize={e.tamanho}
                    fill={e.cor}
                    draggable
                    onClick={() => setEscolhido(e.id)}
                    onTap={() => setEscolhido(e.id)}
                    onDragEnd={(ev) => mudar(e.id, { x: ev.target.x(), y: ev.target.y() })}
                  />
                ) : e.tipo === 'forma' ? (
                  <Rect
                    key={e.id}
                    name="alvo"
                    id={e.id}
                    x={e.x}
                    y={e.y}
                    width={e.largura}
                    height={e.altura}
                    fill={e.cor}
                    cornerRadius={30}
                    draggable
                    onClick={() => setEscolhido(e.id)}
                    onTap={() => setEscolhido(e.id)}
                    onDragEnd={(ev) => mudar(e.id, { x: ev.target.x(), y: ev.target.y() })}
                    onTransformEnd={(ev) => {
                      const n = ev.target;
                      const w = n.width() * n.scaleX();
                      const h = n.height() * n.scaleY();
                      n.scale({ x: 1, y: 1 });
                      mudar(e.id, { x: n.x(), y: n.y(), largura: w, altura: h });
                    }}
                  />
                ) : (
                  <Figura
                    key={e.id}
                    e={e}
                    escolhida={e.id === escolhido}
                    aoEscolher={() => setEscolhido(e.id)}
                    aoMudar={(m) => mudar(e.id, m)}
                  />
                ),
              )}
              <Transformer ref={transf} rotateEnabled={false} keepRatio={false} />
            </Layer>
          </Stage>
        </div>

        <div className="atelie-lateral">
          <h3>Camadas</h3>
          <ol className="atelie-camadas" aria-label="Camadas (a última fica por cima)">
            {arte.elementos.map((e) => (
              <li key={e.id} aria-current={e.id === escolhido ? 'true' : undefined}>
                <button type="button" className="atelie-camada" onClick={() => setEscolhido(e.id)}>
                  {e.tipo === 'texto'
                    ? `Texto: ${e.texto.slice(0, 18)}`
                    : e.tipo === 'forma'
                      ? 'Faixa'
                      : e.rotulo}
                </button>
                <button
                  type="button"
                  aria-label="Subir camada"
                  onClick={() => setArte((a) => ({ ...a, elementos: mover(a.elementos, e.id, 1) }))}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label="Descer camada"
                  onClick={() =>
                    setArte((a) => ({ ...a, elementos: mover(a.elementos, e.id, -1) }))
                  }
                >
                  ↓
                </button>
                <button
                  type="button"
                  aria-label="Excluir elemento"
                  onClick={() => {
                    setArte((a) => ({ ...a, elementos: a.elementos.filter((x) => x.id !== e.id) }));
                    setEscolhido(null);
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>
          {atual?.tipo === 'texto' && (
            <div className="atelie-props">
              <label>
                Texto
                <textarea
                  value={atual.texto}
                  onChange={(ev) => mudar(atual.id, { texto: ev.target.value })}
                />
              </label>
              <label>
                Fonte
                <select
                  value={atual.fonte}
                  onChange={(ev) => mudar(atual.id, { fonte: ev.target.value })}
                >
                  {FONTES.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <label>
                Tamanho
                <input
                  type="number"
                  min={12}
                  max={400}
                  value={atual.tamanho}
                  onChange={(ev) => {
                    const n = Number.parseInt(ev.target.value, 10);
                    if (Number.isInteger(n) && n >= 12 && n <= 400) mudar(atual.id, { tamanho: n });
                  }}
                />
              </label>
              <div role="group" aria-label="Cor do texto" className="atelie-cores">
                {CORES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="atelie-cor"
                    style={{ background: c }}
                    aria-label={`Texto ${c}`}
                    onClick={() => mudar(atual.id, { cor: c })}
                  />
                ))}
              </div>
            </div>
          )}
          {atual?.tipo === 'forma' && (
            <div role="group" aria-label="Cor da faixa" className="atelie-cores">
              {CORES.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="atelie-cor"
                  style={{ background: c }}
                  aria-label={`Faixa ${c}`}
                  onClick={() => mudar(atual.id, { cor: c })}
                />
              ))}
            </div>
          )}
          <div className="atelie-export">
            <Botao onClick={() => exportar('png')}>Exportar PNG</Botao>
            <Botao variante="secundario" onClick={() => exportar('jpeg')}>
              Exportar JPEG
            </Botao>
          </div>
          <p className="atelie-nota">
            Para usar a arte em uma publicação, exporte e anexe na Biblioteca de materiais; a
            aprovação continua pela Central.
          </p>
        </div>
      </div>
    </Secao>
  );
}
