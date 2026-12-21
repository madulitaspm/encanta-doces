import { ErroApi } from './erros';
import { inteiro, inteiroOuNulo, lista, obj, texto } from './validadores';

export const TIPOS_CHAMADO = ['bug', 'sugestao', 'reclamacao', 'duvida'] as const;
export const STATUS_CHAMADO = [
  'aberto',
  'em_analise',
  'respondido',
  'resolvido',
  'descartado',
] as const;
export const PRIORIDADES_CHAMADO = ['baixa', 'normal', 'alta', 'urgente'] as const;
export type TipoChamado = (typeof TIPOS_CHAMADO)[number];
export type StatusChamado = (typeof STATUS_CHAMADO)[number];
export type PrioridadeChamado = (typeof PRIORIDADES_CHAMADO)[number];

function um<T extends string>(v: unknown, validos: readonly T[]): T {
  if (typeof v === 'string' && (validos as readonly string[]).includes(v)) return v as T;
  throw new Error('valor fora do contrato');
}

export interface ChamadoResumo {
  id: string;
  tipo: TipoChamado;
  titulo: string;
  status: StatusChamado;
  prioridade: PrioridadeChamado;
  atualizadoEm: number;
  empresa: string | null;
}
export interface ChamadoDetalhe extends ChamadoResumo {
  descricao: string;
  criadoEm: number;
  respostas: { id: string; autoria: 'usuario' | 'fundadora'; texto: string; criadoEm: number }[];
}

const resumo = (bruto: unknown): ChamadoResumo => {
  const x = obj(bruto);
  return {
    id: texto(x.id),
    tipo: um(x.tipo, TIPOS_CHAMADO),
    titulo: texto(x.titulo),
    status: um(x.status, STATUS_CHAMADO),
    prioridade: um(x.prioridade, PRIORIDADES_CHAMADO),
    atualizadoEm: inteiro(x.atualizado_em),
    empresa: typeof x.empresa === 'string' ? x.empresa : null,
  };
};

export const validarChamados = (b: unknown): ChamadoResumo[] => lista(obj(b).chamados).map(resumo);

export function validarChamadoDetalhe(b: unknown): ChamadoDetalhe {
  const x = obj(b);
  return {
    ...resumo(x),
    descricao: texto(x.descricao),
    criadoEm: inteiro(x.criado_em),
    respostas: lista(x.respostas).map((r) => {
      const y = obj(r);
      return {
        id: texto(y.id),
        autoria: um(y.autoria, ['usuario', 'fundadora'] as const),
        texto: texto(y.texto),
        criadoEm: inteiro(y.criado_em),
      };
    }),
  };
}

export interface ResumoAdmin {
  diaUtc: string;
  empresas: number;
  usuariosAtivos: number;
  usuariosInativos: number;
  chamadosPorStatus: Record<string, number>;
  iaHoje: { chamadas: number; neuronsReservados: number; neuronsEstimados: number };
}
export function validarResumoAdmin(b: unknown): ResumoAdmin {
  const x = obj(b);
  const ia = obj(x.ia_hoje);
  return {
    diaUtc: texto(x.dia_utc),
    empresas: inteiro(x.empresas),
    usuariosAtivos: inteiro(x.usuarios_ativos),
    usuariosInativos: inteiro(x.usuarios_inativos),
    chamadosPorStatus: Object.fromEntries(
      Object.entries(obj(x.chamados_por_status)).map(([k, v]) => [k, inteiro(v)]),
    ),
    iaHoje: {
      chamadas: inteiro(ia.chamadas),
      neuronsReservados: inteiro(ia.neurons_reservados),
      neuronsEstimados: inteiro(ia.neurons_estimados),
    },
  };
}

export interface EmpresaAdmin {
  id: string;
  nome: string;
  tema: string;
  usuariosAtivos: number;
  chamadosAbertos: number;
  neuronsHoje: number;
  cotaNeuronsDia: number | null;
}
export const validarEmpresasAdmin = (b: unknown): EmpresaAdmin[] =>
  lista(obj(b).empresas).map((e) => {
    const x = obj(e);
    return {
      id: texto(x.id),
      nome: texto(x.nome),
      tema: texto(x.tema),
      usuariosAtivos: inteiro(x.usuarios_ativos),
      chamadosAbertos: inteiro(x.chamados_abertos),
      neuronsHoje: inteiro(x.neurons_hoje),
      cotaNeuronsDia: inteiroOuNulo(x.cota_neurons_dia),
    };
  });

export const validarOk = (b: unknown): true => {
  if (obj(b).ok !== true && typeof obj(b).id !== 'string') throw new Error('resposta inesperada');
  return true;
};

