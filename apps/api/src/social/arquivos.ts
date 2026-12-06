/**
 * Validação de arquivos de mídia NO SERVIDOR (o navegador nunca é a autoridade): tipo pelos bytes
 * iniciais (não pelo nome nem pelo cabeçalho), tamanho e hash SHA-256 calculado aqui.
 */
export const LIMITE_DIRETO_BYTES = 25 * 1024 * 1024; // acima disso: URL assinada do R2 + confirmação por `head`
export type TipoMidia = 'image/jpeg' | 'image/png' | 'image/webp' | 'video/mp4' | 'video/quicktime';

const ascii = (b: Uint8Array, de: number, ate: number) => String.fromCharCode(...b.slice(de, ate));

/** Detecta o tipo real; `null` = formato não aceito (inclui executáveis, PDF, HTML, SVG). */
export function detectarTipo(b: Uint8Array): TipoMidia | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    ascii(b, 1, 4) === 'PNG' &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  )
    return 'image/png';
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP')
    return 'image/webp';
  if (b.length >= 12 && ascii(b, 4, 8) === 'ftyp') {
    const marca = ascii(b, 8, 12);
    if (marca === 'qt  ') return 'video/quicktime';
    if (/^(isom|iso2|mp41|mp42|avc1|M4V |M4A |dash|3gp.)$/.test(marca)) return 'video/mp4';
  }
  return null;
}

export type ResultadoValidacao =
  | { ok: true; tipo: TipoMidia; tamanho: number; sha256: string }
  | { ok: false; motivo: 'VAZIO' | 'GRANDE_DEMAIS' | 'FORMATO_NAO_ACEITO' | 'TIPO_DIVERGENTE' };

const hex = (b: ArrayBuffer) =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

export async function validarArquivo(
  bytes: ArrayBuffer,
  tipoDeclarado?: string | null,
): Promise<ResultadoValidacao> {
  if (bytes.byteLength === 0) return { ok: false, motivo: 'VAZIO' };
  if (bytes.byteLength > LIMITE_DIRETO_BYTES) return { ok: false, motivo: 'GRANDE_DEMAIS' };
  const tipo = detectarTipo(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 16)));
  if (!tipo) return { ok: false, motivo: 'FORMATO_NAO_ACEITO' };
  const declarado = tipoDeclarado?.split(';')[0]?.trim().toLowerCase();
  if (declarado && declarado !== 'application/octet-stream' && declarado !== tipo)
    return { ok: false, motivo: 'TIPO_DIVERGENTE' };
  return {
    ok: true,
    tipo,
    tamanho: bytes.byteLength,
    sha256: hex(await crypto.subtle.digest('SHA-256', bytes)),
  };
}
