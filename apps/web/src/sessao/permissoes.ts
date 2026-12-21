/**
 * Permissões conhecidas pelo front-end. NÃO é fonte de verdade: o servidor decide (403 sempre
 * prevalece). Um teste de contrato lê `apps/api/src/auth/rbac.ts` como texto e confirma que esta
 * lista e as fixtures de perfil coincidem com o RBAC real, sem importá-lo nem alterá-lo.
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
export const PERFIS = ['proprietaria', 'producao', 'atendimento', 'marketing'] as const;
export type Perfil = (typeof PERFIS)[number];

export const ehPermissao = (v: unknown): v is Permissao =>
  typeof v === 'string' && (PERMISSOES as readonly string[]).includes(v);
export const ehPerfil = (v: unknown): v is Perfil =>
  typeof v === 'string' && (PERFIS as readonly string[]).includes(v);

export interface Sessao {
  usuario: string;
  perfil: Perfil;
  empresa: string;
  permissoes: readonly Permissao[];
  /** Fuso cadastrado da empresa (vem do servidor; base de datas e períodos exibidos). */
  fuso: string;
  /** Como a pessoa prefere ser chamada (escolhido por ela; null = sem nome cadastrado). */
  nomeExibicao?: string | null;
  /** Tema visual da empresa, decidido pelo servidor (padrão: grimorium). */
  tema?: 'grimorium' | 'encanta';
  /** true só para a Fundadora; o servidor confere de novo em cada rota administrativa. */
  fundadora?: boolean;
  /** true enquanto a designação da Fundadora ainda está aberta (nenhuma designada e segredo configurado). */
  fundadoraAberta?: boolean;
  /** Nome da empresa (o nome fantasia, depois do cadastro). */
  empresaNome?: string;
  /** true se a empresa tem logotipo (a imagem vem de /api/empresa/logo). */
  empresaLogo?: boolean;
  /** false = etapa 2 do cadastro pendente; null = empresa anterior ao cadastro em duas etapas. */
  perfilConcluido?: boolean | null;
  /** Assinatura Hotmart da empresa: 'sem_compra' (não comercial), 'liberado' ou 'bloqueado'. O servidor decide. */
  assinatura?: 'sem_compra' | 'liberado' | 'bloqueado';
}

/** Padrão negar: sem sessão ou sem a permissão listada, a resposta é sempre falso. */
export function pode(sessao: Sessao | null | undefined, permissao: Permissao): boolean {
  return sessao !== null && sessao !== undefined && sessao.permissoes.includes(permissao);
}

export const podeTodas = (s: Sessao | null | undefined, ps: readonly Permissao[]): boolean =>
  ps.every((p) => pode(s, p));
