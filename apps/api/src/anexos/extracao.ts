/**
 * Anexos — leitura de documentos (fase 1: PDF, TXT e CSV). Funções puras, sem banco e sem IA.
 *
 * Limites (aprovados): 10 MB por arquivo, 20 páginas por documento. O arquivo original NÃO é guardado;
 * só o texto extraído, em trechos com a origem (página ou linhas).
 *
 * Nada aqui é "interpretado": o texto sai de código determinístico (ou do conversor de documentos da
 * Cloudflare, no caso do PDF). O conteúdo é sempre tratado como DADO, nunca como instrução.
 */
export const LIMITE_BYTES = 10 * 1024 * 1024;
export const LIMITE_PAGINAS = 20;
export const MAX_POR_ENVIO = 5;
/** Texto guardado por anexo (o excesso é descartado e o anexo é marcado como truncado). */
export const TETO_CARACTERES = 60_000;
const TAMANHO_TRECHO = 1_500;
const MAX_LINHAS_CSV = 2_000;
const MAX_COLUNAS_CSV = 40;
const LINHAS_POR_TRECHO_CSV = 20;

export type TipoAnexo = 'txt' | 'csv' | 'pdf';

/** Motivos entendidos pela interface (texto claro para a pessoa em `motivoLegivel`). */
export type MotivoRecusa =
  | 'VAZIO'
  | 'GRANDE_DEMAIS'
  | 'FORMATO_NAO_SUPORTADO'
  | 'BINARIO'
  | 'PAGINAS_ACIMA_DO_LIMITE'
  | 'SEM_TEXTO'
  | 'LEITURA_DE_PDF_INDISPONIVEL'
  | 'FALHA_NA_LEITURA'
  | 'CSV_SEM_LINHAS';

export const motivoLegivel = (m: MotivoRecusa): string =>
  ({
    VAZIO: 'O arquivo está vazio.',
    GRANDE_DEMAIS: 'O arquivo passa de 10 MB.',
    FORMATO_NAO_SUPORTADO:
      'Por enquanto só leio PDF, TXT e CSV. Word, Excel e imagens ficam para uma próxima fase.',
    BINARIO: 'O conteúdo não é texto legível (o arquivo parece binário ou está corrompido).',
    PAGINAS_ACIMA_DO_LIMITE: 'O documento tem mais de 20 páginas. Envie um trecho menor.',
    SEM_TEXTO:
      'Não encontrei texto no documento. Se for um PDF escaneado ou uma foto, ainda não consigo ler imagens.',
    LEITURA_DE_PDF_INDISPONIVEL:
      'A leitura de PDF não está disponível neste ambiente (a inteligência artificial não está habilitada).',
    FALHA_NA_LEITURA: 'Não consegui ler o documento agora. Tente de novo mais tarde.',
    CSV_SEM_LINHAS: 'O CSV não tem linhas de dados.',
  })[m];

export interface Trecho {
  ordem: number;
  origem: string;
  pagina: number | null;
  texto: string;
}

export type Detectado =
  | { ok: true; tipo: TipoAnexo }
  | { ok: false; motivo: 'VAZIO' | 'GRANDE_DEMAIS' | 'FORMATO_NAO_SUPORTADO' | 'BINARIO' };

const comeca = (b: Uint8Array, assinatura: number[]) => assinatura.every((v, i) => b[i] === v);

/**
 * Tipo pelos BYTES (a extensão só desempata TXT × CSV): PDF começa com `%PDF-`; formatos binários
 * conhecidos (Office/zip, imagens, executáveis) são recusados; texto precisa ser UTF-8 válido sem NUL.
 */
