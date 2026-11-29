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
