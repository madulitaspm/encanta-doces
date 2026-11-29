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
}

export const ROTAS: readonly DefRota[] = [
  {
    id: 'minha-empresa',
    caminho: '/',
    titulo: 'Minha empresa',
    exige: ['sessao:ler'],
    status: 'ativa',
    noMenu: true,
  },
  {
    id: 'central',
    caminho: '/central',
    titulo: 'Central de aprovações',
    exige: ['aprovacoes:ler'],
    status: 'ativa',
    noMenu: true,
  },
  {
    id: 'central-proposta',
    caminho: '/central/proposta',
    titulo: 'Proposta da Central',
    exige: ['aprovacoes:ler'],
    status: 'ativa',
    noMenu: false,
    comParametro: true,
  },
  {
    id: 'sessao',
    caminho: '/sessao',
    titulo: 'Minha sessão',
    exige: ['sessao:ler'],
    status: 'ativa',
    noMenu: true,
  },
  {
    id: 'preferencias',
    caminho: '/preferencias',
    titulo: 'Preferências',
    exige: ['sessao:ler'],
    status: 'ativa',
    noMenu: true,
  },
  {
    id: 'pedidos',
    caminho: '/pedidos',
    titulo: 'Pedidos',
    exige: ['pedidos:ler'],
    status: 'fase-futura',
    fase: '03C',
    noMenu: false,
  },
  {
    id: 'financeiro',
    caminho: '/financeiro',
    titulo: 'Financeiro',
    exige: ['financeiro:ler'],
    status: 'fase-futura',
    fase: '03C',
    noMenu: false,
  },
  {
    id: 'receitas',
    caminho: '/receitas',
    titulo: 'Receitas',
    exige: ['receitas:ler'],
    status: 'fase-futura',
    fase: '03C',
    noMenu: false,
  },
  {
    id: 'producao',
    caminho: '/producao',
    titulo: 'Produção',
    exige: ['producao:ler'],
    status: 'fase-futura',
    fase: '03C',
    noMenu: false,
  },
  {
    id: 'estoque',
    caminho: '/estoque',
    titulo: 'Estoque',
    exige: ['estoque:ler'],
    status: 'fase-futura',
    fase: '03C',
    noMenu: false,
  },
  {
    id: 'informar',
    caminho: '/informar',
    titulo: 'Informar',
    exige: ['entradas:criar'],
    status: 'fase-futura',
    fase: '03D',
    noMenu: false,
  },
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