export function detectarTipo(bytes: Uint8Array, nome: string): Detectado {
  if (bytes.length === 0) return { ok: false, motivo: 'VAZIO' };
  if (bytes.length > LIMITE_BYTES) return { ok: false, motivo: 'GRANDE_DEMAIS' };
  if (comeca(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { ok: true, tipo: 'pdf' };
  const conhecidosNaoSuportados: number[][] = [
    [0x50, 0x4b, 0x03, 0x04], // zip: docx, xlsx, odt…
    [0xd0, 0xcf, 0x11, 0xe0], // doc/xls antigos
    [0x89, 0x50, 0x4e, 0x47], // png
    [0xff, 0xd8, 0xff], // jpeg
    [0x47, 0x49, 0x46, 0x38], // gif
    [0x52, 0x49, 0x46, 0x46], // webp/wav
  ];
  if (conhecidosNaoSuportados.some((a) => comeca(bytes, a)))
    return { ok: false, motivo: 'FORMATO_NAO_SUPORTADO' };
  // Executáveis (MZ, ELF) e qualquer coisa com NUL não é texto.
  if (comeca(bytes, [0x4d, 0x5a]) || comeca(bytes, [0x7f, 0x45, 0x4c, 0x46]))
    return { ok: false, motivo: 'BINARIO' };
  const amostra = bytes.subarray(0, Math.min(bytes.length, 8_192));
  if (amostra.includes(0)) return { ok: false, motivo: 'BINARIO' };
  try {
    new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      amostra.subarray(0, completarUtf8(amostra)),
    );
  } catch {
    return { ok: false, motivo: 'BINARIO' };
  }
  return { ok: true, tipo: /\.csv$/i.test(nome) ? 'csv' : 'txt' };
}

/** Evita falso erro quando o corte da amostra cai no meio de um caractere UTF-8. */
function completarUtf8(b: Uint8Array): number {
  let fim = b.length;
  for (let i = 1; i <= 3 && fim - i >= 0; i++) {
    const v = b[fim - i]!;
    if ((v & 0xc0) === 0x80) continue; // continuação
    if (v >= 0xc0) fim -= i; // início de sequência cortada
    break;
  }
  return fim;
}

export function decodificarTexto(bytes: Uint8Array): string | null {
  try {
    const t = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    if (t.includes('\u0000')) return null;
    const semBom = t.charCodeAt(0) === 0xfeff ? t.slice(1) : t;
    return semBom.replace(/\r\n?/g, '\n');
  } catch {
    return null;
  }
}

/** Remove caracteres de controle (NUL etc.); `manterQuebras` preserva \n e \f. */
export function semControles(texto: string, manterQuebras: boolean, troca = ''): string {
  let saida = '';
  for (const ch of texto) {
    const c = ch.codePointAt(0)!;
    const controle = c < 0x20 || c === 0x7f;
    saida += controle && !(manterQuebras && (c === 0x0a || c === 0x0c)) ? troca : ch;
  }
  return saida;
}

/** Divide por parágrafo/linha em trechos de até ~1.500 caracteres, sem cortar palavras ao meio. */
function fatiar(texto: string, origem: (n: number) => string, pagina: number | null): Trecho[] {
  const saida: Trecho[] = [];
  const blocos = texto.split(/\n{2,}/);
  let atual = '';
  const fechar = () => {
    const t = atual.trim();
    if (t) saida.push({ ordem: 0, origem: origem(saida.length + 1), pagina, texto: t });
    atual = '';
  };
  for (const b of blocos) {
    let resto = b.trim();
    while (resto.length > TAMANHO_TRECHO) {
      let corte = resto.lastIndexOf(' ', TAMANHO_TRECHO);
      if (corte < TAMANHO_TRECHO / 2) corte = TAMANHO_TRECHO;
      if (atual) fechar();
      atual = resto.slice(0, corte);
      fechar();
      resto = resto.slice(corte).trim();
    }
    if (atual && atual.length + resto.length + 2 > TAMANHO_TRECHO) fechar();
    atual = atual ? `${atual}\n\n${resto}` : resto;
  }
  fechar();
  return saida;
}

const numerar = (t: Trecho[]): Trecho[] => t.map((x, i) => ({ ...x, ordem: i + 1 }));

/** Aplica o teto de caracteres guardados; devolve se houve corte. */
export function aplicarTeto(trechos: Trecho[]): { trechos: Trecho[]; truncado: boolean } {
  let total = 0;
  const saida: Trecho[] = [];
  for (const t of trechos) {
    if (total + t.texto.length > TETO_CARACTERES) return { trechos: saida, truncado: true };
    total += t.texto.length;
    saida.push(t);
  }
  return { trechos: saida, truncado: false };
}

export function extrairTxt(texto: string): Trecho[] {
  return numerar(fatiar(texto, (n) => `trecho ${n}`, null));
}

/** Lê uma linha de CSV respeitando aspas (""), no separador informado. */
function celulas(linha: string, sep: string): string[] {
  const saida: string[] = [];
  let atual = '';
  let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i]!;
    if (aspas) {
      if (c === '"' && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else if (c === '"') aspas = false;
      else atual += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) {
      saida.push(atual.trim());
      atual = '';
    } else atual += c;
  }
  saida.push(atual.trim());
  return saida;
}

