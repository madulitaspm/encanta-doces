import type { IdFerramenta } from './ferramentas';
import type { TipoEvento } from './eventos';

export const IDS_GUARDIOES = [
  'precificacao',
  'financeiro',
  'producao',
  'atendimento',
  'conteudo',
  'vendas',
  'planner',
] as const;

export type IdGuardiao = (typeof IDS_GUARDIOES)[number];

/** Escopos de leitura da memória compartilhada (acesso mínimo por função — p.29). */
export type EscopoLeitura =
  | 'receitas'
  | 'custos'
  | 'cardapio'
  | 'estoque'
  | 'lotes'
  | 'producao'
  | 'compras'
  | 'fornecedores'
  | 'financeiro'
  | 'vendas'
  | 'pedidos'
  | 'clientes'
  | 'prazos'
  | 'conteudo'
  | 'campanhas'
  | 'metas'
  | 'marca'
  | 'propostas'
  | 'eventos'
  | 'combinados';

export interface Referencia {
  regra: string;
  fonte: string;
}

export interface ConfigGuardiao {
  id: IdGuardiao;
  codigo: `G-0${1 | 2 | 3 | 4 | 5 | 6 | 7}`;
  area: string;
  titulo: string;
  cor: string;
  artefatos: string;
  /** Página do capítulo do guardião no Documento Mestre. */
  pagina: number;
  /** IDs das regras literais em regras.gerado.ts (todas as regras do guardião). */
  regras: readonly string[];
  /** Responsabilidades incorporadas (p.17 "Reforços aprovados"). */
  responsabilidadesAdicionais: readonly Referencia[];
  eventosAssinados: readonly TipoEvento[];
  ferramentas: readonly IdFerramenta[];
  leitura: readonly EscopoLeitura[];
  /** Ações que só podem ser PROPOSTAS (nunca executadas diretamente). */
  acoesPropostas: readonly string[];
  proibicoes: readonly Referencia[];
  referencias: readonly string[];
}
