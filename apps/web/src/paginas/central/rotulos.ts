import type { TomEtiqueta } from '../../componentes/Etiqueta';
import { ErroApi } from '../../api/erros';
import type { EstadoDecisao, EstadoExecucao } from '../../api/validadores';

/** Estados de DECISÃO e de EXECUÇÃO são sempre exibidos separados (Q10). */
export const ROTULO_DECISAO: Readonly<Record<EstadoDecisao, string>> = {
  pendente: 'Aguardando decisão',
  em_revisao: 'Em revisão',
  aprovada: 'Aprovada',
  rejeitada: 'Rejeitada',
  adiada: 'Adiada',
  invalidada: 'Invalidada (desatualizada)',
  expirada: 'Expirada',
};

export const TOM_DECISAO: Readonly<Record<EstadoDecisao, TomEtiqueta>> = {
  pendente: 'atencao',
  em_revisao: 'atencao',
  aprovada: 'sucesso',
  rejeitada: 'critico',
  adiada: 'neutro',
  invalidada: 'critico',
  expirada: 'neutro',
};

export const ROTULO_EXECUCAO: Readonly<Record<EstadoExecucao, string>> = {
  nao_iniciada: 'Não iniciada',
  executando: 'Executando',
  concluida: 'Concluída',
  parcial: 'Parcial',
  falhou: 'Falhou',
};

export const TOM_EXECUCAO: Readonly<Record<EstadoExecucao, TomEtiqueta>> = {
  nao_iniciada: 'neutro',
  executando: 'atencao',
  concluida: 'sucesso',
  parcial: 'atencao',
  falhou: 'critico',
};

/** Guardiões (docs/VISUAL_IDENTITY.json). Eles PROPÕEM; nunca decidem. */
export const NOME_GUARDIAO: Readonly<Record<string, string>> = {
  precificacao: 'Alquimista do Lucro',
  financeiro: 'Protetor do Tesouro',
  producao: 'Mestre das Receitas',
  atendimento: 'Mensageiro dos Encantos',
  conteudo: 'Feiticeiro da Criatividade',
  vendas: 'Estrategista das Conquistas',
  planner: 'Sábio do Tempo e da Memória',
};

export const nomeDoGuardiao = (id: string): string => NOME_GUARDIAO[id] ?? id;

/** Nomes legíveis dos tipos de ação conhecidos; os desconhecidos aparecem como vieram. */
const ACOES_CONHECIDAS: Readonly<Record<string, string>> = {
  'receita.criar': 'Criar receita',
  'produto.criar': 'Criar produto',
  'ficha_tecnica.salvar': 'Salvar ficha técnica',
  'insumo.criar': 'Criar insumo',
  'insumo.parametros': 'Definir parâmetros do insumo',
  'preco.alterar': 'Alterar preço',
  'preco.acordar_excecao': 'Acordar preço excepcional',
  'parametros.definir': 'Definir parâmetros',
  'custo.registrar': 'Registrar custo',
  'compra.registrar': 'Registrar compra',
  'fornecedor.criar': 'Cadastrar fornecedor',
  'estoque.entrada_compra': 'Dar entrada de compra no estoque',
  'estoque.contagem': 'Registrar contagem de estoque',
  'estoque.reserva': 'Reservar estoque',
  'estoque.liberacao_reserva': 'Liberar reserva de estoque',
  'estoque.baixa_venda': 'Baixar estoque por venda',
  'estoque.estorno': 'Estornar estoque',
  'estoque.reserva_pedido': 'Reservar estoque para um pedido',
  'estoque.liberacao_reserva_pedido': 'Liberar reserva de estoque de um pedido',
  'lote.confirmar': 'Confirmar lote',
  'producao.planejar': 'Planejar produção',
  'producao.realizar': 'Registrar produção realizada',
  'pedido.registrar': 'Registrar pedido',
  'pedido.cancelar_saldo': 'Cancelar saldo do pedido',
  'pedido.devolucao': 'Registrar devolução',
  'venda.registrar': 'Registrar venda',
  'venda.ocorrencia_divergente': 'Decidir ocorrência de entrega divergente',
  'parcela.registrar': 'Registrar parcela',
  'parcela.ajustar': 'Ajustar parcela',
  'compromisso.registrar': 'Registrar compromisso',
  'rotina.criar': 'Criar rotina recorrente',
  'rotina.pausar': 'Pausar rotina',
  'rotina.retomar': 'Retomar rotina',
  'rotina.encerrar': 'Encerrar rotina',
  'rotina.concluir_ocorrencia': 'Concluir ocorrência de rotina',
  'rotina.dispensar_ocorrencia': 'Dispensar ocorrência de rotina',
  'fechamento.registrar': 'Registrar fechamento',
  'conteudo.registrar': 'Planejar publicação ou campanha',
  'conteudo.registrar_metricas': 'Registrar métricas de conteúdo',
  'inventario.abrir': 'Abrir inventário',
  'inventario.contar': 'Registrar contagem do inventário',
  'inventario.encerrar': 'Encerrar inventário',
  'receita.definir_composicao': 'Definir composição da receita',
  'pedido.vincular_cliente': 'Vincular pedido a cliente',
  'pedido.registrar_origem': 'Registrar origem (campanha) do pedido',
  'conteudo.alterar': 'Alterar publicação ou campanha',
  'meta.definir': 'Definir meta',
  'cliente.registrar': 'Cadastrar cliente',
  'cliente.alterar': 'Alterar cliente',
  'atendimento.registrar': 'Registrar atendimento',
  'atendimento.alterar': 'Alterar atendimento',
  'meta.registrar_progresso': 'Registrar progresso de meta',
};
export const nomeDaAcao = (tipo: string): string => ACOES_CONHECIDAS[tipo] ?? tipo;

