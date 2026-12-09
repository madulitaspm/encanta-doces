import { podeTodas, type Permissao, type Sessao } from '../sessao/permissoes';

/**
 * Tabela de rotas (03A-6). A permissão é checada ANTES de montar qualquer tela e antes de
 * qualquer requisição. Rotas `fase-futura` existem só para provar o bloqueio por URL digitada:
 * não têm tela nem aparecem no menu; quem tem permissão vê um aviso, quem não tem vê "Sem
 * permissão". O servidor continua sendo a autoridade (403 prevalece).
 */
export interface DefRota {
  id: string;
  caminho: string;
  titulo: string;
  exige: readonly Permissao[];
  status: 'ativa' | 'fase-futura';
  fase?: string;
  noMenu: boolean;
  /** O caminho aceita um último segmento (identificador), ex.: /central/proposta/<id>. */
  comParametro?: boolean;
  /** Item do menu que fica marcado quando esta rota está aberta (telas de detalhe). */
  menuPai?: string;
}

const ativa = (
  id: string,
  caminho: string,
  titulo: string,
  exige: readonly Permissao[],
  extra: Partial<DefRota> = {},
): DefRota => ({ id, caminho, titulo, exige, status: 'ativa', noMenu: false, ...extra });

export const ROTAS: readonly DefRota[] = [
  ativa('minha-empresa', '/', 'Minha empresa', ['sessao:ler'], { noMenu: true }),
  ativa('central', '/central', 'Central de aprovações', ['aprovacoes:ler'], { noMenu: true }),
  ativa('central-proposta', '/central/proposta', 'Proposta da Central', ['aprovacoes:ler'], {
    comParametro: true,
    menuPai: '/central',
  }),
  ativa('pedidos', '/pedidos', 'Pedidos', ['pedidos:ler'], { noMenu: true }),
  ativa('pedido', '/pedidos', 'Pedido', ['pedidos:ler'], {
    comParametro: true,
    menuPai: '/pedidos',
  }),
  ativa('financeiro', '/financeiro', 'Financeiro', ['financeiro:ler'], { noMenu: true }),
  ativa('conta', '/financeiro/conta', 'Conta', ['financeiro:ler'], {
    comParametro: true,
    menuPai: '/financeiro',
  }),
  ativa('titulo', '/financeiro/titulo', 'Título', ['financeiro:ler'], {
    comParametro: true,
    menuPai: '/financeiro',
  }),
  ativa('receitas', '/receitas', 'Receitas', ['receitas:ler'], { noMenu: true }),
  ativa('receita', '/receitas', 'Receita', ['receitas:ler'], {
    comParametro: true,
    menuPai: '/receitas',
  }),
  ativa('producao', '/producao', 'Produção', ['producao:ler'], { noMenu: true }),
  ativa('producao-detalhe', '/producao', 'Produção realizada', ['producao:ler'], {
    comParametro: true,
    menuPai: '/producao',
  }),
  ativa('planner', '/planner', 'Planner', ['alertas:ler'], { noMenu: true }),
  ativa('precificacao', '/precificacao', 'Precificação', ['financeiro:ler'], { noMenu: true }),
  ativa('atendimento', '/atendimento', 'Atendimento', ['clientes:ler', 'pedidos:ler'], {
    noMenu: true,
  }),
  ativa('conteudo', '/conteudo', 'Conteúdo', ['conteudo:ler'], { noMenu: true }),
  ativa('materiais', '/materiais', 'Biblioteca de materiais', ['conteudo:ler'], { noMenu: true }),
  ativa('copy', '/copy', 'Estúdio de copy', ['conteudo:ler'], { noMenu: true }),
  ativa('atelie', '/atelie', 'Ateliê dos Encantos', ['conteudo:ler'], { noMenu: true }),
  ativa('comercial', '/comercial', 'Inteligência comercial', ['financeiro:ler'], { noMenu: true }),
  ativa('caderneta', '/caderneta', 'Caderneta Encantada', ['financeiro:ler', 'clientes:ler'], {
    noMenu: true,
  }),
  ativa('metas', '/metas', 'Metas e conquistas', ['financeiro:ler'], { noMenu: true }),
  ativa('memoria', '/memoria', 'Memória dos Guardiões', ['sessao:ler'], { noMenu: true }),
  ativa('usuarios', '/usuarios', 'Usuários e acessos', ['configuracoes:alterar'], {
    noMenu: true,
  }),
  ativa('vendas', '/vendas', 'Vendas', ['pedidos:ler'], { noMenu: true }),
  ativa('compras', '/compras', 'Compras', ['compras:ler'], { noMenu: true }),
  ativa('compra', '/compras/detalhe', 'Compra', ['compras:ler'], {
    comParametro: true,
    menuPai: '/compras',
  }),
  ativa('fechamentos', '/fechamentos', 'Fechamentos', ['indicadores:ler'], { noMenu: true }),
  ativa('fechamento', '/fechamentos/detalhe', 'Fechamento', ['indicadores:ler'], {
    comParametro: true,
    menuPai: '/fechamentos',
  }),
  ativa('estoque', '/estoque', 'Estoque', ['estoque:ler'], { noMenu: true }),
  ativa('lote', '/estoque/lote', 'Lote', ['estoque:ler'], {
    comParametro: true,
    menuPai: '/estoque',
  }),
  ativa('tabula', '/tabula', 'Tábula', ['entradas:ler', 'entradas:criar'], { noMenu: false }),
  ativa('conselho', '/conselho', 'Conselho dos Guardiões', ['entradas:ler'], { noMenu: true }),
  ativa('conselho-sala', '/conselho', 'Sala do Conselho', ['entradas:ler'], {
    comParametro: true,
    menuPai: '/conselho',
  }),
  ativa('informar', '/informar', 'Informar', ['entradas:criar'], { noMenu: true }),
  ativa('sessao', '/sessao', 'Minha sessão', ['sessao:ler'], { noMenu: true }),
  ativa('preferencias', '/preferencias', 'Preferências', ['sessao:ler'], { noMenu: true }),
];

