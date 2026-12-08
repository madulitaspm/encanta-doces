/**
 * Recorte de imagem em Canvas.
 *
 * ADAPTADO de `src/demo/canvasPreview.ts` do repositório dominictobias/react-image-crop
 * (commit 2cd4d49b36ec9a29a63b27394ec29ade5646dc99, versão 11.1.2), licença ISC,
 * © 2015 Dominic Tobias. Aviso de licença completo em docs/LICENCAS_TERCEIROS.md.
 * Adaptações: sem rotação/escala/devicePixelRatio (o arquivo gerado tem os pixels REAIS da imagem
 * original, sem reamostrar além do necessário), exportação para Blob e tipo de saída conforme a origem.
 * Exceção declarada do guarda de aritmética: é geometria de pixels, não regra de negócio.
 */
export interface AreaEmPixels {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Proporções de publicação aprovadas (largura/altura). */
export const PROPORCOES_DE_RECORTE = [
  { id: '1:1', rotulo: '1:1 (quadrado)', razao: 1 / 1 },
  { id: '4:5', rotulo: '4:5 (retrato do feed)', razao: 4 / 5 },
  { id: '9:16', rotulo: '9:16 (Stories e Reels)', razao: 9 / 16 },
] as const;
export type IdProporcao = (typeof PROPORCOES_DE_RECORTE)[number]['id'];

/** Desenha a área escolhida (em pixels da exibição) no canvas, na resolução natural da imagem. */
export function desenharRecorte(
  imagem: HTMLImageElement,
  canvas: HTMLCanvasElement,
  area: AreaEmPixels,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponível');
  const escalaX = imagem.naturalWidth / imagem.width;
  const escalaY = imagem.naturalHeight / imagem.height;
  canvas.width = Math.floor(area.width * escalaX);
  canvas.height = Math.floor(area.height * escalaY);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    imagem,
    area.x * escalaX,
    area.y * escalaY,
    area.width * escalaX,
    area.height * escalaY,
    0,
    0,
    canvas.width,
    canvas.height,
  );
}

/** Gera o ARQUIVO recortado (PNG para PNG/WebP de origem com transparência; JPEG para JPEG). */
export function recorteParaArquivo(
  imagem: HTMLImageElement,
  area: AreaEmPixels,
  nomeOriginal: string,
  tipoOriginal: string,
  proporcao: string,
): Promise<File> {
  const canvas = document.createElement('canvas');
  desenharRecorte(imagem, canvas, area);
  const tipo = tipoOriginal === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  const ext = tipo === 'image/jpeg' ? 'jpg' : 'png';
  const base = nomeOriginal.replace(/\.[^.]+$/, '').slice(0, 80);
  return new Promise((ok, falha) =>
    canvas.toBlob(
      (b) =>
        b
          ? ok(
              new File([b], `${base}-recorte-${proporcao.replace(':', 'x')}.${ext}`, {
                type: tipo,
              }),
            )
          : falha(new Error('Não foi possível gerar o recorte')),
      tipo,
      0.95,
    ),
  );
}