// ---------- ações de decisão ----------
export type AcaoDecisao = 'aprovar' | 'rejeitar' | 'adiar' | 'revisar' | 'retomar' | 'manter_preco';

export const ROTULO_ACAO: Readonly<Record<AcaoDecisao, string>> = {
  aprovar: 'Aprovar',
  rejeitar: 'Rejeitar',
  adiar: 'Adiar',
  revisar: 'Pôr em revisão',
  retomar: 'Voltar a aguardar decisão',
  manter_preco: 'Aprovar mantendo o preço atual',
};

/**
 * Ações OFERECIDAS na interface para cada estado (espelham as transições permitidas pelo
 * servidor: migração 0004 + DESTINO_ACAO; um teste de contrato lê esses textos e confere). A
 * interface só decide o que MOSTRAR; quem permite ou recusa é sempre o servidor.
 * `manter_preco` é acrescentada à parte, só quando existe efeito excluível pendente.
 */
export const ACOES_POR_ESTADO: Readonly<Record<EstadoDecisao, readonly AcaoDecisao[]>> = {
  pendente: ['aprovar', 'revisar', 'adiar', 'rejeitar'],
  em_revisao: ['retomar', 'rejeitar'],
  adiada: ['retomar', 'revisar'],
  aprovada: [],
  rejeitada: [],
  invalidada: [],
  expirada: [],
};

export const ROTULO_EFEITO_ESTADO = {
  pendente: 'Pendente',
  concluido: 'Concluído',
  excluido: 'Excluído (preço mantido)',
} as const;

// ---------- erros e recusas do servidor ----------
const RECUSA_LOTE: Readonly<Record<string, string>> = {
  LOTE_VAZIO: 'Nenhuma proposta foi selecionada.',
  PROPOSTA_REPETIDA: 'Uma proposta aparece duas vezes na seleção.',
  VERSAO_OBSOLETA: 'A proposta foi alterada depois que a tela foi carregada.',
  ESTADO_INVALIDO: 'A proposta não está mais aguardando decisão.',
  ACAO_SENSIVEL: 'Ação sensível: exige autorização específica e não entra em lote.',
  DECISAO_INDIVIDUAL_OBRIGATORIA: 'Exige decisão individual (por exemplo, mudança de preço).',
  BLOQUEIOS_PENDENTES: 'Tem bloqueios pendentes.',
  CICLO_DE_DEPENDENCIAS: 'As dependências formam um ciclo.',
  CONJUNTO_INSEPARAVEL_INCOMPLETO:
    'Faltam propostas que precisam ser aprovadas juntas (conjunto inseparável).',
  DEPENDENCIA_NAO_ATENDIDA: 'Depende de outra proposta que ainda não foi aprovada e executada.',
};
export const descreverRecusa = (motivo: string): string => RECUSA_LOTE[motivo] ?? motivo;

