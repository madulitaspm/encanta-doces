import type { NomeIcone } from '../componentes/Icone';
import { pode, podeTodas, type Permissao, type Sessao } from '../sessao/permissoes';
import type { ItemMenu } from './Navegacao';
import { ROTAS } from './rotas';
import { GUARDIOES_DO_PAINEL } from '../paginas/minha-empresa/painel/guardioes';

/**
 * Estrutura do menu lateral do painel principal (Etapa 2). Dois tipos de item:
 *  - `rota`: tela que EXISTE (tabela de rotas). Só aparece se a sessão tem a permissão da rota
 *    (a mesma regra de `itensDoMenu`); o servidor continua sendo a autoridade.
 *  - `breve`: área prevista, sem tela nem dado ainda. Aparece desabilitada, marcada "em breve", só
 *    para quem tem a permissão de leitura relacionada — nunca é um link e nunca promete dados.
 */
interface ItemDeRota {
  id: string;
  titulo: string;
  icone: NomeIcone;
  rota: string;
  /** Fica em "Mais áreas" (recolhido). */
  mais?: boolean;
}
interface ItemEmBreve {
  id: string;
  titulo: string;
  icone: NomeIcone;
  exige: Permissao;
}

export const MENU_LATERAL: readonly (ItemDeRota | ItemEmBreve)[] = [
  { id: 'minha-empresa', titulo: 'Visão geral', icone: 'casa', rota: 'minha-empresa' },
  { id: 'planner', titulo: 'Planner', icone: 'caderno', rota: 'planner' },
  { id: 'pedidos', titulo: 'Pedidos e vendas', icone: 'sacola', rota: 'pedidos' },
  { id: 'producao', titulo: 'Operação', icone: 'panela', rota: 'producao' },
  { id: 'estoque', titulo: 'Estoque', icone: 'caixa', rota: 'estoque' },
  { id: 'compras', titulo: 'Compras', icone: 'sacola', rota: 'compras' },
  // Receitas/fichas ficam também dentro de Precificação > "Processos e fichas" (sem duplicar cadastro).
  { id: 'receitas', titulo: 'Receitas', icone: 'livro', rota: 'receitas', mais: true },
  { id: 'precificacao', titulo: 'Precificação', icone: 'etiqueta', rota: 'precificacao' },
  { id: 'financeiro', titulo: 'Financeiro', icone: 'moeda', rota: 'financeiro' },
  { id: 'metas', titulo: 'Metas', icone: 'alvo', rota: 'metas' },
  { id: 'conteudo', titulo: 'Conteúdo', icone: 'pincel', rota: 'conteudo' },
  { id: 'atendimento', titulo: 'Atendimento', icone: 'balao', rota: 'atendimento' },
  { id: 'materiais', titulo: 'Materiais', icone: 'caixa', rota: 'materiais' },
  { id: 'central', titulo: 'Central de aprovações', icone: 'selo', rota: 'central' },
  { id: 'conselho', titulo: 'Conselho', icone: 'estrela', rota: 'conselho' },
  // "Mais áreas" (recolhido): telas reais que o protótipo agrupa fora da lista principal.
  { id: 'vendas', titulo: 'Vendas', icone: 'grafico', rota: 'vendas', mais: true },
  { id: 'caderneta', titulo: 'Caderneta', icone: 'caderno', rota: 'caderneta', mais: true },
  {
    id: 'comercial',
    titulo: 'Inteligência comercial',
    icone: 'grafico',
    rota: 'comercial',
    mais: true,
  },
  { id: 'copy', titulo: 'Estúdio de copy', icone: 'lapis', rota: 'copy', mais: true },
  { id: 'atelie', titulo: 'Ateliê dos Encantos', icone: 'pincel', rota: 'atelie', mais: true },
  {
    id: 'fechamentos',
    titulo: 'Fechamentos',
    icone: 'calendario',
    rota: 'fechamentos',
    mais: true,
  },
  { id: 'informar', titulo: 'Informar', icone: 'lapis', rota: 'informar', mais: true },
  {
    id: 'configuracoes',
    titulo: 'Configurações',
    icone: 'engrenagem',
    rota: 'preferencias',
    mais: true,
  },
  { id: 'usuarios', titulo: 'Usuários e acessos', icone: 'usuario', rota: 'usuarios', mais: true },
];

export function montarMenuLateral(sessao: Sessao): ItemMenu[] {
  return MENU_LATERAL.flatMap((def): ItemMenu[] => {
    if ('rota' in def) {
      const rota = ROTAS.find((r) => r.id === def.rota && r.status === 'ativa');
      if (!rota || !podeTodas(sessao, rota.exige)) return [];
      const base = {
        id: def.id,
        caminho: rota.caminho,
        titulo: def.titulo,
        icone: def.icone,
        ...(def.mais ? { maisAreas: true } : {}),
      };
      return [def.id === 'conselho' ? { ...base, filhos: filhosDoConselho(sessao) } : base];
    }
    return pode(sessao, def.exige)
      ? [{ id: def.id, caminho: '', titulo: def.titulo, icone: def.icone, emBreve: true }]
      : [];
  });
}

/** Salas do Conselho por perfil (a mesma regra do servidor: Proprietária nas sete; Produção só na dela). */
function filhosDoConselho(sessao: Sessao): ItemMenu[] {
  const salas =
    sessao.perfil === 'proprietaria'
      ? GUARDIOES_DO_PAINEL
      : sessao.perfil === 'producao'
        ? GUARDIOES_DO_PAINEL.filter((g) => g.sala === 'producao')
        : [];
  const tabula: ItemMenu[] =
    salas.length >= 2 ? [{ id: 'conselho-tabula', caminho: '/tabula', titulo: 'Tábula' }] : [];
  return [
    ...tabula,
    ...salas.map((g) => ({
      id: `conselho-${g.sala}`,
      caminho: `/conselho/${g.sala}`,
      titulo: g.nome,
    })),
  ];
}

/**
 * Menu próprio do universo do Conselho (protótipo aprovado): Salão (com as salas dos Guardiões como
 * subitens), Tábula, Memória e a volta à Encanta Doces. Só telas reais, filtradas pela mesma
 * permissão das rotas; o servidor continua sendo a autoridade.
 */
export function montarMenuConselho(sessao: Sessao): ItemMenu[] {
  const permitida = (id: string) => {
    const r = ROTAS.find((x) => x.id === id && x.status === 'ativa');
    return r && podeTodas(sessao, r.exige) ? r : undefined;
  };
  const salao = permitida('conselho');
  const tabula = permitida('tabula');
  const memoria = permitida('memoria');
  return [
    ...(salao
      ? [
          {
            id: 'conselho',
            caminho: salao.caminho,
            titulo: 'Salão do Conselho',
            icone: 'estrela' as const,
            filhos: filhosDoConselho(sessao).filter((f) => f.id !== 'conselho-tabula'),
          },
        ]
      : []),
    ...(tabula
      ? [
          {
            id: 'tabula',
            caminho: tabula.caminho,
            titulo: 'Tábula dos Sete',
            icone: 'selo' as const,
          },
        ]
      : []),
    ...(memoria
      ? [
          {
            id: 'memoria',
            caminho: memoria.caminho,
            titulo: 'Memória dos Guardiões',
            icone: 'livro' as const,
          },
        ]
      : []),
    { id: 'voltar', caminho: '/', titulo: 'Voltar à Encanta Doces', icone: 'casa' as const },
  ];
}
