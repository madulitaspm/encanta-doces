import { dividir, fracao } from './fracao';

/**
 * Normalização determinística de nomes e aliases (memória empresarial, Fase 02A).
 * Não decide identidade: apenas produz chaves de COMPARAÇÃO (Auditoria 005).
 */
export function normalizarNome(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Preparo normalizado para comparação (ignora caixa, acentos, pontuação e espaços). */
export const normalizarPreparo = (texto: string | null | undefined): string =>
  texto ? normalizarNome(texto) : '';

export interface ItemAssinatura {
  insumoId: string;
  quantidadeMilesimos: bigint;
}

/**
 * Assinatura dos itens por unidade de rendimento: insumos ordenados e quantidades
 * proporcionais (frações exatas reduzidas). Receitas escaladas (o dobro de tudo, com o dobro
 * de rendimento) têm a mesma assinatura. Sem rendimento conhecido, usa quantidades absolutas.
 */
export function assinaturaItens(
  itens: readonly ItemAssinatura[],
  rendimento: number | null,
): string {
  const agregados = new Map<string, bigint>();
  for (const i of itens)
    agregados.set(i.insumoId, (agregados.get(i.insumoId) ?? 0n) + i.quantidadeMilesimos);
  return [...agregados.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([id, q]) => {
      const f = rendimento ? dividir(fracao(q), fracao(rendimento)) : fracao(q);
      return `${id}:${f.n}/${f.d}`;
    })
    .join('|');
}