export interface MensagemErro {
  titulo: string;
  orientacao: string;
  /** A tela deve ser recarregada para refletir o estado atual do servidor. */
  recarregar: boolean;
  codigo: string | null;
}

const POR_CODIGO: Readonly<Record<string, Omit<MensagemErro, 'codigo'>>> = {
  VERSAO_OBSOLETA: {
    titulo: 'A proposta mudou antes da sua decisão.',
    orientacao:
      'Atualizamos a tela. Confira o novo conteúdo e decida de novo, se ainda fizer sentido.',
    recarregar: true,
  },
  CONCORRENCIA: {
    titulo: 'Outra decisão foi registrada ao mesmo tempo.',
    orientacao: 'Nada foi duplicado. Atualizamos a tela para mostrar a situação atual.',
    recarregar: true,
  },
  DECISAO_CONFLITANTE: {
    titulo: 'Já existe outra decisão para esta versão da proposta.',
    orientacao: 'Atualizamos a tela. Uma decisão registrada não é sobrescrita.',
    recarregar: true,
  },
  TRANSICAO_INVALIDA: {
    titulo: 'Esta decisão não é possível no estado atual da proposta.',
    orientacao: 'Atualizamos a tela para mostrar o estado atual.',
    recarregar: true,
  },
  ACAO_SENSIVEL_NAO_HABILITADA: {
    titulo: 'Ação sensível ainda não habilitada.',
    orientacao:
      'Ações sensíveis exigem autorização específica e integração habilitada; nada foi feito.',
    recarregar: false,
  },
  LOTE_RECUSADO: {
    titulo: 'O servidor recusou a aprovação em lote.',
    orientacao: 'Nenhuma proposta do lote foi aprovada. Veja os motivos abaixo.',
    recarregar: true,
  },
  PROPOSTA_NAO_ENCONTRADA: {
    titulo: 'A proposta não foi encontrada.',
    orientacao: 'Ela pode ter sido removida ou não pertencer a esta empresa.',
    recarregar: true,
  },
  MANTER_PRECO_NAO_APLICAVEL: {
    titulo: 'Manter o preço não se aplica a esta proposta.',
    orientacao: 'Aprove ou rejeite a proposta inteira.',
    recarregar: true,
  },
  RETOMADA_NAO_APLICAVEL: {
    titulo: 'A execução desta proposta não pode ser retomada agora.',
    orientacao: 'Só propostas aprovadas com execução parcial ou com falha podem ser retomadas.',
    recarregar: true,
  },
  CICLO_DE_DEPENDENCIAS: {
    titulo: 'As dependências das propostas formam um ciclo.',
    orientacao: 'Nada foi aprovado. É um problema da proposta, não da sua decisão.',
    recarregar: false,
  },
  OBSOLETA: {
    titulo: 'A proposta ficou desatualizada em relação aos dados atuais.',
    orientacao: 'Nada foi aprovado. Peça uma nova análise com os dados atuais.',
    recarregar: true,
  },
  NOVOS_CANDIDATOS: {
    titulo: 'Surgiram novas possibilidades desde que a proposta foi criada.',
    orientacao: 'Nada foi aprovado. Peça uma nova análise.',
    recarregar: true,
  },
  DEPENDENCIA_FALHOU: {
    titulo: 'Uma proposta da qual esta depende falhou.',
    orientacao: 'Nada foi aprovado. Resolva a dependência primeiro.',
    recarregar: true,
  },
  DEPENDENCIA_PENDENTE: {
    titulo: 'Esta proposta depende de outra que ainda não foi aprovada e executada.',
    orientacao:
      'Decida a proposta da qual ela depende primeiro (ou aprove o conjunto inseparável em lote).',
    recarregar: true,
  },
  CONJUNTO_INSEPARAVEL_INCOMPLETO: {
    titulo: 'Faltam propostas que precisam ser aprovadas juntas.',
    orientacao: 'Selecione o conjunto inseparável completo e aprove em lote.',
    recarregar: true,
  },
  BLOQUEIOS_PENDENTES: {
    titulo: 'A proposta tem bloqueios pendentes.',
    orientacao: 'Resolva os bloqueios listados antes de aprovar.',
    recarregar: true,
  },
  MOTIVO_OBRIGATORIO: {
    titulo: 'Para rejeitar, informe o motivo.',
    orientacao: 'Nada foi registrado. Escreva o motivo da rejeição e confirme de novo.',
    recarregar: false,
  },
  ENTRADA_INVALIDA: {
    titulo: 'O pedido de decisão não foi aceito pelo servidor.',
    orientacao: 'Nada foi registrado. Atualize a página e tente de novo.',
    recarregar: true,
  },
};

