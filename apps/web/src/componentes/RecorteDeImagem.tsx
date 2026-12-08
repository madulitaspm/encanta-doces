import { useRef, useState } from 'react';
import ReactCrop, { centerCrop, makeAspectCrop, type Crop, type PixelCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import { Botao } from './Botao';
import { PROPORCOES_DE_RECORTE, recorteParaArquivo, type IdProporcao } from '../formato/recorte';

/**
 * Recorte REAL em 1:1, 4:5 ou 9:16. Usa `react-image-crop` (ISC, instalado como dependência; sem
 * dependências próprias) com proporção travada e teclado; o arquivo recortado é gerado em Canvas
 * (`formato/recorte.ts`) e devolvido como NOVO arquivo: o original nunca é alterado. O novo arquivo
 * segue o mesmo caminho de qualquer outro (SHA-256, validação no servidor, cadastro e aprovação).
 */
export function RecorteDeImagem({
  url,
  nome,
  tipo,
  aoGerar,
}: {
  url: string;
  nome: string;
  tipo: string;
  aoGerar: (arquivo: File) => void;
}) {
  const imagem = useRef<HTMLImageElement>(null);
  const [proporcao, setProporcao] = useState<IdProporcao>('1:1');
  const [crop, setCrop] = useState<Crop>();
  const [area, setArea] = useState<PixelCrop>();
  const [erro, setErro] = useState<string | null>(null);
  const razao = PROPORCOES_DE_RECORTE.find((p) => p.id === proporcao)!.razao;

  const centralizar = (r: number) => {
    const el = imagem.current;
    if (!el) return;
    setCrop(
      centerCrop(
        makeAspectCrop({ unit: '%', width: 90 }, r, el.width, el.height),
        el.width,
        el.height,
      ),
    );
  };

  return (
    <div className="recortes">
      <fieldset>
        <legend>Proporção do recorte</legend>
        {PROPORCOES_DE_RECORTE.map((p) => (
          <label key={p.id}>
            <input
              type="radio"
              name={`proporcao-${nome}`}
              checked={proporcao === p.id}
              onChange={() => {
                setProporcao(p.id);
                centralizar(p.razao);
              }}
            />{' '}
            {p.rotulo}{' '}
          </label>
        ))}
      </fieldset>
      <ReactCrop
        {...(crop ? { crop } : {})}
        aspect={razao}
        keepSelection
        onChange={(_, porcentagem) => setCrop(porcentagem)}
        onComplete={(px) => setArea(px)}
      >
        <img
          ref={imagem}
          src={url}
          alt={`Imagem ${nome} para recorte`}
          style={{ maxWidth: '100%', maxHeight: '24rem' }}
          onLoad={() => centralizar(razao)}
        />
      </ReactCrop>
      <Botao
        variante="secundario"
        disabled={!area || area.width < 1}
        onClick={() => {
          setErro(null);
          if (imagem.current && area)
            recorteParaArquivo(imagem.current, area, nome, tipo, proporcao)
              .then(aoGerar)
              .catch(() => setErro('Não foi possível gerar o recorte neste aparelho.'));
        }}
      >
        Gerar arquivo recortado ({proporcao})
      </Botao>
      {erro ? <p role="alert">{erro}</p> : null}
      <p className="nota">
        O recorte vira um arquivo novo, com assinatura (SHA-256) própria; o original continua
        intacto. Para publicar, ele precisa ser cadastrado e aprovado como ativo.
      </p>
    </div>
  );
}
