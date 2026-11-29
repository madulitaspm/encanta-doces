/** Texto exibido quando o dado não existe ou não é confiável. Nunca é zero. */
export const SEM_INFORMACAO = 'Sem informação';

const ESPACO_FIXO = String.fromCharCode(160);
const REAIS = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/**
 * ÚNICO formatador de centavos do front-end (03A-7). Só apresenta o valor que o servidor
 * enviou: não soma, não converte moeda, não arredonda. Valor ausente, nulo, não inteiro ou fora
 * do intervalo seguro vira "Sem informação" — jamais "R$ 0,00".
 */
export function formatarCentavos(valor: number | null | undefined): string {
  if (typeof valor !== 'number' || !Number.isSafeInteger(valor)) return SEM_INFORMACAO;
  const negativo = valor < 0;
  const absoluto = Math.abs(valor);
  const reais = REAIS.format((absoluto - (absoluto % 100)) / 100);
  const centavos = String(absoluto % 100).padStart(2, '0');
  return `${negativo ? '−' : ''}R$${ESPACO_FIXO}${reais},${centavos}`;
}
