import { CAMPOS_EMPRESA, DOMINIOS_EMPRESA } from '@encanta/schemas';
import { GUARDIOES } from '@encanta/guardians';

/**
 * D10: configuração centralizada da empresa, SOMENTE LEITURA. Reúne, por domínio, o que já existe no
 * sistema (configuração descritiva, canais, parâmetros financeiros Q7, regras aprovadas e
 * Guardiões) e deriva o roteiro inicial. Determinístico; nada é presumido: campo vazio é
 * "não informado" e parâmetro desconhecido continua desconhecido (nunca zero).
 */
export type EstadoConfig = 'completo' | 'parcial' | 'pendente';
export interface CampoConfig {
  chave: string;
  rotulo: string;
  valor: unknown;
  informado: boolean;
}
export interface DominioConfig {
  id: string;
  titulo: string;
  estado: EstadoConfig;
  campos: CampoConfig[];
  pendencias: string[];
  onde_alterar: string;
  somente_leitura: boolean;
  versao?: number;
}
export interface PassoRoteiro {
  id: string;
  titulo: string;
  estado: 'feito' | 'pendente';
  onde: string;
}

const ROTULOS: Record<string, string> = {
  nome_fantasia: 'Nome fantasia',
  descricao: 'Descrição',
  cidade: 'Cidade',
  uf: 'Estado',
  contato_comercial: 'Contato comercial',
  funcionamento: 'Dias e horários de funcionamento',
  observacao_horario: 'Observações de horário',
  assinatura_padrao: 'Assinatura padrão das mensagens',
  orientacao_geral: 'Orientações gerais de comunicação',
};
const TITULOS: Record<string, string> = {
  identificacao: 'Identificação da empresa',
  horarios: 'Horários de funcionamento',
  comunicacao: 'Preferências de comunicação',
};

const preenchido = (v: unknown) =>
  v !== undefined &&
  v !== null &&
  !(typeof v === 'string' && v === '') &&
  !(Array.isArray(v) && !v.length);

function estadoDe(campos: CampoConfig[]): EstadoConfig {
  const n = campos.filter((c) => c.informado).length;
  return n === 0 ? 'pendente' : n === campos.length ? 'completo' : 'parcial';
}

export interface ParametrosLeitura {
  numero: number;
  provisorio: number;
  valor_hora_centavos: number | null;
  taxa_percentual_pb: number | null;
  tarifa_fixa_centavos: number | null;
  imposto_pb: number | null;
  criterio_rateio: string | null;
  unidades_mes: number | null;
  horas_mes: number | null;
  limite_alerta_pb: number;
  despesas_fixas: string;
}

export function dominioFinanceiro(p: ParametrosLeitura | null): DominioConfig {
  const campo = (chave: string, rotulo: string, valor: unknown): CampoConfig => ({
    chave,
    rotulo,
    valor: valor ?? null,
    informado: valor !== null && valor !== undefined,
  });
  const despesas = p ? (JSON.parse(p.despesas_fixas || '[]') as unknown[]) : [];
  const campos = [
    campo('valor_hora_centavos', 'Valor da hora de trabalho', p?.valor_hora_centavos),
    campo('taxa_percentual_pb', 'Taxa de pagamento (pontos-base)', p?.taxa_percentual_pb),
    campo('tarifa_fixa_centavos', 'Tarifa fixa por pagamento', p?.tarifa_fixa_centavos),
    campo('imposto_pb', 'Imposto sobre a venda (pontos-base)', p?.imposto_pb),
    campo('criterio_rateio', 'Critério de rateio das despesas fixas', p?.criterio_rateio),
    campo('unidades_mes', 'Unidades produzidas por mês', p?.unidades_mes),
    campo('horas_mes', 'Horas trabalhadas por mês', p?.horas_mes),
    {
      chave: 'despesas_fixas',
      rotulo: 'Despesas fixas cadastradas',
      valor: despesas.length,
      informado: despesas.length > 0,
    },
  ];
  const pendencias = campos
    .filter((c) => !c.informado)
    .map((c) => `${c.rotulo}: a definir pela proprietária`);
  if (p?.provisorio)
    pendencias.push('Os parâmetros vigentes ainda estão marcados como provisórios');
  return {
    id: 'financeiro',
    titulo: 'Parâmetros financeiros (Q7)',
    estado: estadoDe(campos),
    campos,
    pendencias,
    onde_alterar: '/informar (Parâmetros de custo) — passa pela Central',
    somente_leitura: true,
    ...(p ? { versao: p.numero } : {}),
  };
}

const REGRAS_APROVADAS = {
  estoque: [
    [
      'Validade',
      'Bloqueio de consumo e venda no dia do vencimento e depois, ou com validade desconhecida (política aprovada).',
      'docs/DECISIONS.md',
    ],
    [
      'Ordem de uso',
      'Lotes com validade são ordenados do que vence primeiro para o que vence depois.',
      'docs/DECISIONS.md',
    ],
    ['Reservas', 'Reserva de produto para pedido só por proposta aprovada.', 'docs/DECISIONS.md'],
  ],
  producao: [
    [
      'Custo',
      'Custo médio ponderado como referência; reposição como complemento; histórico preservado nas vendas (Q7).',
      'docs/DECISIONS.md',
    ],
    [
      'Fichas técnicas',
      'Recálculo das fichas derivadas após alterações aprovadas, sem mudar preço automaticamente.',
      'docs/DECISIONS.md',
    ],
    [
      'Preço',
      'Alteração de preço exige aprovação individual da proprietária.',
      'docs/DECISIONS.md',
    ],
  ],
} as const;

