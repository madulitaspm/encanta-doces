import {
  assinaturaItens,
  avaliarIdentidadeReceita,
  type AvaliacaoIdentidade,
  type ItemAssinatura,
} from '@encanta/domain';
import type { MemoriaEmpresa } from './memoria';

/**
 * Busca de candidatos de identidade de receita — a MESMA função na proposta (Produção) e na
 * revalidação da decisão/execução (Auditoria 006, ponto 1). Compara nome, composição
 * (assinatura por unidade de rendimento) e origem (hash da entrada) contra todas as
 * receitas vigentes da empresa. Nunca decide nem mescla: só lista candidatos.
 */
export interface ReceitaNova {
  receitaId?: string;
  nome: string;
  produtoId: string | null;
  preparo: string | null;
  rendimento: number | null;
  itens: readonly ItemAssinatura[];
  hashEntrada: string;
}

export async function candidatosIdentidade(
  memoria: MemoriaEmpresa,
  nova: ReceitaNova,
): Promise<AvaliacaoIdentidade> {
  const existentes = (await memoria.receitasVigentesComItens())
    .filter((x) => x.receita.id !== nova.receitaId)
    .map((x) => ({
      receitaId: x.receita.id,
      nome: x.receita.nome,
      produtoId: x.receita.produto_id,
      preparo: x.versao.preparo,
      rendimento: x.versao.rendimento_unidades,
      itens: x.itens.map((i) => ({
        insumoId: i.insumo_id,
        quantidadeMilesimos: BigInt(i.quantidade_milesimos),
      })),
      ...(x.hashEntrada ? { hashEntrada: x.hashEntrada } : {}),
    }));
  return avaliarIdentidadeReceita(nova, existentes);
}

/** Assinatura gravada na versão, usada pela guarda atômica do lote de execução. */
export const assinaturaVersao = (itens: readonly ItemAssinatura[], rendimento: number | null) =>
  assinaturaItens(itens, rendimento);