const normalizar = (caminho: string): string => {
  const limpo = (caminho.split(/[?#]/)[0] ?? '/').replace(/\/+$/, '');
  return limpo === '' ? '/' : limpo;
};

const ID_VALIDO = /^[A-Za-z0-9-]{1,64}$/;

export const encontrarRota = (caminho: string): DefRota | undefined => {
  const limpo = normalizar(caminho);
  const exata = ROTAS.find((r) => !r.comParametro && r.caminho === limpo);
  if (exata) return exata;
  return ROTAS.find(
    (r) =>
      r.comParametro === true &&
      limpo.startsWith(`${r.caminho}/`) &&
      ID_VALIDO.test(limpo.slice(r.caminho.length + 1)),
  );
};

/** Identificador do último segmento de uma rota com parâmetro (ou null). */
export const parametroDaRota = (caminho: string): string | null => {
  const rota = encontrarRota(caminho);
  if (!rota?.comParametro) return null;
  return normalizar(caminho).slice(rota.caminho.length + 1);
};

export type DecisaoAcesso = 'permitido' | 'negado' | 'inexistente';

export function decidirAcesso(caminho: string, sessao: Sessao): DecisaoAcesso {
  const rota = encontrarRota(caminho);
  if (!rota) return 'inexistente';
  return podeTodas(sessao, rota.exige) ? 'permitido' : 'negado';
}

/** Itens do menu: só rotas ativas, marcadas para o menu e permitidas ao perfil. */
export const itensDoMenu = (sessao: Sessao): DefRota[] =>
  ROTAS.filter((r) => r.noMenu && r.status === 'ativa' && podeTodas(sessao, r.exige));
