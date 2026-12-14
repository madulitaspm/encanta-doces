import { ROTAS } from './rotas';
import { podeTodas, type Sessao } from '../sessao/permissoes';

/**
 * Busca do cabeçalho: localiza TELAS e ÁREAS do menu que a sessão pode abrir (mesma regra de
 * permissão da tabela de rotas). Não pesquisa pedidos, clientes, receitas nem qualquer dado da
 * empresa: não há consulta ao servidor aqui. As palavras-chave descrevem só o que a tela realmente
 * mostra hoje.
 */
export interface ResultadoBusca {
  id: string;
  titulo: string;
  /** Caminho para abrir; null = área prevista, ainda sem tela ("em breve"). */
  caminho: string | null;
  /** Texto de apoio, sempre verdadeiro sobre o que a tela mostra. */
  descricao: string;
}

interface Alvo {
  id: string;
  titulo: string;
  rota?: string;
  descricao: string;
  palavras: readonly string[];
  /** Permissão extra para áreas "em breve" (mesma regra do menu lateral). */
  breveExige?: 'sessao:ler' | 'receitas:ler' | 'pedidos:ler' | 'clientes:ler' | 'conteudo:ler';
}

const ALVOS: readonly Alvo[] = [
  {
    id: 'minha-empresa',
    titulo: 'Visão geral',
    rota: 'minha-empresa',
    descricao: 'Painel do dia, indicadores, alertas e compromissos',
    palavras: [
      'painel',
      'resumo',
      'inicio',
      'indicadores',
      'alertas',
      'compromissos',
      'agenda',
      'metas',
    ],
  },
  {
    id: 'pedidos',
    titulo: 'Pedidos',
    rota: 'pedidos',
    descricao: 'Lista e detalhe dos pedidos',
    palavras: ['pedido', 'encomenda', 'entrega'],
  },
  {
    id: 'producao',
    titulo: 'Operação',
    rota: 'producao',
    descricao: 'Produções planejadas e realizadas',
    palavras: ['operacao', 'producao', 'producoes', 'cozinha', 'lote produzido'],
  },
  {
    id: 'receitas',
    titulo: 'Receitas',
    rota: 'receitas',
    descricao: 'Receitas e fichas técnicas',
    palavras: ['receita', 'ficha tecnica', 'ingredientes'],
  },
  {
    id: 'estoque',
    titulo: 'Estoque',
    rota: 'estoque',
    descricao: 'Insumos e lotes',
    palavras: ['insumo', 'lote', 'validade', 'compras'],
  },
  {
    id: 'financeiro',
    titulo: 'Financeiro',
    rota: 'financeiro',
    descricao: 'Contas, títulos e movimentos',
    palavras: ['contas', 'receber', 'pagar', 'titulos', 'caixa', 'movimentos', 'dinheiro'],
  },
  {
    id: 'central',
    titulo: 'Aprovações',
    rota: 'central',
    descricao: 'Central de aprovações: propostas pendentes e decididas',
    palavras: ['aprovar', 'central', 'propostas', 'pendencias', 'decisoes'],
  },
  {
    id: 'informar',
    titulo: 'Informar',
    rota: 'informar',
    descricao: 'Entrada única para registrar uma informação',
    palavras: ['registrar', 'entrada', 'relatar', 'avisar'],
  },
  {
    id: 'conselho',
    titulo: 'Conselho dos Guardiões',
    rota: 'conselho',
    descricao: 'Os sete Guardiões e as conversas com eles',
    palavras: [
      'conselho',
      'guardioes',
      'tabula',
      'alquimista',
      'confeiteiro',
      'guardiao do tesouro',
      'mensageiro',
      'criativo',
      'estrategista',
      'sabio',
    ],
  },
  {
    id: 'sessao',
    titulo: 'Minha sessão',
    rota: 'sessao',
    descricao: 'Quem está usando, perfil e aparelhos',
    palavras: ['perfil', 'conta', 'aparelhos', 'sair', 'usuario'],
  },
  {
    id: 'preferencias',
    titulo: 'Configurações',
    rota: 'preferencias',
    descricao: 'Preferências de uso e acessibilidade',
    palavras: ['preferencias', 'configuracao', 'movimento', 'acessibilidade'],
  },
  {
    id: 'planner',
    titulo: 'Planner',
    descricao: 'Área prevista',
    palavras: ['agenda', 'caderno', 'organizar'],
    breveExige: 'sessao:ler',
  },
  {
    id: 'precificacao',
    titulo: 'Precificação',
    descricao: 'Área prevista',
    palavras: ['preco', 'custo', 'margem'],
    breveExige: 'receitas:ler',
  },
  {
    id: 'vendas',
    titulo: 'Vendas',
    descricao: 'Área prevista',
    palavras: ['venda', 'faturamento'],
    breveExige: 'pedidos:ler',
  },
  {
    id: 'atendimento',
    titulo: 'Atendimento',
    descricao: 'Área prevista',
    palavras: ['clientes', 'mensagens'],
    breveExige: 'clientes:ler',
  },
  {
    id: 'conteudo',
    titulo: 'Conteúdo',
    descricao: 'Área prevista',
    palavras: ['posts', 'redes sociais', 'campanhas'],
    breveExige: 'conteudo:ler',
  },
];

/** Minúsculas, sem acentos, espaços normalizados. */
export const normalizar = (t: string): string =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const MAX_RESULTADOS = 8;

/** Telas e áreas que a sessão pode ver, na ordem do menu, antes de qualquer filtro. */
export function alvosDaSessao(sessao: Sessao): ResultadoBusca[] {
  return ALVOS.flatMap((a): ResultadoBusca[] => {
    if (a.rota !== undefined) {
      const rota = ROTAS.find((r) => r.id === a.rota && r.status === 'ativa');
      if (!rota || !podeTodas(sessao, rota.exige)) return [];
      return [{ id: a.id, titulo: a.titulo, caminho: rota.caminho, descricao: a.descricao }];
    }
    return a.breveExige !== undefined && podeTodas(sessao, [a.breveExige])
      ? [{ id: a.id, titulo: a.titulo, caminho: null, descricao: a.descricao }]
      : [];
  });
}

export function buscarTelas(sessao: Sessao, consulta: string): ResultadoBusca[] {
  const q = normalizar(consulta);
  if (q === '') return [];
  const pontuados = alvosDaSessao(sessao)
    .map((r) => {
      const alvo = ALVOS.find((a) => a.id === r.id);
      const titulo = normalizar(r.titulo);
      const nota = titulo.startsWith(q)
        ? 0
        : titulo.includes(q)
          ? 1
          : (alvo?.palavras ?? []).some((p) => normalizar(p).includes(q))
            ? 2
            : null;
      return { r, nota };
    })
    .filter((x): x is { r: ResultadoBusca; nota: number } => x.nota !== null);
  pontuados.sort((a, b) => a.nota - b.nota);
  return pontuados.slice(0, MAX_RESULTADOS).map((x) => x.r);
}
