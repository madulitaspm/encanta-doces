/**
 * Fuso da empresa: o servidor o informa em `/api/sessao` (cadastro da empresa em D1) e é ESSE
 * valor que as telas usam. `FUSO_PADRAO` é só o padrão do produto (o mesmo do servidor), usado
 * quando a resposta não traz um fuso válido; nunca sobrepõe o fuso informado.
 */
export const FUSO_PADRAO = 'America/Sao_Paulo';

/** `true` se o texto é um fuso IANA que este navegador reconhece. */
export function fusoReconhecido(fuso: unknown): fuso is string {
  if (typeof fuso !== 'string' || fuso.length === 0 || fuso.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(0);
    return true;
  } catch {
    return false;
  }
}
