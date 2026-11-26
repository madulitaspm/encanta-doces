/**
 * Valor conhecido ou desconhecido. Desconhecido NUNCA é convertido em zero
 * (p.10 "nunca assumir custo ausente como zero"; p.24; DESIGN_SYSTEM.md).
 */
export type Qualidade = 'confirmado' | 'estimado';

export type Valor<T> =
  | { readonly conhecido: true; readonly valor: T; readonly qualidade: Qualidade }
  | { readonly conhecido: false; readonly motivo: string };

export const conhecido = <T>(valor: T, qualidade: Qualidade = 'confirmado'): Valor<T> => ({
  conhecido: true,
  valor,
  qualidade,
});

export const desconhecido = <T = never>(motivo: string): Valor<T> => ({ conhecido: false, motivo });

export type Resultado<T, E extends string = string> =
  | { readonly ok: true; readonly valor: T }
  | { readonly ok: false; readonly erro: E; readonly detalhe?: string };

export const ok = <T>(valor: T): { ok: true; valor: T } => ({ ok: true, valor });
export const falha = <E extends string>(erro: E, detalhe?: string) =>
  detalhe === undefined ? ({ ok: false, erro } as const) : ({ ok: false, erro, detalhe } as const);
