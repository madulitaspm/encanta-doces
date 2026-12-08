import dados from './ativos.json' with { type: 'json' };

export type TipoAtivo = 'logo' | 'mascote' | 'guardiao' | 'emblema' | 'cenario' | 'ilustracao';

export interface Ativo {
  id: string;
  tipo: TipoAtivo;
  nome: string;
  arquivo: string | null;
}

export const ATIVOS: readonly Ativo[] = dados.ativos as Ativo[];
export const PASTAS: Readonly<Record<TipoAtivo, string>> = dados.pastas as Record<
  TipoAtivo,
  string
>;

export const ativoPorId = (id: string): Ativo | undefined => ATIVOS.find((a) => a.id === id);

/**
 * Mascote e guardião só aceitam arquivo das pastas oficiais; qualquer outro caminho (fora da
 * pasta, com `..`, URL externa ou extensão inesperada) é recusado e o ativo cai no espaço
 * reservado. Fail-closed.
 */
export function caminhoPermitido(tipo: TipoAtivo, arquivo: string): boolean {
  const pasta = PASTAS[tipo];
  if (!arquivo.startsWith(pasta)) return false;
  const resto = arquivo.slice(pasta.length);
  if (resto.includes('\\')) return false;
  // Nenhum segmento vazio, "." ou "..": barra dupla, barra inicial e saída da pasta são recusadas.
  if (resto.split('/').some((segmento) => segmento === '' || segmento === '.' || segmento === '..'))
    return false;
  return /^[\w./-]+\.(png|webp|svg)$/i.test(resto);
}

/** Caminho utilizável do ativo, ou null quando não há arquivo aprovado (espaço reservado). */
export function arquivoDoAtivo(a: Ativo): string | null {
  return a.arquivo !== null && caminhoPermitido(a.tipo, a.arquivo) ? `/${a.arquivo}` : null;
}
