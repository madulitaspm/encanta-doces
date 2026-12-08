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
}
interface ItemEmBreve {
  id: string;
  titulo: string;
  icone: NomeIcone;
  exige: Permissao;
}

export const MENU_LATERAL: readonly (ItemDeRota | ItemEmBreve)[] = [
  { id: 'minha-empresa', titulo: 'Minha empresa', icone: 'casa', rota: 'minha-empresa' },
  { id: 'planner', titulo: 'Planner', icone: 'caderno', rota: 'planner' },
  { id: 'pedidos', titulo: 'Pedidos', icone: 'sacola', rota: 'pedidos' },
  { id: 'producao', titulo: 'Produção', icone: 'panela', rota: 'producao' },
  { id: 'receitas', titulo: 'Receitas', icone: 'livro', rota: 'receitas' },
  { id: 'estoque', titulo: 'Estoque', icone: 'caixa', rota: 'estoque' },
  { id: 'compras', titulo: 'Compras', icone: 'sacola', rota: 'compras' },
  { id: 'financeiro', titulo: 'Financeiro', icone: 'moeda', rota: 'financeiro' },
  { id: 'caderneta', titulo: 'Caderneta', icone: 'caderno', rota: 'caderneta' },
  { id: 'precificacao', titulo: 'Precificação', icone: 'etiqueta', rota: 'precificacao' },
  { id: 'vendas', titulo: 'Vendas', icone: 'grafico', rota: 'vendas' },
  { id: 'metas', titulo: 'Metas', icone: 'estrela', rota: 'metas' },
  { id: 'atendimento', titulo: 'Atendimento', icone: 'balao', rota: 'atendimento' },
  { id: 'conteudo', titulo: 'Conteúdo', icone: 'pincel', rota: 'conteudo' },
  { id: 'conselho', titulo: 'Conselho', icone: 'estrela', rota: 'conselho' },
  { id: 'central', titulo: 'Aprovações', icone: 'selo', rota: 'central' },
  { id: 'informar', titulo: 'Informar', icone: 'lapis', rota: 'informar' },
  { id: 'usuarios', titulo: 'Usuários', icone: 'selo', rota: 'usuarios' },
  { id: 'configuracoes', titulo: 'Configurações', icone: 'engrenagem', rota: 'preferencias' },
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
        ...(def.id === 'central' ? { maisAreas: true } : {}),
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
