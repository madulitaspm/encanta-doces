/** Dinheiro sempre em centavos inteiros (p.25; BUSINESS_RULES.md). */
export function validarCentavos(valor: number): number {
  if (!Number.isSafeInteger(valor)) throw new RangeError(`Centavos devem ser inteiros: ${valor}`);
  return valor;
}

/** Formata centavos como "R$ 1.234,56" sem depender de Intl. */
export function formatarReais(centavos: number): string {
  validarCentavos(centavos);
  const negativo = centavos < 0;
  const abs = Math.abs(centavos);
  const reais = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const cent = (abs % 100).toString().padStart(2, '0');
  return `${negativo ? '-' : ''}R$ ${reais},${cent}`;
}

/** Pontos-base (1% = 100 pb) para percentuais. */
export function formatarPercentual(pontosBase: number, casas = 1): string {
  const valor = (pontosBase / 100).toFixed(casas).replace('.', ',');
  return `${valor}%`;
}
