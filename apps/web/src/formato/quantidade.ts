import { SEM_INFORMACAO } from './centavos';

/** Unidade de exibição por dimensão do insumo (`massa` em g, `volume` em ml, `unidade` em un). */
const UNIDADE_DA_DIMENSAO: Readonly<Record<string, string>> = {
  massa: 'g',
  volume: 'ml',
  unidade: 'un',
};

export const unidadeDaDimensao = (dimensao: string | null | undefined): string =>
  (dimensao ? UNIDADE_DA_DIMENSAO[dimensao] : undefined) ?? '';

const INTEIROS = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/**
 * ÚNICO formatador de quantidades guardadas em MILÉSIMOS (inteiros do servidor). Só apresenta: separa
 * a parte inteira dos três decimais por texto, sem ponto flutuante, sem arredondar. Ausente ou
 * inválido → "Sem informação" (nunca zero).
 */
export function formatarMilesimos(valor: number | null | undefined, unidade: string = ''): string {
  if (typeof valor !== 'number' || !Number.isSafeInteger(valor)) return SEM_INFORMACAO;
  const negativo = valor < 0;
  const absoluto = Math.abs(valor);
  const resto = absoluto % 1000;
  const inteiro = INTEIROS.format((absoluto - resto) / 1000);
  const decimais = String(resto).padStart(3, '0').replace(/0+$/, '');
  const texto = `${negativo ? '−' : ''}${inteiro}${decimais ? `,${decimais}` : ''}`;
  return unidade ? `${texto} ${unidade}` : texto;
}

/** "1,25" ou "1.25" → 1250 (milésimos), só por texto, sem ponto flutuante. null se inválido. */
export function milesimosDeTexto(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  const m = /^(\d{1,9})(?:\.(\d{1,3}))?$/.exec(t);
  if (!m) return null;
  return Number(`${m[1]}${(m[2] ?? '').padEnd(3, '0')}`);
}

/** 1250 → "1.25" (valor de campo numérico), só por texto. */
export function milesimosParaCampo(valor: number): string {
  const resto = valor % 1000;
  const inteiro = (valor - resto) / 1000;
  const decimais = String(resto).padStart(3, '0').replace(/0+$/, '');
  return decimais ? `${inteiro}.${decimais}` : String(inteiro);
}

/** "12" → 12; vazio, decimal ou negativo → null (entrada de unidades inteiras). */
export function inteiroDeTexto(texto: string): number | null {
  return /^\d{1,6}$/.test(texto.trim()) ? Number(texto.trim()) : null;
}