function separadorDe(primeira: string): string {
  const candidatos = [';', ',', '\t', '|'];
  let melhor = ',';
  let max = 0;
  for (const s of candidatos) {
    const n = primeira.split(s).length - 1;
    if (n > max) {
      max = n;
      melhor = s;
    }
  }
  return melhor;
}

/** CSV → linhas "coluna: valor", em trechos de 20 linhas com a origem "linhas a–b". */
export function extrairCsv(texto: string): { trechos: Trecho[]; linhas: number; cortado: boolean } {
  const linhas = texto.split('\n').filter((l) => l.trim() !== '');
  if (linhas.length < 2) return { trechos: [], linhas: 0, cortado: false };
  const sep = separadorDe(linhas[0]!);
  const cab = celulas(linhas[0]!, sep).slice(0, MAX_COLUNAS_CSV);
  const dados = linhas.slice(1, MAX_LINHAS_CSV + 1);
  const trechos: Trecho[] = [];
  for (let i = 0; i < dados.length; i += LINHAS_POR_TRECHO_CSV) {
    const grupo = dados.slice(i, i + LINHAS_POR_TRECHO_CSV);
    const corpo = grupo
      .map((l, k) => {
        const v = celulas(l, sep).slice(0, MAX_COLUNAS_CSV);
        const pares = cab.map((h, j) => `${h || `coluna ${j + 1}`}: ${v[j] ?? ''}`);
        return `linha ${i + k + 2}: ${pares.join(' | ')}`;
      })
      .join('\n');
    trechos.push({
      ordem: 0,
      origem: `linhas ${i + 2}–${i + grupo.length + 1}`,
      pagina: null,
      texto: corpo.slice(0, 3_900),
    });
  }
  return {
    trechos: numerar(trechos),
    linhas: dados.length,
    cortado: linhas.length - 1 > MAX_LINHAS_CSV,
  };
}

/**
 * Texto em markdown devolvido pelo conversor de documentos → trechos. Se houver quebras de página
 * (\f), a origem é "página N"; sem elas a origem é "trecho N" (a página não é inventada).
 */
export function trechosDeMarkdown(md: string): { trechos: Trecho[]; paginas: number | null } {
  const limpo = semControles(md.replace(/\r\n?/g, '\n'), true);
  const paginas = limpo.includes('\f') ? limpo.split('\f') : null;
  if (!paginas)
    return { trechos: numerar(fatiar(limpo, (n) => `trecho ${n}`, null)), paginas: null };
  const saida: Trecho[] = [];
  paginas.forEach((p, i) => {
    saida.push(...fatiar(p, (n) => `página ${i + 1}, trecho ${n}`, i + 1));
  });
  return { trechos: numerar(saida), paginas: paginas.length };
}
