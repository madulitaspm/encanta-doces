import {
  ferramentaPorId,
  GUARDIOES,
  type EscopoLeitura,
  type IdGuardiao,
} from '@encanta/guardians';

/**
 * Autorização no servidor (p.29; T-13; CLAUDE.md "não substitui controles no backend").
 * Perfis humanos de p.29; inicialmente só a proprietária tem conta. Guardiões têm acesso
 * mínimo por função e NUNCA decidem aprovações.
 */
export const PERMISSOES = [
  'sessao:ler',
  'auditoria:ler',
  'tarefas:enfileirar',
  'aprovacoes:ler',
  'aprovacoes:decidir',
  'configuracoes:alterar',
  'receitas:ler',
  'receitas:propor',
  'estoque:ler',
  'producao:ler',
  'cardapio:ler',
  'pedidos:ler',
  'pedidos:valores',
  'clientes:ler',
  'financeiro:ler',
  'compras:ler',
  'alertas:ler',
  'indicadores:ler',
  'conteudo:ler',
  'campanhas:ler',
  'entradas:criar',
  'entradas:ler',
  'memoria:ler',
] as const;

export type Permissao = (typeof PERMISSOES)[number];
export type Perfil = 'proprietaria' | 'producao' | 'atendimento' | 'marketing';

export const PERMISSOES_POR_PERFIL: Readonly<Record<Perfil, readonly Permissao[]>> = {
  proprietaria: PERMISSOES,
  producao: [
    'sessao:ler',
    'receitas:ler',
    'receitas:propor',
    'estoque:ler',
    'producao:ler',
    'compras:ler',
    'alertas:ler',
    'pedidos:ler',
    'memoria:ler',
    'entradas:criar',
    'entradas:ler',
  ],
  atendimento: ['sessao:ler', 'clientes:ler', 'pedidos:ler', 'pedidos:valores', 'cardapio:ler'],
  marketing: ['sessao:ler', 'conteudo:ler', 'campanhas:ler'],
};

export interface PrincipalUsuario {
  tipo: 'usuario';
  /** ID interno do usuário (tabela usuarios). */
  id: string;
  perfil: Perfil;
  /** Empresa derivada do cadastro do usuário no servidor — nunca do payload. */
  empresaId: string;
  identificador?: string;
}

export const ehPerfil = (v: string): v is Perfil =>
  Object.prototype.hasOwnProperty.call(PERMISSOES_POR_PERFIL, v);

export function pode(
  p: Pick<PrincipalUsuario, 'perfil'> & Partial<PrincipalUsuario>,
  permissao: Permissao,
): boolean {
  return PERMISSOES_POR_PERFIL[p.perfil].includes(permissao);
}

/** Guardião só lê escopos da sua configuração. */
export function guardiaoPodeLer(g: IdGuardiao, escopo: EscopoLeitura): boolean {
  return GUARDIOES[g].leitura.includes(escopo);
}

/** Guardião só usa ferramentas da sua allowlist e que existam no catálogo. */
export function guardiaoPodeUsar(g: IdGuardiao, ferramenta: string): boolean {
  return (
    ferramentaPorId(ferramenta) !== undefined &&
    (GUARDIOES[g].ferramentas as readonly string[]).includes(ferramenta)
  );
}

/** Ação proposta por guardião é sempre proposta: decidir aprovação é exclusivo de humanos. */
export function guardiaoPodePropor(g: IdGuardiao, acao: string): boolean {
  return GUARDIOES[g].acoesPropostas.includes(acao);
}
