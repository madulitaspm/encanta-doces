import type { EscopoLeitura, IdGuardiao } from '@encanta/guardians';
import { pode, type Perfil, type Permissao } from '../auth/rbac';

/**
 * C1: interseção entre o escopo de leitura do guardião e o que o PERFIL de quem originou a
 * entrada pode ler. Um escopo só vale no contexto se a configuração do guardião o prevê E o perfil
 * tem a permissão EXISTENTE correspondente (sem permissões novas e sem correspondência por
 * semelhança de nome: D4, N4-A). Escopo sem permissão correspondente (custos, metas, marca,
 * eventos, combinados) é só da proprietária.
 *
 * Para Produção isto reproduz os 8 escopos do núcleo aprovado em D2 (receitas, estoque, lotes,
 * producao, compras, fornecedores, pedidos, prazos); `propostas` fica de fora (exige aprovacoes:ler).
 */
const PERMISSAO_DO_ESCOPO: Readonly<Partial<Record<EscopoLeitura, Permissao>>> = {
  receitas: 'receitas:ler',
  estoque: 'estoque:ler',
  lotes: 'estoque:ler',
  producao: 'producao:ler',
  compras: 'compras:ler',
  fornecedores: 'compras:ler',
  pedidos: 'pedidos:ler',
  prazos: 'alertas:ler',
  financeiro: 'financeiro:ler',
  vendas: 'pedidos:valores',
  clientes: 'clientes:ler',
  cardapio: 'cardapio:ler',
  conteudo: 'conteudo:ler',
  campanhas: 'campanhas:ler',
  propostas: 'aprovacoes:ler',
};

export function escopoPermitidoAoPerfil(perfil: Perfil, escopo: EscopoLeitura): boolean {
  if (perfil === 'proprietaria') return true;
  const p = PERMISSAO_DO_ESCOPO[escopo];
  return p !== undefined && pode({ perfil }, p);
}

export const escoposDoPerfil = (perfil: Perfil, todos: readonly EscopoLeitura[]): EscopoLeitura[] =>
  todos.filter((e) => escopoPermitidoAoPerfil(perfil, e));

/** Guardião que responde a cada perfil na sua sala (D1): Produção entra só no Mestre das Receitas. */
export const GUARDIAO_DA_SALA: Readonly<Partial<Record<Perfil, IdGuardiao>>> = {
  producao: 'producao',
};