/** Traduz um erro da API em mensagem para a pessoa (sem texto livre do servidor). */
export function mensagemDeErro(e: ErroApi): MensagemErro {
  const conhecida = e.codigo === null ? undefined : POR_CODIGO[e.codigo];
  if (conhecida) return { ...conhecida, codigo: e.codigo };
  switch (e.tipo) {
    case 'sem-permissao':
      return {
        titulo: 'Seu perfil não tem permissão para esta decisão.',
        orientacao: 'O servidor recusou; nada foi registrado.',
        recarregar: false,
        codigo: e.codigo,
      };
    case 'nao-autenticado':
      return {
        titulo: 'Sua sessão não está mais identificada.',
        orientacao: 'Nada foi registrado. Recarregue a página para identificar a sessão.',
        recarregar: false,
        codigo: e.codigo,
      };
    case 'resposta-invalida':
      return {
        titulo: 'Não foi possível confirmar o resultado da decisão.',
        orientacao:
          'O servidor respondeu em um formato inesperado. A decisão pode ter sido registrada: use "Verificar situação" antes de tentar de novo.',
        recarregar: true,
        codigo: e.codigo,
      };
    case 'rede':
      return {
        titulo: 'Não foi possível confirmar se a decisão foi registrada.',
        orientacao:
          'A conexão falhou. Use "Verificar situação" para conferir antes de decidir de novo: o servidor não duplica uma decisão repetida.',
        recarregar: true,
        codigo: e.codigo,
      };
    case 'servidor':
      return {
        titulo: 'O servidor não conseguiu concluir a decisão.',
        orientacao: 'Use "Verificar situação" para conferir se algo foi registrado.',
        recarregar: true,
        codigo: e.codigo,
      };
    default:
      return {
        titulo: 'O servidor recusou a decisão.',
        orientacao: 'Atualize a tela e confira o estado da proposta.',
        recarregar: true,
        codigo: e.codigo,
      };
  }
}

/**
 * Módulo onde o efeito de uma proposta aprovada e executada aparece (atalho de navegação; não
 * decide nem executa nada). Tipos sem módulo próprio não ganham atalho.
 */
const MODULO_POR_PREFIXO: readonly (readonly [string, string, string])[] = [
  ['receita.', '/receitas', 'Receitas'],
  ['produto.', '/receitas', 'Receitas'],
  ['ficha_tecnica.', '/receitas', 'Receitas'],
  ['insumo.', '/estoque', 'Estoque'],
  ['estoque.', '/estoque', 'Estoque'],
  ['lote.', '/estoque', 'Estoque'],
  ['inventario.', '/estoque', 'Estoque'],
  ['preco.', '/precificacao', 'Precificação'],
  ['parametros.', '/precificacao', 'Precificação'],
  ['custo.', '/precificacao', 'Precificação'],
  ['compra.', '/compras', 'Compras'],
  ['fornecedor.', '/compras', 'Compras'],
  ['producao.', '/producao', 'Produção'],
  ['pedido.', '/pedidos', 'Pedidos'],
  ['venda.', '/pedidos', 'Pedidos'],
  ['parcela.', '/financeiro', 'Financeiro'],
  ['fechamento.', '/fechamentos', 'Fechamentos'],
  ['compromisso.', '/planner', 'Planner'],
  ['rotina.', '/planner', 'Planner'],
  ['conteudo.', '/conteudo', 'Conteúdo'],
  ['meta.', '/metas', 'Metas'],
  ['cliente.', '/atendimento', 'Atendimento'],
  ['atendimento.', '/atendimento', 'Atendimento'],
];
export const moduloDaAcao = (tipo: string): { caminho: string; nome: string } | null => {
  const m = MODULO_POR_PREFIXO.find(([prefixo]) => tipo.startsWith(prefixo));
  return m ? { caminho: m[1], nome: m[2] } : null;
};
