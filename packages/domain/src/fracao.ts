/**
 * Aritmética racional exata (bigint). Nenhum cálculo de dinheiro, quantidade ou margem usa
 * ponto flutuante (p.25: "nunca float impreciso"; BUSINESS_RULES.md).
 */
export interface Fracao {
  readonly n: bigint;
  readonly d: bigint;
}

function mdc(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x === 0n ? 1n : x;
}

function inteiro(v: bigint | number): bigint {
  if (typeof v === 'bigint') return v;
  if (!Number.isSafeInteger(v)) throw new RangeError(`Valor não inteiro ou inseguro: ${v}`);
  return BigInt(v);
}

export function fracao(n: bigint | number, d: bigint | number = 1n): Fracao {
  let nn = inteiro(n);
  let dd = inteiro(d);
  if (dd === 0n) throw new RangeError('Denominador zero');
  if (dd < 0n) {
    nn = -nn;
    dd = -dd;
  }
  const g = mdc(nn, dd);
  return { n: nn / g, d: dd / g };
}

export const ZERO = fracao(0);
export const UM = fracao(1);

export const somar = (a: Fracao, b: Fracao) => fracao(a.n * b.d + b.n * a.d, a.d * b.d);
export const subtrair = (a: Fracao, b: Fracao) => fracao(a.n * b.d - b.n * a.d, a.d * b.d);
export const multiplicar = (a: Fracao, b: Fracao) => fracao(a.n * b.n, a.d * b.d);
export function dividir(a: Fracao, b: Fracao): Fracao {
  if (b.n === 0n) throw new RangeError('Divisão por zero');
  return fracao(a.n * b.d, a.d * b.n);
}
export const comparar = (a: Fracao, b: Fracao): -1 | 0 | 1 => {
  const x = a.n * b.d - b.n * a.d;
  return x < 0n ? -1 : x > 0n ? 1 : 0;
};
export const somarTodas = (xs: Fracao[]) => xs.reduce(somar, ZERO);

/** Converte "12,90", "1.5", "-3" em fração exata. */
export function decimal(texto: string): Fracao {
  const t = texto.trim().replace(',', '.');
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(t);
  if (!m) throw new RangeError(`Número decimal inválido: "${texto}"`);
  const casas = m[3] ?? '';
  const n = BigInt(`${m[2]}${casas}`) * (m[1] === '-' ? -1n : 1n);
  return fracao(n, 10n ** BigInt(casas.length));
}
