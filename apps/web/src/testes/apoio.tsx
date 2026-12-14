import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { App, type PropsApp } from '../app/App';
import type { Perfil, Permissao } from '../sessao/permissoes';
import { contrato } from './contratos';

/**
 * Fixtures de sessão por perfil. DEVEM coincidir com apps/api/src/auth/rbac.ts: o teste
 * `sessao/contrato-rbac.test.ts` lê esse arquivo como texto e compara (sem importá-lo).
 */
export const PERMISSOES_TODAS: readonly Permissao[] = [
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
];

export const FIXTURE_PERFIS: Readonly<Record<Perfil, readonly Permissao[]>> = {
  proprietaria: PERMISSOES_TODAS,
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

export const USUARIOS_DEV: Readonly<Record<string, Perfil>> = {
  'dev-proprietaria': 'proprietaria',
  'dev-producao': 'producao',
  'dev-atendimento': 'atendimento',
  'dev-marketing': 'marketing',
};

/** Valores-sentinela: textos livres e campos protegidos que nunca podem aparecer na tela. */
export const SENTINELA = {
  descricao: 'SENTINELA_DESCRICAO_LIVRE',
  evidencia: 'SENTINELA_EVIDENCIA_CONCLUSAO',
  motivo: 'SENTINELA_MOTIVO_CANCELAMENTO',
  detalhes: 'SENTINELA_DETALHES_ALERTA',
  observacoes: 'SENTINELA_OBSERVACOES',
  cliente: 'SENTINELA_NOME_CLIENTE',
} as const;

export const SENTINELAS_DE_TEXTO_LIVRE = [
  SENTINELA.evidencia,
  SENTINELA.motivo,
  SENTINELA.detalhes,
  SENTINELA.observacoes,
  SENTINELA.cliente,
];

type Manipulador = (ctx: { usuario: string; perfil: Perfil; url: URL }) => unknown;

export interface Chamada {
  caminho: string;
  usuario: string | null;
  metodo: string;
  cabecalhos: Record<string, string>;
}

export interface ApiFalsa {
  fetch: typeof fetch;
  chamadas: Chamada[];
  /** Respostas por rota (prefixo do caminho sem query). Valor: dados, função ou 'falha'. */
  definir: (rota: string, resposta: Manipulador | unknown | 'falha-500' | 'falha-rede') => void;
  /** Segura a resposta de uma rota até `liberar()` ser chamado. */
  reter: (rota: string) => { liberar: () => void };
  contar: (rota: string) => number;
}

export const INDICADORES_PADRAO = {
  calculado_sem_ia: true,
  periodo: { inicio: '2026-11-01', fim: '2026-11-27' },
  faturamento: {
    reconhecido_centavos: 150000,
    devolucoes_centavos: 5000,
    liquido_centavos: 145000,
    entregas: 4,
    qualidade: 'confirmado',
  },
  relatado: {
    ocorrencias_pendentes: 0,
    valor_relatado_centavos: 0,
    qualidade: 'relatado_nao_confirmado',
  },
  previsao: { pedidos_a_entregar: 0, valor_a_entregar_centavos: 0, qualidade: 'previsao' },
  pedidos_no_corte: {},
  caixa: {
    por_tipo_centavos: {},
    variacao_centavos: 32050,
    contas: [
      {
        conta_id: 'c1',
        nome: 'Conta principal',
        saldo_inicial_periodo: 1000,
        saldo_final: 33050,
        situacao: 'conhecido',
      },
      {
        conta_id: 'c2',
        nome: 'Caixa físico',
        saldo_inicial_periodo: null,
        saldo_final: null,
        situacao: 'desconhecido',
      },
    ],
    qualidade: 'incompleto',
  },
  contas_a_receber: {
    aberto_centavos: 80000,
    vencido_centavos: 12000,
    proximos_30_dias_centavos: 0,
  },
  contas_a_pagar: { aberto_centavos: 45000, vencido_centavos: 0, proximos_30_dias_centavos: 0 },
  despesas_competencia_centavos: 23450,
  nao_alocado: { movimentos: 0, valor_centavos: 0 },
  resultado: { lucro: null, margem: null, motivo: 'Q7_PENDENTE', observacao: 'texto do servidor' },
  fatos: {},
  pendencias: ['MOVIMENTO_NAO_CONCILIADO:2'],
  completo: false,
};

export const PROPOSTAS_PADRAO = {
  propostas: [
    {
      id: 'p1',
      grupo_id: 'g1',
      agente_id: 'precificacao',
      action_type: 'propor_preco',
      objeto_tipo: 'produto',
      objeto_id: 'x',
      estado_decisao: 'pendente',
      estado_execucao: 'nao_iniciada',
      versao: 1,
      individual: 1,
      bloqueios: [],
      titulo: 'Reajuste do brigadeiro',
    },
    {
      id: 'p2',
      grupo_id: 'g2',
      agente_id: 'producao',
      action_type: 'propor_compra',
      objeto_tipo: 'compra',
      objeto_id: 'y',
      estado_decisao: 'pendente',
      estado_execucao: 'nao_iniciada',
      versao: 1,
      individual: 1,
      bloqueios: ['ESTOQUE'],
      titulo: 'Compra de leite condensado',
    },
  ],
};

export const ALERTAS_OPERACIONAIS_PADRAO = {
  alertas: [
    {
      id: 'a1',
      empresa_id: 'emp-a',
      dominio: 'validade_alimentar',
      item_tipo: 'lote',
      item_id: 'lote-1',
      janela: '7d',
      detalhes: { nota: SENTINELA.detalhes },
      estado: 'aberto',
    },
  ],
};

export const ALERTAS_COMPROMISSOS_PADRAO = {
  dominio: 'compromisso',
  alertas: [
    {
      id: 'ac1',
      item_tipo: 'compromisso',
      item_id: 'cm1',
      tipo_compromisso: 'entrega',
      responsavel: 'producao',
      janela: 'amanha',
      detalhes: { nota: SENTINELA.detalhes },
      estado: 'aberto',
    },
  ],
};

export const ALERTAS_FINANCEIROS_PADRAO = {
  dominio: 'vencimento_financeiro',
  alertas: [
    {
      id: 'af1',
      item_tipo: 'parcela',
      item_id: 'parc-1',
      janela: 'vencida',
      detalhes: { nota: SENTINELA.detalhes },
      estado: 'aberto',
    },
  ],
};

export const COMPROMISSOS_PADRAO = {
  compromissos: [
    {
      id: 'cm1',
      tipo: 'entrega',
      origem_tipo: 'pedido',
      origem_id: 'ped-1',
      responsavel: 'producao',
      descricao: SENTINELA.descricao,
      prazo: '2026-11-30',
      estado: 'pendente',
      evidencia_conclusao: null,
      motivo_cancelamento: null,
    },
    {
      id: 'cm2',
      tipo: 'tarefa',
      origem_tipo: 'x',
      origem_id: 'y',
      responsavel: 'planner',
      descricao: 'outra',
      prazo: null,
      estado: 'concluido',
      evidencia_conclusao: SENTINELA.evidencia,
      motivo_cancelamento: null,
    },
    {
      id: 'cm3',
      tipo: 'pedido',
      origem_tipo: 'x',
      origem_id: 'z',
      responsavel: 'atendimento',
      descricao: 'cancelado',
      prazo: '2026-12-02',
      estado: 'cancelado',
      evidencia_conclusao: null,
      motivo_cancelamento: SENTINELA.motivo,
    },
  ],
};

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

/** Permissão exigida por rota, como no servidor real (rotas-02a/02b/02c3 e app.ts). */
const EXIGE: Record<string, Permissao> = {
  '/api/sessao': 'sessao:ler',
  '/api/sessao/nome': 'sessao:ler',
  '/api/empresa/perfil': 'sessao:ler',
  '/api/empresa/logo': 'sessao:ler',
  '/api/indicadores': 'indicadores:ler',
  '/api/aprovacoes': 'aprovacoes:ler',
  '/api/alertas': 'alertas:ler',
  '/api/alertas/prazos': 'alertas:ler',
  '/api/compromissos': 'alertas:ler',
  '/api/pedidos': 'pedidos:ler',
  '/api/producoes': 'producao:ler',
  '/api/producao/execucoes': 'producao:ler',
  '/api/suporte/chamados': 'sessao:ler',
  '/api/conselho/salas': 'entradas:ler',
  '/api/precificacao/lucro': 'financeiro:ler',
  '/api/compras': 'compras:ler',
  '/api/compras/cmp-1': 'compras:ler',
  '/api/memoria/produtos': 'cardapio:ler',
  '/api/memoria/insumos': 'memoria:ler',
  '/api/memoria/receitas': 'receitas:ler',
  '/api/ocorrencias-entrega': 'pedidos:ler',
  '/api/fornecedores': 'compras:ler',
  '/api/conteudos': 'conteudo:ler',
  '/api/metricas-conteudo': 'conteudo:ler',
  '/api/rotinas': 'alertas:ler',
  '/api/auditoria': 'auditoria:ler',
  '/api/materiais': 'conteudo:ler',
  '/api/materiais/mat-1': 'conteudo:ler',
  '/api/campanhas/conferencia': 'conteudo:ler',
  '/api/metas': 'financeiro:ler',
  '/api/metas/meta-1/historico': 'financeiro:ler',
  '/api/comercial/inteligencia': 'financeiro:ler',
  '/api/fechamentos': 'indicadores:ler',
  '/api/fechamentos-comparar': 'indicadores:ler',
  '/api/fechamentos/fech-1': 'indicadores:ler',
  '/api/fechamentos/fech-1/operacao': 'indicadores:ler',
  '/api/minha-memoria': 'sessao:ler',
  '/api/financeiro/relatorio': 'financeiro:ler',
  '/api/clientes': 'clientes:ler',
  '/api/clientes/analise': 'clientes:ler',
  '/api/canais': 'clientes:ler',
  '/api/respostas-rapidas': 'clientes:ler',
  '/api/simulacoes/equilibrio-mix': 'financeiro:ler',
  '/api/social/contas': 'conteudo:ler',
  '/api/social/publicacoes': 'conteudo:ler',
  '/api/social/painel': 'conteudo:ler',
  '/api/social/metricas': 'conteudo:ler',
  '/api/social/tendencias': 'conteudo:ler',
  '/api/atendimento/central': 'clientes:ler',
  '/api/social/whatsapp/conversa': 'clientes:ler',
  '/api/social/whatsapp/resumo': 'clientes:ler',
  '/api/automacao/limites': 'clientes:ler',
  '/api/social/whatsapp/enviar': 'clientes:ler',
  '/api/social/copy/estudio': 'conteudo:ler',
  '/api/social/whatsapp/atendimento': 'clientes:ler',
  '/api/estoque/inventarios': 'estoque:ler',
  '/api/estoque/inventarios/inv-1': 'estoque:ler',
  '/api/empresa/configuracao': 'sessao:ler',
  '/api/agentes/consumo': 'auditoria:ler',
  '/api/simulacoes/promocao': 'indicadores:ler',
  '/api/tabula/rodadas': 'entradas:ler',
  '/api/atendimentos': 'clientes:ler',
  '/api/acesso/usuarios': 'configuracoes:alterar',
  '/api/conteudos/cont-1/historico': 'conteudo:ler',
};

/** Pedido e produção de HOJE (27/11/2026) para o painel. Os campos protegidos existem de propósito: a tela não pode mostrá-los. */
export const PEDIDO_DE_HOJE = {
  id: 'ped-aaaa1111',
  origem: 'pedido',
  estado: 'confirmado',
  modalidade: 'retirada',
  data_pedido: '2026-11-25',
  data_entrega_prevista: '2026-11-27',
  canal: null,
  cliente_nome: SENTINELA.cliente,
  cliente_contato: null,
  observacoes: SENTINELA.observacoes,
};
export const PRODUCAO_DE_HOJE = {
  id: 'prod-bbbb2222',
  receita_versao_id: 'rv-1',
  produto_id: 'pr-1',
  estado: 'planejada',
  unidades_planejadas: 12,
  data_planejada: '2026-11-27',
  unidades_produzidas: null,
  perdas_unidades: null,
  evidencia: SENTINELA.evidencia,
  lote_produto_id: null,
  realizada_em: null,
};

/**
 * API simulada. Autentica pelo cabeçalho de desenvolvimento (como o servidor real) e aplica o RBAC
 * das fixtures: 401 sem identidade, 403 sem permissão. Registra toda chamada.
 */
/** Resposta de GET /api/precificacao/lucro (fictícia): um produto completo e um com dados faltando. */
export const LUCRO_PADRAO = {
  calculado_sem_ia: true,
  limite_alerta_pb: 500,
  parametros_numero: 2,
  alertas_aumento_de_custo: [{ insumo_id: 'i1', nome: 'Leite condensado', variacao_pb: 1250 }],
  produtos: [
    {
      produto_id: 'p1',
      nome: 'Bolo de pote',
      preco_venda_centavos: 1200,
      custo_producao_medio: { disponibilidade: 'completo', centavos: 1100, faltantes: [] },
      custo_producao_reposicao_centavos: 1200,
      margem_contribuicao: { disponibilidade: 'completo', centavos: 700, faltantes: [] },
      margem_contribuicao_pb: { disponibilidade: 'completo', pb: 5833, faltantes: [] },
      lucro_estimado: { disponibilidade: 'estimado', centavos: -100, faltantes: [] },
      margem_lucro_estimada_pb: { disponibilidade: 'estimado', pb: -833, faltantes: [] },
      markup_pb: { disponibilidade: 'completo', pb: 909, faltantes: [] },
      pendencias: [],
    },
    {
      produto_id: 'p2',
      nome: 'Brigadeiro',
      preco_venda_centavos: 300,
      custo_producao_medio: {
        disponibilidade: 'indisponivel',
        centavos: null,
        faltantes: ['mão de obra'],
      },
      custo_producao_reposicao_centavos: null,
      margem_contribuicao: {
        disponibilidade: 'indisponivel',
        centavos: null,
        faltantes: ['imposto'],
      },
      margem_contribuicao_pb: { disponibilidade: 'indisponivel', pb: null, faltantes: ['imposto'] },
      lucro_estimado: {
        disponibilidade: 'indisponivel',
        centavos: null,
        faltantes: ['imposto', 'mão de obra'],
      },
      margem_lucro_estimada_pb: {
        disponibilidade: 'indisponivel',
        pb: null,
        faltantes: ['imposto'],
      },
      markup_pb: { disponibilidade: 'indisponivel', pb: null, faltantes: ['mão de obra'] },
      pendencias: [],
    },
  ],
};

export function criarApiFalsa(): ApiFalsa {
  const chamadas: Chamada[] = [];
  const respostas = new Map<string, Manipulador | unknown>();
  const retidas = new Map<string, Promise<void>>();

  // Como o servidor real, devolve o período SOLICITADO.
  respostas.set('/api/indicadores', (c: { url: URL }) => ({
    ...INDICADORES_PADRAO,
    periodo: {
      inicio: c.url.searchParams.get('inicio'),
      fim: c.url.searchParams.get('fim'),
    },
  }));
  respostas.set('/api/suporte/chamados', { chamados: [] });
  respostas.set('/api/aprovacoes', PROPOSTAS_PADRAO);
  respostas.set('/api/alertas', ALERTAS_OPERACIONAIS_PADRAO);
  respostas.set('/api/compromissos', COMPROMISSOS_PADRAO);
  respostas.set('/api/pedidos', (c: { url: URL }) => {
    const pedidos = c.url.searchParams.get('estado') === 'confirmado' ? [PEDIDO_DE_HOJE] : [];
    return { pedidos, total: pedidos.length, limite: 200, proximo_cursor: null };
  });
  respostas.set('/api/producoes', { producoes: [PRODUCAO_DE_HOJE] });
  respostas.set('/api/precificacao/lucro', LUCRO_PADRAO);
  respostas.set('/api/memoria/insumos', { insumos: [] });
  respostas.set('/api/ocorrencias-entrega', { ocorrencias: [] });
  const MATERIAL = {
    id: 'mat-1',
    categoria: 'mascote',
    natureza: 'aprovado',
    nome: 'Potinho (arte fictícia)',
    descricao: null,
    etiquetas: 'oficial',
    formato_arquivo: 'webp',
    localizacao: 'assets/identidade-visual/referencias/04-guia-visual-mascote-potinho.webp',
    sha256: 'a'.repeat(64),
    status: 'ativo',
    versao: 1,
  };
  respostas.set('/api/social/painel', {
    modo: 'simulado',
    aviso: 'Integrações externas desativadas: nada é publicado nem enviado fora do sistema.',
    publicacoes_por_estado: { agendada: 2, incerta: 1 },
    exigem_decisao: 1,
    mensagens_novas: 3,
    tokens_a_renovar: [],
    sugestoes: [
      { tipo: 'mensagem_sem_resposta', item_id: 'sm-1', detalhes: {} },
      { tipo: 'recompra_em_atraso', item_id: 'cli-1', detalhes: {} },
    ],
    proximas: [],
  });
  respostas.set('/api/social/metricas', {
    metricas: [{ origem: 'simulado', alcance: 10 }],
    total_real: null,
    aviso: 'Dados "simulado" ficam fora dos totais.',
  });
  respostas.set('/api/social/tendencias', {
    disponivel: false,
    explicacao: 'Pesquisa externa desativada: nenhuma tendência é inventada.',
  });
  respostas.set('/api/auditoria', {
    registros: [
      {
        id: 'aud-1',
        ocorrido_em: 1796000000000,
        ator_tipo: 'usuario',
        ator_id: 'SEGREDO-ATOR-ID',
        acao: 'entrada_aprovada',
        entidade: 'entrada',
        entidade_id: 'SEGREDO-ENTIDADE-ID',
        fonte: 'central',
      },
    ],
  });
  respostas.set('/api/rotinas', {
    hoje: '2027-01-04',
    rotinas: [
      {
        id: 'rot-1',
        tipo: 'lembrete',
        titulo: 'Conferir validade dos lotes (fictício)',
        descricao: null,
        frequencia: 'semanal',
        intervalo: 1,
        dias_semana: '1',
        dia_do_mes: null,
        inicio: '2027-01-04',
        fim: null,
        antecedencia_dias: 1,
        estado: 'ativa',
        versao: 2,
        ocorrencias: [
          { data: '2027-01-04', situacao: 'hoje', lembrar_em: '2027-01-03' },
          { data: '2027-01-11', situacao: 'prevista', lembrar_em: '2027-01-10' },
        ],
      },
    ],
  });
  respostas.set('/api/materiais', {
    materiais: [
      MATERIAL,
      {
        ...MATERIAL,
        id: 'mat-2',
        categoria: 'referencia',
        natureza: 'referencia',
        nome: 'Referência fictícia',
        localizacao: 'https://exemplo.invalido/x.png',
        sha256: null,
      },
      {
        ...MATERIAL,
        id: 'mat-3',
        nome: 'Foto aprovada fictícia',
        categoria: 'fotografia',
        sha256: 'b'.repeat(64),
      },
    ],
  });
  respostas.set('/api/materiais/mat-1', {
    material: MATERIAL,
    conteudos: [{ id: 'cont-1', titulo: 'Post fictício de Páscoa', categoria: 'publicacao' }],
    versoes: [{ versao: 1, dados: { natureza: 'aprovado' }, proposta_id: 'p', criado_em: 1 }],
  });
  respostas.set('/api/campanhas/conferencia', { campanhas: [] });
  respostas.set('/api/atendimento/central', (c: { url: URL }) => ({
    busca: c.url.searchParams.get('q'),
    mensagens_rede: [
      {
        id: 'sm-1',
        conta_id: 'ct-zap',
        plataforma: 'whatsapp',
        contato_externo: 'contato fictício',
        texto: 'Quero encomendar brigadeiros',
        recebida_em: 1,
        estado: 'nova',
        cliente_id: null,
      },
    ],
    atendimentos: [],
  }));
  respostas.set('/api/automacao/limites', {
    limites: [
      {
        chave: 'mensagem_sem_resposta_horas',
        unidade: 'horas',
        valor: null,
        versao: null,
        ativo: false,
      },
      { chave: 'conteudo_sem_agenda_dias', unidade: 'dias', valor: 5, versao: 2, ativo: true },
    ],
  });
  respostas.set('/api/social/whatsapp/resumo', {
    conversas: { total: 3, janela_aberta: 1, atendimento_humano: 2 },
    entrega: { sent: 5, delivered: 4, read: 2, failed: 1 },
    mensagens_cobraveis_30_dias: [{ categoria: 'utilidade', quantidade: 2 }],
    observacao:
      'Quantidades informadas pela Meta. Valores em reais dependem da tabela de preços contratada: não calculados nem estimados.',
  });
  respostas.set('/api/social/whatsapp/conversa', {
    situacao: { janela_aberta: true, consentimento: 'desconhecido', atendimento: 'assistente' },
    mensagens: [
      { sentido: 'recebida', texto: 'Quero encomendar brigadeiros', em: 1 },
      {
        sentido: 'enviada',
        texto: 'Claro!',
        em: 2,
        estado: 'simulada',
        explicacao: null,
        tipo: 'texto_livre',
      },
    ],
  });
  respostas.set('/api/social/whatsapp/enviar', {
    estado: 'simulada',
    explicacao: null,
    simulado: true,
  });
  respostas.set('/api/social/copy/estudio', {
    acao: 'criar',
    aviso: null,
    disponivel: true,
    formato: 'legenda',
    estrutura: 'aida',
    partes: [
      { rotulo: 'Atenção', texto: 'Um carinho em forma de doce: Bolo fictício.' },
      { rotulo: 'Ação', texto: 'Chame no direct para encomendar.' },
    ],
    texto: 'Um carinho em forma de doce: Bolo fictício.\n\nChame no direct para encomendar.',
    limite: 2200,
    caracteres: 80,
    hashtags: [],
    dados_usados: ['produto'],
  });
  respostas.set('/api/social/whatsapp/atendimento', { atendimento: 'humano' });
  respostas.set('/api/social/contas', {
    modo: 'simulado',
    contas: [
      { id: 'sc-1', plataforma: 'instagram', nome: 'Conta fictícia', modo: 'simulado', ativa: 1 },
    ],
  });
  respostas.set('/api/social/publicacoes', {
    modo: 'simulado',
    publicacoes: [
      {
        id: 'sp-1',
        conteudo_id: 'cont-1',
        conta_id: 'sc-1',
        plataforma: 'instagram',
        legenda: 'Legenda aprovada fictícia',
        material_id: null,
        agendada_para: Date.UTC(2027, 2, 20, 13, 0),
        estado: 'agendada',
        id_externo: null,
        observacao: null,
        titulo: 'Post fictício de Páscoa',
      },
    ],
  });
  respostas.set('/api/metricas-conteudo', {
    quantidade: 2,
    total: { alcance: 1500, curtidas: 80, conversoes: null },
    informado_em: { alcance: 2, curtidas: 1, conversoes: 0 },
    grupos: [
      {
        chave: 'cont-1',
        rotulo: 'Post fictício de Páscoa',
        quantidade: 2,
        total: { alcance: 1500, curtidas: 80, conversoes: null },
        informado_em: { alcance: 2, curtidas: 1, conversoes: 0 },
      },
    ],
    aviso: 'Números informados à mão pela proprietária. Campo vazio = não informado (não é zero).',
  });
  respostas.set('/api/conteudos', {
    conteudos: [
      {
        id: 'cont-1',
        categoria: 'publicacao',
        titulo: 'Post fictício de Páscoa',
        plataforma: 'instagram',
        formato: 'carrossel',
        data_prevista: '2027-03-20',
        legenda: null,
        objetivo: 'Divulgar a linha de Páscoa',
        status: 'rascunho',
        campanha_id: null,
        versao: 1,
      },
    ],
  });
  respostas.set('/api/conteudos/cont-1/historico', {
    versoes: [
      {
        versao: 1,
        dados: { titulo: 'Post fictício de Páscoa', status: 'rascunho' },
        criado_em: 1,
      },
    ],
  });
  respostas.set('/api/acesso/usuarios', {
    usuarios: [
      {
        identificador: 'dev-proprietaria',
        perfil: 'proprietaria',
        ativo: true,
        aparelhos: 2,
        sessoes_abertas: 1,
        ultimo_acesso_em: 1,
        convite_pendente_ate: null,
        voce: true,
      },
      {
        identificador: 'dev-producao',
        perfil: 'producao',
        ativo: true,
        aparelhos: 1,
        sessoes_abertas: 0,
        ultimo_acesso_em: null,
        convite_pendente_ate: null,
        voce: false,
      },
    ],
  });
  respostas.set('/api/tabula/rodadas', { rodadas: [] });
  respostas.set('/api/simulacoes/promocao', {
    simulacao_sem_gravacao: true,
    executado: false,
    contribuicaoTotalCentavos: -500,
    perdaEstimadaCentavos: 500,
    abaixoDoEquilibrio: true,
    decisao: 'EXIGE decisão excepcional explícita da proprietária (G-06-05; T-10)',
  });
  respostas.set('/api/empresa/configuracao', {
    calculado_sem_ia: true,
    dominios: [
      {
        id: 'identificacao',
        titulo: 'Identificação da empresa',
        estado: 'parcial',
        versao: 1,
        campos: [
          {
            chave: 'nome_fantasia',
            rotulo: 'Nome fantasia',
            valor: 'Doceria Fictícia',
            informado: true,
          },
          { chave: 'cidade', rotulo: 'Cidade', valor: null, informado: false },
        ],
        pendencias: ['Cidade: não informado'],
        onde_alterar: 'Planner → Informar',
        somente_leitura: false,
      },
      {
        id: 'financeiro',
        titulo: 'Parâmetros financeiros (Q7)',
        estado: 'pendente',
        campos: [
          {
            chave: 'valor_hora_centavos',
            rotulo: 'Valor da hora de trabalho',
            valor: null,
            informado: false,
          },
        ],
        pendencias: ['Valor da hora de trabalho: a definir pela proprietária'],
        onde_alterar: '/informar',
        somente_leitura: true,
      },
    ],
    guardioes: [
      { id: 'planner', area: 'Planner', titulo: 'Sábio do Tempo e da Memória', ferramentas: 10 },
    ],
    pesquisa_externa: { ativa: false, observacao: 'Desligada' },
    roteiro: [
      { id: 'identificacao', titulo: 'Identificar a empresa', estado: 'feito', onde: '/informar' },
      {
        id: 'horarios',
        titulo: 'Definir horários de funcionamento',
        estado: 'pendente',
        onde: '/informar',
      },
    ],
    progresso: { feitos: 1, total: 2 },
  });
  respostas.set('/api/estoque/inventarios', {
    inventarios: [
      {
        id: 'inv-1',
        estado: 'aberto',
        observacao: 'Contagem fictícia',
        aberto_em: 1800000000000,
        encerrado_em: null,
        lotes: 2,
        contados: 1,
      },
    ],
  });
  respostas.set('/api/estoque/inventarios/inv-1', {
    inventario: { id: 'inv-1', estado: 'aberto' },
    lotes: [
      {
        lote_id: 'lote-aaaa1111',
        item: 'Mistura fictícia',
        dimensao: 'massa',
        validade: '2027-02-01',
        saldo_milesimos: 5000,
        contagem: { quantidade_milesimos: 4000, justificativa: 'Quebra fictícia' },
        situacao: 'divergente',
      },
      {
        lote_id: 'lote-bbbb2222',
        item: 'Açúcar fictício',
        dimensao: 'massa',
        validade: null,
        saldo_milesimos: 2000,
        contagem: null,
        situacao: 'nao_contado',
      },
    ],
    apuracao: {
      divergencias: [{}],
      semDivergencia: [],
      naoContados: ['lote-bbbb2222'],
      movimentadosAposAbertura: [],
    },
    divergencias_registradas: [],
  });
  respostas.set('/api/respostas-rapidas', {
    respostas: [
      {
        id: 'rr-1',
        titulo: 'Confirmação',
        texto: 'Oi {{nome_cliente}}! Seu pedido está confirmado.',
        canal: 'whatsapp',
        ativa: 1,
        versao: 1,
      },
    ],
  });
  respostas.set('/api/canais', {
    canais: [
      {
        canal: 'whatsapp',
        tom: 'Caloroso e curto',
        horario_atendimento: null,
        mensagem_saudacao: 'Olá! Como posso ajudar?',
        mensagem_fora_horario: null,
        mensagem_encerramento: null,
        orientacoes: null,
        versao: 1,
        atualizado_em: 1,
      },
    ],
    nao_configurados: ['instagram', 'email'],
  });
  respostas.set('/api/clientes/analise', {
    criterio_recorrente: '2 ou mais pedidos vinculados (ajustável por ?min=)',
    hoje: '2027-01-15',
    clientes: [
      {
        id: 'cli-1',
        nome: 'Maria Fictícia',
        pedidos: 2,
        ultimo_pedido: '2027-01-09',
        intervalo_medio_dias: 7,
        dias_desde_ultimo: 6,
        recompra_esperada_em: '2027-01-16',
        recompra_em_atraso: false,
        recorrente: true,
      },
      {
        id: 'cli-2',
        nome: 'João Fictício',
        pedidos: 0,
        ultimo_pedido: null,
        intervalo_medio_dias: null,
        dias_desde_ultimo: null,
        recompra_esperada_em: null,
        recompra_em_atraso: null,
        recorrente: false,
      },
    ],
    sem_vinculo: 1,
    duplicidades: [
      {
        motivo: 'mesmo_nome',
        clientes: [
          { id: 'cli-1', nome: 'Maria Fictícia', ativo: true },
          { id: 'cli-9', nome: 'maria fictícia', ativo: true },
        ],
      },
    ],
    aviso: 'Duplicidades são apenas sinais. Nada é unido automaticamente.',
  });
  respostas.set('/api/clientes', {
    clientes: [
      {
        id: 'cli-1',
        cliente_nome: 'Cliente Fictícia',
        cliente_contato: '11 90000-0000',
        cliente_observacoes: null,
        canal: 'whatsapp',
        ativo: 1,
        versao: 1,
        atualizado_em: 1,
      },
    ],
  });
  respostas.set('/api/atendimentos', {
    atendimentos: [
      {
        id: 'at-1',
        cliente_id: 'cli-1',
        cliente_nome: 'Cliente Fictícia',
        canal: 'whatsapp',
        data: '2027-01-10',
        observacoes: 'Pediu orçamento',
        cliente_mensagem_rascunho: 'Olá! Segue o orçamento.',
        status: 'aberto',
        pedido_id: null,
        versao: 1,
      },
    ],
  });
  respostas.set('/api/financeiro/relatorio', {
    entradas_centavos: 150000,
    saidas_centavos: 40000,
    resultado_centavos: 110000,
    por_tipo: [
      { tipo: 'recebimento', quantidade: 3, delta_centavos: 150000 },
      { tipo: 'pagamento', quantidade: 2, delta_centavos: -40000 },
    ],
    titulos_em_aberto: [{ natureza: 'pagar', titulos: 1, em_aberto_centavos: 25000 }],
  });
  respostas.set('/api/minha-memoria', {
    memorias: [
      {
        id: 'mem-1',
        guardiao: 'financeiro',
        conteudo: 'Nota fictícia: prefere resumo semanal.',
        criado_em: 1,
      },
    ],
  });
  respostas.set('/api/fechamentos', {
    fechamentos: [
      {
        id: 'fech-1',
        periodicidade: 'mensal',
        inicio: '2026-11-01',
        fim: '2026-11-30',
        numero: 1,
        completo: 0,
        fuso: 'America/Sao_Paulo',
        revisa_id: null,
        criado_em: 1796000000000,
        pendencias: ['sem_custo'],
      },
    ],
  });
  respostas.set('/api/fechamentos/fech-1', {
    fechamento: {
      id: 'fech-1',
      periodicidade: 'mensal',
      inicio: '2026-11-01',
      fim: '2026-11-30',
      fuso: 'America/Sao_Paulo',
      numero: 1,
      revisa_id: null,
      completo: 0,
      pendencias: ['MOVIMENTO_NAO_CONCILIADO:2'],
      criado_em: 1796000000000,
      snapshot: INDICADORES_PADRAO,
    },
  });
  respostas.set('/api/fechamentos/fech-1/operacao', {
    producao: {
      realizadas: 3,
      unidades_produzidas: 40,
      perdas_unidades: 2,
      realizadas_sem_perdas_informadas: 1,
      planejadas_nao_concluidas: 0,
      canceladas: 0,
    },
    estoque: null,
    compras: { quantidade: 2, total_centavos: 25050 },
    pendencias: ['PRODUCAO_SEM_PERDAS_INFORMADAS:1'],
  });
  respostas.set('/api/comercial/inteligencia', {
    calculado_sem_ia: true,
    vendas: {
      total_pedidos: 3,
      aviso: 'Poucos pedidos: o padrão ainda não é confiável. Nada foi inventado.',
      combos: [{ produtos: ['p1', 'p2'], nomes: ['Brigadeiro', 'Beijinho'], pedidos_juntos: 2 }],
      venda_cruzada: [
        { nome: 'Brigadeiro', nome_oferta: 'Beijinho', confianca_pb: 10000, pedidos_juntos: 2 },
      ],
      upsell: [{ nome: 'Brigadeiro', nome_oferta: 'Beijinho', diferenca_centavos: 100 }],
    },
    recompra: {
      clientes_com_pedido: 2,
      clientes_recorrentes: 1,
      retencao_pb: 5000,
      intervalo_medio_dias: 10,
      em_atraso: [],
    },
    ritmo_meta: [
      {
        meta_id: 'meta-1',
        nome: 'Meta fictícia de faturamento',
        categoria: 'faturamento',
        alvo: 100000,
        realizado: 25000,
        previsto_ate_hoje: 50000,
        projecao_linear: 60000,
        situacao: 'abaixo_do_ritmo',
      },
    ],
    oportunidades_estoque: [
      { produto_id: 'p1', nome: 'Brigadeiro', livre_unidades: 8, margem_bruta_pb: null },
    ],
    campanhas: [
      {
        campanha_id: 'c1',
        titulo: 'Páscoa fictícia',
        janela_dias: 7,
        pedidos_antes: 1,
        pedidos_depois: 2,
        pedidos_com_evidencia: 1,
        vendas_atribuidas_centavos: 5000,
        leitura: 'Coincidência de datas, não prova de que a campanha causou as vendas.',
      },
    ],
  });
  respostas.set('/api/metas/meta-1/historico', {
    versoes: [
      {
        versao: 1,
        dados: { nome: 'Meta fictícia de faturamento', status: 'ativa' },
        proposta_id: 'p',
        criado_em: 1,
      },
    ],
  });
  respostas.set('/api/metas', {
    calculado_sem_ia: true,
    conquistas: ['meta-2'],
    metas: [
      {
        id: 'meta-1',
        categoria: 'faturamento',
        nome: 'Meta fictícia de faturamento',
        inicio: '2027-01-01',
        fim: '2027-01-31',
        alvo: 100000,
        unidade: null,
        status: 'ativa',
        versao: 1,
        progresso: 25000,
        progresso_pb: 2500,
        atingida: false,
        conquista: false,
      },
      {
        id: 'meta-2',
        categoria: 'vendas',
        nome: 'Meta fictícia de vendas',
        inicio: '2027-01-01',
        fim: '2027-01-31',
        alvo: 10,
        unidade: null,
        status: 'ativa',
        versao: 1,
        progresso: 12,
        progresso_pb: 12000,
        atingida: true,
        conquista: true,
      },
    ],
  });
  respostas.set('/api/memoria/produtos', {
    produtos: [{ id: 'prod-1', nome: 'Bolo de pote', versao: 1, preco_venda_centavos: null }],
  });
  respostas.set('/api/compras', {
    compras: [
      {
        id: 'cmp-1',
        fornecedor_id: 'for-1',
        numero_normalizado: '1234',
        data_compra: '2026-11-20',
        total_centavos: 25050,
      },
    ],
  });
  respostas.set('/api/compras/cmp-1', {
    compra: {
      id: 'cmp-1',
      fornecedor_id: 'for-1',
      numero_normalizado: '1234',
      serie_normalizada: null,
      data_compra: '2026-11-20',
      total_centavos: 25050,
    },
    itens: [
      {
        id: 'ci-1',
        insumo_id: 'ins-1',
        ordem: 1,
        quantidade_milesimos: 2000,
        preco_total_centavos: 25050,
        lote_fornecedor: null,
        lote_id: 'lote-9999',
      },
    ],
  });
  respostas.set('/api/fornecedores', {
    fornecedores: [
      {
        id: 'for-1',
        nome: 'Atacado Doce',
        contato_oficial: 'vendas@exemplo.test',
        condicoes: '30 dias',
      },
    ],
  });
  respostas.set(
    '/api/conselho/salas',
    (c: { perfil: Perfil }) =>
      contrato(`03e/salas-${c.perfil === 'proprietaria' ? 'proprietaria' : 'producao'}`).corpo,
  );
  respostas.set('/api/alertas/prazos', (c: { url: URL }) =>
    c.url.searchParams.get('dominio') === 'vencimento_financeiro'
      ? ALERTAS_FINANCEIROS_PADRAO
      : ALERTAS_COMPROMISSOS_PADRAO,
  );

  const nomesSalvos = new Map<string, string | null>();
  const falso = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada), 'http://localhost');
    const cabecalhos: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (cabecalhos[k] = v));
    const usuario = cabecalhos['x-dev-usuario'] ?? null;
    chamadas.push({
      caminho: url.pathname + url.search,
      usuario,
      metodo: init?.method ?? 'GET',
      cabecalhos,
    });

    const porteiro = retidas.get(url.pathname);
    if (porteiro) await porteiro;
    if (init?.signal?.aborted) throw new DOMException('abortado', 'AbortError');

    const perfil = usuario ? USUARIOS_DEV[usuario] : undefined;
    if (!perfil) return json({ erro: 'NAO_AUTENTICADO' }, 401);
    const exige =
      EXIGE[url.pathname] ??
      (/^\/api\/memoria\/insumos\/[^/]+$/.test(url.pathname) ? 'memoria:ler' : undefined) ??
      (/^\/api\/producao\/execucoes\/[^/]+(\/.*)?$/.test(url.pathname)
        ? 'producao:ler'
        : undefined);
    if (!exige) return json({ erro: 'NAO_ENCONTRADO' }, 404);
    const permissoes = FIXTURE_PERFIS[perfil];
    if (!permissoes.includes(exige)) return json({ erro: 'SEM_PERMISSAO', permissao: exige }, 403);
    if (
      url.pathname === '/api/alertas/prazos' &&
      url.searchParams.get('dominio') === 'vencimento_financeiro' &&
      !permissoes.includes('financeiro:ler')
    )
      return json({ erro: 'SEM_PERMISSAO' }, 403);
    if (url.pathname === '/api/sessao')
      return json({
        usuario,
        perfil,
        empresa: 'emp-a',
        permissoes,
        nomeExibicao: nomesSalvos.get(usuario ?? '') ?? null,
        // Campos extras da sessão que um teste quer simular (ex.: etapa 2 do cadastro pendente).
        ...((respostas.get('/api/sessao:extra') as object | undefined) ?? {}),
      });
    if (url.pathname === '/api/sessao/nome' && init?.method === 'POST') {
      const { nome } = JSON.parse(String(init.body)) as { nome: string };
      if (/[<>]/.test(nome)) return json({ erro: 'NOME_INVALIDO' }, 422);
      const limpo = nome.trim() === '' ? null : nome.trim();
      nomesSalvos.set(usuario ?? '', limpo);
      return json({ ok: true, nomeExibicao: limpo });
    }

    const r = respostas.get(url.pathname);
    if (r === 'falha-500') return json({ erro: 'INTERNO' }, 500);
    if (r === 'falha-rede') throw new TypeError('rede');
    return json(
      typeof r === 'function' ? (r as Manipulador)({ usuario: usuario ?? '', perfil, url }) : r,
    );
  }) as typeof fetch;

  return {
    fetch: falso,
    chamadas,
    definir: (rota, resposta) => {
      respostas.set(rota, resposta);
    },
    reter: (rota) => {
      let liberar = () => {};
      retidas.set(rota, new Promise<void>((resolve) => (liberar = resolve)));
      return { liberar };
    },
    contar: (rota) => chamadas.filter((c) => c.caminho.split('?')[0] === rota).length,
  };
}

export function renderizarApp(api: ApiFalsa, props: Partial<PropsApp> = {}) {
  return render(
    <App fetchImpl={api.fetch} agora={() => new Date(2026, 10, 27, 10, 0)} {...props} />,
  );
}

/** Acessibilidade automática (axe). Contraste é verificado em tokens.test.ts: o jsdom não tem layout. */
export async function violacoesAxe(raiz: Element | Document = document): Promise<string[]> {
  const r = await axe.run(raiz as Element, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`);
}

export function irPara(caminho: string) {
  window.history.pushState(null, '', caminho);
}

/** Abre o menu "Minha conta" (se estiver fechado) e devolve o link pedido (Minha sessão, Preferências). */
export async function linkDaConta(nome: RegExp): Promise<HTMLElement> {
  const botao = screen.getByRole('button', { name: /Minha conta/ });
  if (botao.getAttribute('aria-expanded') !== 'true') await userEvent.click(botao);
  return screen.getByRole('link', { name: nome });
}
