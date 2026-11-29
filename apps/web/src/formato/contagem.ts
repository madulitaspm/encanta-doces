/**
 * Contagem honesta de registros quando a rota limita a resposta (Auditoria 015).
 *
 * As rotas devolvem no máximo N registros (200 em /api/aprovacoes, 500 nas demais). Se a resposta
 * veio cheia, o servidor pode ter mais registros do que os recebidos — e a contagem que o front-end
 * faz sobre o que recebeu pode ser baixa demais ou até zero, mesmo existindo pendências. Por isso:
 *
 *  - abaixo do limite → número EXATO;
 *  - no limite, com ao menos um registro que interessa → "no mínimo N" ("N+");
 *  - no limite, sem nenhum que interesse → INDETERMINADA (nunca "nenhum").
 */
export type Contagem =
  | { tipo: 'exata'; quantidade: number }
  | { tipo: 'minimo'; quantidade: number }
  | { tipo: 'indeterminada' };

/**
 * @param recebidos quantos registros a resposta trouxe (antes de qualquer filtro do front-end)
 * @param relevantes quantos deles interessam à contagem
 * @param limite máximo que a rota devolve
 */
export function contarComLimite(recebidos: number, relevantes: number, limite: number): Contagem {
  if (recebidos < limite) return { tipo: 'exata', quantidade: relevantes };
  return relevantes > 0 ? { tipo: 'minimo', quantidade: relevantes } : { tipo: 'indeterminada' };
}

/** "3", "200+" ou null (indeterminada). Usado no contador do menu e nos cartões. */
export function rotuloContagem(c: Contagem): string | null {
  if (c.tipo === 'exata') return String(c.quantidade);
  if (c.tipo === 'minimo') return `${c.quantidade}+`;
  return null;
}

export const ehZeroConhecido = (c: Contagem): boolean => c.tipo === 'exata' && c.quantidade === 0;
