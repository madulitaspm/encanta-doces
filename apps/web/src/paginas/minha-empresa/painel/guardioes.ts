import type { NomeIcone } from '../../../componentes/Icone';

/**
 * Os sete Guardiões como aparecem no painel: nome curto (rótulo de interface), nota de função e
 * ícone decorativo. O identificador é o da SALA do servidor (não muda); só o rótulo é do front-end.
 * Os medalhões usam a cor do Guardião (token `--g-*`); não há arte nova nem personagem desenhado.
 */
export interface GuardiaoDoPainel {
  sala: string;
  nome: string;
  funcao: string;
  icone: NomeIcone;
}

export const GUARDIOES_DO_PAINEL: readonly GuardiaoDoPainel[] = [
  {
    sala: 'precificacao',
    nome: 'Alquimista',
    funcao: 'Custos, margem e preços',
    icone: 'etiqueta',
  },
  {
    sala: 'producao',
    nome: 'Confeiteiro',
    funcao: 'Receitas, produção e estoque',
    icone: 'panela',
  },
  {
    sala: 'financeiro',
    nome: 'Guardião do Tesouro',
    funcao: 'Caixa, contas e compras',
    icone: 'moeda',
  },
  { sala: 'atendimento', nome: 'Mensageiro', funcao: 'Atendimento e pedidos', icone: 'balao' },
  { sala: 'conteudo', nome: 'Criativo', funcao: 'Conteúdo e divulgação', icone: 'pincel' },
  { sala: 'vendas', nome: 'Estrategista', funcao: 'Vendas, metas e promoções', icone: 'grafico' },
  { sala: 'planner', nome: 'Sábio', funcao: 'Prazos, tarefas e memória', icone: 'caderno' },
];