function dominioRegras(id: 'estoque' | 'producao', titulo: string): DominioConfig {
  return {
    id,
    titulo,
    estado: 'completo',
    campos: REGRAS_APROVADAS[id].map(([rotulo, valor]) => ({
      chave: rotulo,
      rotulo,
      valor,
      informado: true,
    })),
    pendencias: [],
    onde_alterar: 'Regras aprovadas pela proprietária; mudanças exigem nova decisão registrada.',
    somente_leitura: true,
  };
}

export interface ContagensIniciais {
  insumos: number;
  receitas: number;
  produtos: number;
  contas: number;
  clientes: number;
}

export function montarConfiguracao(entrada: {
  linhas: { dominio: string; dados: string; versao: number }[];
  canais: { canal: string }[];
  parametros: ParametrosLeitura | null | undefined; // undefined = sem permissão financeira
  contagens: ContagensIniciais;
  pesquisaExterna: boolean;
}) {
  const dominios: DominioConfig[] = [];
  for (const id of DOMINIOS_EMPRESA) {
    const linha = entrada.linhas.find((l) => l.dominio === id);
    const dados = (linha ? JSON.parse(linha.dados) : {}) as Record<string, unknown>;
    const campos: CampoConfig[] = CAMPOS_EMPRESA[id].map((chave) => ({
      chave,
      rotulo: ROTULOS[chave] ?? chave,
      valor: dados[chave] ?? null,
      informado: preenchido(dados[chave]),
    }));
    dominios.push({
      id,
      titulo: TITULOS[id] ?? id,
      estado: estadoDe(campos),
      campos,
      pendencias: campos.filter((c) => !c.informado).map((c) => `${c.rotulo}: não informado`),
      onde_alterar: 'Planner → Informar (Configuração da empresa) — passa pela Central',
      somente_leitura: false,
      ...(linha ? { versao: linha.versao } : {}),
    });
  }
  const canaisCfg = ['whatsapp', 'instagram', 'email'].map((canal) => ({
    chave: canal,
    rotulo: canal === 'email' ? 'E-mail' : canal === 'whatsapp' ? 'WhatsApp' : 'Instagram',
    valor: entrada.canais.some((c) => c.canal === canal) ? 'configurado' : null,
    informado: entrada.canais.some((c) => c.canal === canal),
  }));
  dominios.push({
    id: 'canais',
    titulo: 'Canais oficiais de atendimento',
    estado: estadoDe(canaisCfg),
    campos: canaisCfg,
    pendencias: canaisCfg
      .filter((c) => !c.informado)
      .map((c) => `${c.rotulo}: canal ainda não configurado`),
    onde_alterar: '/atendimento — passa pela Central',
    somente_leitura: false,
  });
  if (entrada.parametros !== undefined) dominios.push(dominioFinanceiro(entrada.parametros));
  dominios.push(dominioRegras('estoque', 'Estoque (regras aprovadas)'));
  dominios.push(dominioRegras('producao', 'Produção e custos (regras aprovadas)'));
  const guardioes = Object.values(GUARDIOES).map((g) => ({
    id: g.id,
    area: g.area,
    titulo: g.titulo,
    ferramentas: g.ferramentas.length,
  }));
  const c = entrada.contagens;
  const feito = (id: string) => dominios.find((d) => d.id === id)?.estado === 'completo';
  const algum = (id: string) =>
    (dominios.find((d) => d.id === id)?.estado ?? 'pendente') !== 'pendente';
  const roteiro: PassoRoteiro[] = [
    {
      id: 'identificacao',
      titulo: 'Identificar a empresa',
      estado: algum('identificacao') ? 'feito' : 'pendente',
      onde: '/informar',
    },
    {
      id: 'horarios',
      titulo: 'Definir horários de funcionamento',
      estado: algum('horarios') ? 'feito' : 'pendente',
      onde: '/informar',
    },
    {
      id: 'comunicacao',
      titulo: 'Definir preferências de comunicação',
      estado: algum('comunicacao') ? 'feito' : 'pendente',
      onde: '/informar',
    },
    {
      id: 'canais',
      titulo: 'Configurar os canais de atendimento',
      estado: algum('canais') ? 'feito' : 'pendente',
      onde: '/atendimento',
    },
    {
      id: 'contas',
      titulo: 'Cadastrar a conta financeira da empresa',
      estado: c.contas > 0 ? 'feito' : 'pendente',
      onde: '/informar',
    },
    {
      id: 'insumos',
      titulo: 'Cadastrar insumos (compras ou estoque inicial)',
      estado: c.insumos > 0 ? 'feito' : 'pendente',
      onde: '/informar',
    },
    {
      id: 'receitas',
      titulo: 'Cadastrar receitas',
      estado: c.receitas > 0 ? 'feito' : 'pendente',
      onde: '/receitas',
    },
    {
      id: 'produtos',
      titulo: 'Cadastrar produtos e preços',
      estado: c.produtos > 0 ? 'feito' : 'pendente',
      onde: '/informar',
    },
    ...(entrada.parametros !== undefined
      ? [
          {
            id: 'parametros',
            titulo: 'Definir parâmetros financeiros (valores da proprietária)',
            estado: (feito('financeiro') ? 'feito' : 'pendente') as 'feito' | 'pendente',
            onde: '/informar',
          },
        ]
      : []),
    {
      id: 'clientes',
      titulo: 'Cadastrar os primeiros clientes',
      estado: c.clientes > 0 ? 'feito' : 'pendente',
      onde: '/atendimento',
    },
  ];
  return {
    calculado_sem_ia: true,
    dominios,
    guardioes,
    pesquisa_externa: {
      ativa: entrada.pesquisaExterna,
      observacao: 'Desligada até autorização expressa da proprietária.',
    },
    roteiro,
    progresso: {
      feitos: roteiro.filter((r) => r.estado === 'feito').length,
      total: roteiro.length,
    },
  };
}
