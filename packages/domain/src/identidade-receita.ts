import {
  assinaturaItens,
  normalizarNome,
  normalizarPreparo,
  type ItemAssinatura,
} from './normalizacao';

/**
 * Identidade de receitas (Auditoria 005): nome normalizado, assinatura de itens/rendimento e
 * hash da entrada são CANDIDATOS de comparação, nunca identidade conclusiva. Havendo qualquer
 * candidato, a vinculação exige confirmação humana; nada é mesclado automaticamente.
 */
export interface ReceitaComparavel {
  receitaId?: string;
  nome: string;
  produtoId: string | null;
  preparo: string | null;
  rendimento: number | null;
  itens: readonly ItemAssinatura[];
  hashEntrada?: string;
}

export type MotivoCandidato = 'nome_igual' | 'itens_iguais' | 'mesmo_hash_entrada';
export type Diferenca = 'preparo' | 'rendimento' | 'produto' | 'itens' | 'nome';

export interface Candidato {
  receitaId: string;
  motivos: MotivoCandidato[];
  diferencas: Diferenca[];
  /** Todos os aspectos comparados coincidem (ainda assim exige confirmação). */
  identica: boolean;
}

export interface AvaliacaoIdentidade {
  resultado: 'sem_candidatos' | 'exige_confirmacao';
  candidatos: Candidato[];
}

export function avaliarIdentidadeReceita(
  nova: ReceitaComparavel,
  existentes: readonly (ReceitaComparavel & { receitaId: string })[],
): AvaliacaoIdentidade {
  const nomeNovo = normalizarNome(nova.nome);
  const assinaturaNova = assinaturaItens(nova.itens, nova.rendimento);
  const candidatos: Candidato[] = [];
  for (const e of existentes) {
    const motivos: MotivoCandidato[] = [];
    if (normalizarNome(e.nome) === nomeNovo) motivos.push('nome_igual');
    if (assinaturaItens(e.itens, e.rendimento) === assinaturaNova) motivos.push('itens_iguais');
    if (nova.hashEntrada && e.hashEntrada === nova.hashEntrada) motivos.push('mesmo_hash_entrada');
    if (motivos.length === 0) continue;
    const diferencas: Diferenca[] = [];
    if (!motivos.includes('nome_igual')) diferencas.push('nome');
    if (!motivos.includes('itens_iguais')) diferencas.push('itens');
    if (normalizarPreparo(e.preparo) !== normalizarPreparo(nova.preparo))
      diferencas.push('preparo');
    if (e.rendimento !== nova.rendimento) diferencas.push('rendimento');
    if (e.produtoId !== nova.produtoId) diferencas.push('produto');
    candidatos.push({
      receitaId: e.receitaId,
      motivos,
      diferencas,
      identica: diferencas.length === 0,
    });
  }
  candidatos.sort(
    (a, b) => b.motivos.length - a.motivos.length || (a.receitaId < b.receitaId ? -1 : 1),
  );
  return { resultado: candidatos.length ? 'exige_confirmacao' : 'sem_candidatos', candidatos };
}
