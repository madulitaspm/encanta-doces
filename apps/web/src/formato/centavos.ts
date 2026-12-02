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

/**
 * Texto digitado em REAIS ("12,50") → centavos inteiros (1250). Só muda a FORMA: concatena os
 * dígitos (sem ponto flutuante, sem multiplicar) e não aplica regra de negócio; formato inválido
 * → `null` (o servidor valida o resto).
 */
export function centavosDeReais(texto: string | undefined): number | null {
  const m = /^(\d{1,12})(?:[.,](\d{1,2}))?$/.exec((texto ?? '').trim());
  if (!m) return null;
  return Number(`${m[1]}${(m[2] ?? '').padEnd(2, '0')}`);
}

/** Texto de um campo inteiro → número (a validação de forma é feita antes, na tela). */
export const inteiroDe = (texto: string | undefined): number => Number((texto ?? '').trim());

/**
 * Pontos-base (1% = 100) → "58,3%". Só muda a FORMA do percentual que o servidor calculou;
 * valor ausente ou não inteiro vira "Sem informação".
 */
export function formatarPontosBase(pb: number | null | undefined): string {
  if (typeof pb !== 'number' || !Number.isSafeInteger(pb)) return SEM_INFORMACAO;
  const negativo = pb < 0;
  const decimos = Math.round(Math.abs(pb) / 10);
  return `${negativo ? '−' : ''}${REAIS.format((decimos - (decimos % 10)) / 10)},${decimos % 10}%`;
}