export interface UsuarioAdmin {
  id: string;
  perfil: string;
  ativo: boolean;
  autocadastro: boolean;
  empresa: string;
  criadoEm: number;
  ultimoAcessoEm: number | null;
  /** Quando a pessoa pediu a redefinição da senha (null = sem pedido pendente). */
  pedidoRedefinicaoEm: number | null;
}
export interface GuardiaoMedido {
  respondidas: number;
  falhas: number;
  indisponiveis: number;
  neurons: number;
}
export interface MetricasAdmin {
  geradoEm: number;
  cadastros: { dia: string; novos: number }[];
  usuarios: UsuarioAdmin[];
  ia: { dia: string; chamadas: number; neuronsReservados: number }[];
  guardioes: Record<string, GuardiaoMedido>;
  tabulaRodadas: number;
  chamados30: number;
  /** Cadastro em duas etapas: contas criadas, etapa 2 concluída, pendentes e a taxa (null = sem cadastros). */
  funil: { iniciados: number; concluidos: number; pendentes: number; taxa: number | null };
  segmentos: { ramo: string; n: number }[];
  indisponivel: Record<string, string>;
}
export function validarMetricasAdmin(b: unknown): MetricasAdmin {
  const x = obj(b);
  return {
    geradoEm: inteiro(x.gerado_em),
    cadastros: lista(x.cadastros_30_dias).map((i) => {
      const o = obj(i);
      return { dia: texto(o.dia), novos: inteiro(o.novos) };
    }),
    usuarios: lista(x.usuarios).map((i) => {
      const o = obj(i);
      return {
        id: texto(o.id),
        perfil: texto(o.perfil),
        ativo: inteiro(o.ativo) === 1,
        autocadastro: inteiro(o.autocadastro) === 1,
        empresa: texto(o.empresa),
        criadoEm: inteiro(o.criado_em),
        ultimoAcessoEm: inteiroOuNulo(o.ultimo_acesso_em),
        pedidoRedefinicaoEm: inteiroOuNulo(o.pedido_redefinicao_em),
      };
    }),
    ia: lista(x.ia_14_dias).map((i) => {
      const o = obj(i);
      return {
        dia: texto(o.dia),
        chamadas: inteiro(o.chamadas),
        neuronsReservados: inteiro(o.neurons_reservados),
      };
    }),
    guardioes: Object.fromEntries(
      Object.entries(obj(x.guardioes_7_dias)).map(([k, v]) => {
        const o = obj(v);
        return [
          k,
          {
            respondidas: inteiro(o.respondidas),
            falhas: inteiro(o.falhas),
            indisponiveis: inteiro(o.indisponiveis),
            neurons: inteiro(o.neurons),
          },
        ];
      }),
    ),
    tabulaRodadas: inteiro(x.tabula_rodadas_7_dias),
    chamados30: inteiro(x.chamados_30_dias),
    funil: (() => {
      const f = obj(x.funil_cadastro);
      return {
        iniciados: inteiro(f.iniciados),
        concluidos: inteiro(f.concluidos),
        pendentes: inteiro(f.pendentes),
        taxa: inteiroOuNulo(f.taxa_conclusao_pct),
      };
    })(),
    segmentos: lista(x.segmentos).map((i) => {
      const o = obj(i);
      return { ramo: texto(o.ramo), n: inteiro(o.n) };
    }),
    indisponivel: Object.fromEntries(
      Object.entries(obj(x.indisponivel)).map(([k, v]) => [k, texto(v)]),
    ),
  };
}

export function validarCodigoRedefinicao(v: unknown): { codigo: string } {
  const o = obj(v);
  const codigo = o['codigo'];
  if (typeof codigo !== 'string' || !/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(codigo))
    throw new ErroApi('resposta-invalida');
  return { codigo };
}

export interface ComercialAdmin {
  teste: boolean;
  clientesAtivas: number;
  assinaturas: Record<string, number>;
  inadimplentes: number;
  cancelamentos: number;
  reembolsos: number;
  contestacoes: number;
  receitaMensalCentavos: number;
  eventos: {
    evento: string;
    resultado: string;
    motivo: string | null;
    recebidoEm: number;
    teste: boolean;
  }[];
  clientes: {
    id: string;
    email: string;
    estado: string;
    acessoAte: number | null;
    acesso: string;
    vinculada: boolean;
    teste: boolean;
  }[];
}
export function validarComercialAdmin(b: unknown): ComercialAdmin {
  const x = obj(b);
  return {
    teste: x.teste === true,
    clientesAtivas: inteiro(x.clientes_ativas),
    assinaturas: Object.fromEntries(
      Object.entries(obj(x.assinaturas)).map(([k, v]) => [k, inteiro(v)]),
    ),
    inadimplentes: inteiro(x.inadimplentes),
    cancelamentos: inteiro(x.cancelamentos),
    reembolsos: inteiro(x.reembolsos),
    contestacoes: inteiro(x.contestacoes),
    receitaMensalCentavos: inteiro(x.receita_recorrente_mensal_centavos),
    eventos: lista(x.eventos_recentes).map((e) => {
      const o = obj(e);
      return {
        evento: texto(o.evento),
        resultado: texto(o.resultado),
        motivo: typeof o.motivo === 'string' ? o.motivo : null,
        recebidoEm: inteiro(o.recebido_em),
        teste: o.teste === true,
      };
    }),
    clientes: lista(x.clientes).map((c) => {
      const o = obj(c);
      return {
        id: texto(o.id),
        email: texto(o.email_parcial),
        estado: texto(o.estado),
        acessoAte: inteiroOuNulo(o.acesso_ate),
        acesso: texto(o.acesso),
        vinculada: o.vinculada === true,
        teste: o.teste === true,
      };
    }),
  };
}
